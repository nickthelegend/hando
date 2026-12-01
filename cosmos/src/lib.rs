// SPDX-License-Identifier: MIT
use cosmwasm_std::{
    ensure, entry_point, to_json_binary, Addr, BankMsg, Binary, Coin, Deps, DepsMut, Env,
    HexBinary, MessageInfo, Response, StdError, StdResult, Uint64, WasmMsg,
};
use cw_storage_plus::{Item, Map};
use fhish_native::{
    fhe::{self, Euint64, Fhe},
    msg::{ExecuteMsg as NativeExecute, Input, QueryMsg as NativeQuery},
    signing,
};
use serde::{Deserialize, Serialize};

const DENOM: &str = "uqor";
#[derive(Serialize, Deserialize, Debug)]
pub struct InstantiateMsg {
    pub oracle: String,
    pub agent: String,
    pub agent_key: Binary,
}
#[derive(Serialize, Deserialize, Debug)]
pub struct Candidate {
    pub payee: String,
    pub key: Binary,
    pub member: Input,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Order {
    pub payee: String,
    pub price: Uint64,
    pub expires: Uint64,
    pub terms: HexBinary,
}
#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "snake_case")]
pub enum ExecuteMsg {
    PrepareInput {
        input: Input,
    },
    PrepareOffer {
        offer: Order,
        seller_signature: Binary,
    },
    Configure {
        ceiling: Input,
        candidates: Vec<Candidate>,
    },
    Accept {
        offer: Order,
        seller_signature: Binary,
        agent_signature: Binary,
    },
    Payout {
        handle: Uint64,
        value: Uint64,
    },
    Cancel {},
}
#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "snake_case")]
pub enum QueryMsg {
    TokenConfig {},
    Head {},
    Operation { handle: Uint64 },
    Allowed { handle: Uint64, account: String },
    Withdrawal { handle: Uint64 },
    Status {},
}

#[derive(Serialize, Deserialize, Debug)]
struct OracleConfig {
    settlement: Addr,
    key_set: HexBinary,
}
#[derive(Serialize, Deserialize, Debug)]
struct SettlementConfig {
    signer: Binary,
    key_set: HexBinary,
}
#[derive(Serialize, Deserialize, Debug)]
struct Config {
    owner: Addr,
    agent: Addr,
    agent_key: Binary,
    oracle: Addr,
    settlement: Addr,
    key_set: HexBinary,
    signer: Binary,
    escrow: Uint64,
}
#[derive(Serialize, Deserialize, Debug)]
struct Supplier {
    key: Binary,
    member: Euint64,
}
#[derive(Serialize, Deserialize, Debug)]
struct Payment {
    payee: Addr,
    price: Uint64,
    handle: Uint64,
}
const CONFIG: Item<Config> = Item::new("hando");
const CEILING: Item<Euint64> = Item::new("ceiling");
const SUPPLIERS: Map<&Addr, Supplier> = Map::new("suppliers");
// A prepared signature is bound to the exact bytes supplied at configure or accept.
const PREPARED_INPUTS: Map<&[u8], ()> = Map::new("prepared_inputs");
const PREPARED_OFFER: Item<[u8; 32]> = Item::new("prepared_offer");
const PENDING: Item<Payment> = Item::new("pending");
const CLOSED: Item<bool> = Item::new("closed");

#[entry_point]
pub fn instantiate(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: InstantiateMsg,
) -> StdResult<Response> {
    ensure!(
        info.funds.len() == 1 && info.funds[0].denom == DENOM && !info.funds[0].amount.is_zero(),
        StdError::generic_err("one positive uqor deposit required")
    );
    let escrow = Uint64::try_from(info.funds[0].amount)?;
    let oracle = deps.api.addr_validate(&msg.oracle)?;
    let oc: OracleConfig = deps
        .querier
        .query_wasm_smart(&oracle, &NativeQuery::OracleConfig {})?;
    let sc: SettlementConfig = deps
        .querier
        .query_wasm_smart(&oc.settlement, &NativeQuery::SettlementConfig {})?;
    ensure!(
        oc.key_set == sc.key_set,
        StdError::generic_err("oracle key set mismatch")
    );
    let agent = deps.api.addr_validate(&msg.agent)?;
    ensure!(
        agent != info.sender && agent != env.contract.address,
        StdError::generic_err("separate agent required")
    );
    signing::public_key(&msg.agent_key)?;
    CONFIG.save(
        deps.storage,
        &Config {
            owner: info.sender,
            agent,
            agent_key: msg.agent_key,
            oracle,
            settlement: oc.settlement,
            key_set: sc.key_set,
            signer: sc.signer,
            escrow,
        },
    )?;
    CLOSED.save(deps.storage, &false)?;
    Ok(Response::new())
}

pub fn offer_digest(env: &Env, o: &Order) -> [u8; 32] {
    signing::frame(&[
        b"hando.native/offer/v1",
        env.block.chain_id.as_bytes(),
        env.contract.address.as_bytes(),
        o.payee.as_bytes(),
        &o.price.u64().to_be_bytes(),
        &o.expires.u64().to_be_bytes(),
        o.terms.as_slice(),
    ])
}
pub fn order_digest(env: &Env, quote: &[u8; 32]) -> [u8; 32] {
    signing::frame(&[
        b"hando.native/order/v1",
        env.block.chain_id.as_bytes(),
        env.contract.address.as_bytes(),
        quote,
    ])
}
fn verify_input(env: &Env, cfg: &Config, input: &Input) -> StdResult<()> {
    signing::verify(
        &cfg.signer,
        &signing::input(env, cfg.owner.as_str(), &cfg.key_set, &input.digest),
        &input.signature,
    )
}
fn input_receipt(input: &Input) -> [u8; 32] {
    signing::frame(&[input.digest.as_slice(), input.signature.as_slice()])
}
fn import(fhe: &mut Fhe, env: &Env, cfg: &Config, input: Input) -> StdResult<Euint64> {
    let receipt = input_receipt(&input);
    if PREPARED_INPUTS.has(fhe.storage, &receipt) {
        PREPARED_INPUTS.remove(fhe.storage, &receipt);
    } else {
        verify_input(env, cfg, &input)?;
    }
    fhe.imported(input.digest)
}
fn bank(to: &Addr, units: Uint64) -> BankMsg {
    BankMsg::Send {
        to_address: to.to_string(),
        amount: vec![Coin::new(units.u64() as u128, DENOM)],
    }
}

#[entry_point]
pub fn execute(deps: DepsMut, env: Env, info: MessageInfo, msg: ExecuteMsg) -> StdResult<Response> {
    ensure!(
        info.funds.is_empty(),
        StdError::generic_err("unexpected funds")
    );
    ensure!(
        !CLOSED.load(deps.storage)?,
        StdError::generic_err("mandate closed")
    );
    let cfg = CONFIG.load(deps.storage)?;
    let mut fhe = Fhe {
        storage: deps.storage,
        actor: &env.contract.address,
        events: vec![],
    };
    let mut response = Response::new();
    match msg {
        ExecuteMsg::PrepareInput { input } => {
            ensure!(
                info.sender == cfg.owner && !CEILING.exists(fhe.storage),
                StdError::generic_err("owner only before configuration")
            );
            verify_input(&env, &cfg, &input)?;
            PREPARED_INPUTS.save(fhe.storage, &input_receipt(&input), &())?;
        }
        ExecuteMsg::PrepareOffer {
            offer,
            seller_signature,
        } => {
            ensure!(
                info.sender == cfg.agent && !PENDING.exists(fhe.storage),
                StdError::generic_err("unauthorized or consumed")
            );
            let payee = deps.api.addr_validate(&offer.payee)?;
            let seller = SUPPLIERS.load(fhe.storage, &payee)?;
            let quote = offer_digest(&env, &offer);
            signing::verify(&seller.key, &quote, &seller_signature)?;
            PREPARED_OFFER.save(
                fhe.storage,
                &signing::frame(&[&quote, seller_signature.as_slice()]),
            )?;
        }
        ExecuteMsg::Configure {
            ceiling,
            candidates,
        } => {
            ensure!(
                info.sender == cfg.owner
                    && !CEILING.exists(fhe.storage)
                    && (2..=3).contains(&candidates.len()),
                StdError::generic_err("owner, fresh mandate and 2–3 candidates required")
            );
            let handle = import(&mut fhe, &env, &cfg, ceiling)?;
            CEILING.save(fhe.storage, &handle)?;
            for c in candidates {
                let payee = deps.api.addr_validate(&c.payee)?;
                ensure!(
                    payee != env.contract.address && !SUPPLIERS.has(fhe.storage, &payee),
                    StdError::generic_err("invalid or repeated payee")
                );
                signing::public_key(&c.key)?;
                let member = import(&mut fhe, &env, &cfg, c.member)?;
                SUPPLIERS.save(fhe.storage, &payee, &Supplier { key: c.key, member })?;
            }
        }
        ExecuteMsg::Accept {
            offer,
            seller_signature,
            agent_signature,
        } => {
            ensure!(
                info.sender == cfg.agent && !PENDING.exists(fhe.storage),
                StdError::generic_err("unauthorized or consumed")
            );
            ensure!(
                !offer.price.is_zero()
                    && offer.expires.u64() >= env.block.time.seconds()
                    && offer.terms.len() == 32,
                StdError::generic_err("invalid or expired offer")
            );
            let payee = deps.api.addr_validate(&offer.payee)?;
            let seller = SUPPLIERS.load(fhe.storage, &payee)?;
            let ceiling = CEILING.load(fhe.storage)?;
            let quote = offer_digest(&env, &offer);
            let receipt = signing::frame(&[&quote, seller_signature.as_slice()]);
            if PREPARED_OFFER.may_load(fhe.storage)? != Some(receipt) {
                signing::verify(&seller.key, &quote, &seller_signature)?;
            }
            PREPARED_OFFER.remove(fhe.storage);
            signing::verify(
                &cfg.agent_key,
                &order_digest(&env, &quote),
                &agent_signature,
            )?;
            let amount = fhe.trivial(offer.price)?;
            let zero = fhe.trivial(Uint64::zero())?;
            let one = fhe.trivial(Uint64::one())?;
            let reserve = fhe.trivial(cfg.escrow)?;
            let fits = fhe.le(amount, ceiling)?;
            let funded = fhe.le(amount, reserve)?;
            // Native inputs are encrypted uint64s. Only exactly one grants membership.
            let low = fhe.le(seller.member, one)?;
            let high = fhe.le(one, seller.member)?;
            let a = fhe.select(fits, amount, zero)?;
            let b = fhe.select(funded, a, zero)?;
            let c = fhe.select(low, b, zero)?;
            let movement = fhe.select(high, c, zero)?.id();
            PENDING.save(
                fhe.storage,
                &Payment {
                    payee,
                    price: offer.price,
                    handle: movement,
                },
            )?;
            response = response
                .add_attribute("quote", HexBinary::from(quote).to_hex())
                .add_attribute("movement", movement)
                .add_message(WasmMsg::Execute {
                    contract_addr: cfg.oracle.into(),
                    funds: vec![],
                    msg: to_json_binary(&NativeExecute::Request { handle: movement })?,
                });
        }
        ExecuteMsg::Payout { handle, value } => {
            ensure!(
                info.sender == cfg.oracle,
                StdError::generic_err("oracle only")
            );
            let payment = PENDING.load(fhe.storage)?;
            ensure!(
                payment.handle == handle
                    && (value.is_zero() || value == payment.price)
                    && value <= cfg.escrow,
                StdError::generic_err("invalid payout")
            );
            PENDING.remove(fhe.storage);
            CLOSED.save(fhe.storage, &true)?;
            let change = cfg.escrow.checked_sub(value)?;
            if !value.is_zero() {
                response = response.add_message(bank(&payment.payee, value));
            }
            if !change.is_zero() {
                response = response.add_message(bank(&cfg.owner, change));
            }
            response = response.add_attribute("paid_uqor", value);
        }
        ExecuteMsg::Cancel {} => {
            ensure!(
                info.sender == cfg.owner && !PENDING.exists(fhe.storage),
                StdError::generic_err("owner only before acceptance")
            );
            CLOSED.save(fhe.storage, &true)?;
            response = response.add_message(bank(&cfg.owner, cfg.escrow));
        }
    }
    Ok(response.add_events(fhe.events))
}

#[entry_point]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::TokenConfig {} => to_json_binary(&CONFIG.load(deps.storage)?),
        QueryMsg::Head {} => to_json_binary(&fhe::HEAD.may_load(deps.storage)?.unwrap_or_default()),
        QueryMsg::Operation { handle } => {
            to_json_binary(&fhe::OPS.load(deps.storage, handle.u64())?)
        }
        QueryMsg::Allowed { handle, account } => to_json_binary(&fhe::allowed(
            deps.storage,
            handle,
            &deps.api.addr_validate(&account)?,
        )),
        QueryMsg::Withdrawal { handle } => to_json_binary(
            &PENDING
                .may_load(deps.storage)?
                .filter(|p| p.handle == handle)
                .map(|p| p.payee),
        ),
        QueryMsg::Status {} => to_json_binary(&(
            CLOSED.load(deps.storage)?,
            PENDING.may_load(deps.storage)?.map(|p| p.handle),
        )),
    }
}
