use cosmwasm_std::{coin, coins, testing::MockApi, Addr, Binary, Env, HexBinary, Uint64};
use cw_multi_test::{App, AppBuilder, ContractWrapper, Executor};
use fhish_native::{
    fhe::Op,
    msg::{ExecuteMsg as NativeExecute, Input, InstantiateMsg as NativeInit},
    signing,
};
use fips204::{
    ml_dsa_87,
    traits::{SerDes, Signer},
};
use hando_mandate::{
    execute, instantiate, offer_digest, order_digest, query, Candidate, ExecuteMsg, InstantiateMsg,
    Order, QueryMsg,
};
use rand::rngs::OsRng;
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
};

struct Engine {
    child: Child,
    input: Option<ChildStdin>,
    output: BufReader<ChildStdout>,
    path: PathBuf,
    temp: tempfile::TempDir,
}
impl Engine {
    fn new() -> Self {
        let path: PathBuf = std::env::var_os("FHISH_ENGINE")
            .expect("set FHISH_ENGINE to the fhish-engine executable")
            .into();
        let temp = tempfile::tempdir().unwrap();
        assert!(Command::new(&path)
            .args(["keygen", "--keep-client-key", "--out"])
            .arg(temp.path())
            .stdout(Stdio::null())
            .status()
            .unwrap()
            .success());
        let mut child = Command::new(&path)
            .arg("serve")
            .arg("--keys")
            .arg(temp.path())
            .arg("--store")
            .arg(temp.path().join("store"))
            .arg("--client-key")
            .arg(temp.path().join("client_key.bin"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut output = BufReader::new(child.stdout.take().unwrap());
        let mut ready = String::new();
        output.read_line(&mut ready).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&ready).unwrap()["ready"],
            true
        );
        Self {
            input: child.stdin.take(),
            output,
            child,
            path,
            temp,
        }
    }
    fn call(&mut self, msg: Value) -> Value {
        writeln!(self.input.as_mut().unwrap(), "{msg}").unwrap();
        let mut line = String::new();
        self.output.read_line(&mut line).unwrap();
        let answer: Value = serde_json::from_str(&line).unwrap();
        assert!(answer.get("error").is_none(), "engine operation failed");
        answer
    }
    fn seal(&mut self, value: u64) -> HexBinary {
        let result = Command::new(&self.path)
            .arg("encrypt")
            .arg("--keys")
            .arg(self.temp.path())
            .args(["--ty", "5", "--value", &value.to_string()])
            .output()
            .unwrap();
        assert!(result.status.success());
        let list = String::from_utf8(result.stdout).unwrap();
        let reply = self.call(json!({"cmd":"input","ty":5,"list":list.trim()}));
        HexBinary::from_hex(reply["digest"].as_str().unwrap()).unwrap()
    }
    fn evaluate(&mut self, app: &App, contract: &Addr) -> Vec<HexBinary> {
        let head: Uint64 = app
            .wrap()
            .query_wasm_smart(contract, &QueryMsg::Head {})
            .unwrap();
        let mut digests: Vec<HexBinary> = vec![];
        for i in 1..=head.u64() {
            let op: Op = app
                .wrap()
                .query_wasm_smart(contract, &QueryMsg::Operation { handle: i.into() })
                .unwrap();
            let get = |id: Uint64| digests[(id.u64() - 1) as usize].to_hex();
            let cmd = match op {
                Op::Input { digest } => {
                    digests.push(digest);
                    continue;
                }
                Op::Trivial { ty, value } => json!({"cmd":"trivial","ty":ty,"value":value}),
                Op::Le(a, b) => json!({"cmd":"op","op":"le","a":get(a.id()),"b":get(b.id())}),
                Op::Select(c, a, b) => {
                    json!({"cmd":"op","op":"select","a":get(c.id()),"b":get(a.id()),"c":get(b.id())})
                }
                _ => panic!("unexpected mandate operation"),
            };
            let reply = self.call(cmd);
            digests.push(HexBinary::from_hex(reply["digest"].as_str().unwrap()).unwrap());
        }
        digests
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        drop(self.input.take());
        let _ = self.child.wait();
    }
}

fn signer() -> (Binary, ml_dsa_87::PrivateKey) {
    let (pk, sk) = ml_dsa_87::try_keygen_with_rng(&mut OsRng).unwrap();
    (pk.into_bytes().to_vec().into(), sk)
}
fn sign(sk: &ml_dsa_87::PrivateKey, digest: &[u8; 32]) -> Binary {
    sk.try_sign_with_rng(&mut OsRng, digest, &[])
        .unwrap()
        .to_vec()
        .into()
}
fn domain(app: &App, contract: &Addr) -> Env {
    let mut env = cosmwasm_std::testing::mock_env();
    env.block = app.block_info();
    env.contract.address = contract.clone();
    env
}
fn key_set(dir: &Path) -> HexBinary {
    let meta: Value =
        serde_json::from_slice(&std::fs::read(dir.join("key_set.json")).unwrap()).unwrap();
    HexBinary::from_hex(meta["key_set_id"].as_str().unwrap()).unwrap()
}

#[test]
fn signed_native_orders_settle_real_encrypted_policy_and_pay_the_bank() {
    let mut engine = Engine::new();
    let keys = key_set(engine.temp.path());
    let addr = |s| MockApi::default().addr_make(s);
    let owner = addr("owner");
    let agent = addr("agent");
    let mill = addr("mill");
    let other = addr("other");
    let mut app = AppBuilder::new().build(|router, _, storage| {
        router
            .bank
            .init_balance(storage, &owner, coins(150, "uqor"))
            .unwrap()
    });
    let code = app.store_code(Box::new(ContractWrapper::new(execute, instantiate, query)));
    let native = app.store_code(Box::new(ContractWrapper::new(
        fhish_native::execute,
        fhish_native::instantiate,
        fhish_native::query,
    )));
    let (attester, attest) = signer();
    let (agent_pk, agent_sk) = signer();
    let (seller_pk, seller_sk) = signer();
    let committee = [signer(), signer(), signer()];
    let settlement = app
        .instantiate_contract(
            native,
            owner.clone(),
            &NativeInit::Settlement {
                signer: attester,
                key_set: keys.clone(),
            },
            &[],
            "settlement",
            None,
        )
        .unwrap();
    let oracle = app
        .instantiate_contract(
            native,
            owner.clone(),
            &NativeInit::Oracle {
                settlement: settlement.to_string(),
                members: committee.iter().map(|(p, _)| p.clone()).collect(),
            },
            &[],
            "oracle",
            None,
        )
        .unwrap();
    let mut paid = 0;
    for (label, member, ceiling, price, expected) in [
        ("at ceiling", 1, 8, 8u64, 8),
        ("above ceiling", 1, 8, 9, 0),
        ("denied", 0, 8, 7, 0),
        ("invalid bit", 2, 8, 7, 0),
        ("underfunded", 1, 50, 31, 0),
    ] {
        let mandate = app
            .instantiate_contract(
                code,
                owner.clone(),
                &InstantiateMsg {
                    oracle: oracle.to_string(),
                    agent: agent.to_string(),
                    agent_key: agent_pk.clone(),
                },
                &[coin(30, "uqor")],
                label,
                None,
            )
            .unwrap();
        let env = domain(&app, &mandate);
        let mut input = |v| {
            let digest = engine.seal(v);
            Input {
                signature: sign(
                    &attest,
                    &signing::input(&env, owner.as_str(), &keys, &digest),
                ),
                digest,
            }
        };
        let setup = ExecuteMsg::Configure {
            ceiling: input(ceiling),
            candidates: vec![
                Candidate {
                    payee: mill.to_string(),
                    key: seller_pk.clone(),
                    member: input(member),
                },
                Candidate {
                    payee: other.to_string(),
                    key: signer().0,
                    member: input(0),
                },
            ],
        };
        assert!(app
            .execute_contract(agent.clone(), mandate.clone(), &setup, &[])
            .is_err());
        let prepare = matches!(label, "at ceiling" | "above ceiling");
        if let ExecuteMsg::Configure {
            ceiling,
            candidates,
        } = &setup
        {
            if prepare {
                for input in std::iter::once(ceiling).chain(candidates.iter().map(|c| &c.member)) {
                    let preparation = ExecuteMsg::PrepareInput {
                        input: input.clone(),
                    };
                    assert!(app
                        .execute_contract(agent.clone(), mandate.clone(), &preparation, &[])
                        .is_err());
                    app.execute_contract(owner.clone(), mandate.clone(), &preparation, &[])
                        .unwrap();
                }
                let mut changed = ceiling.clone();
                changed.signature = Binary::from(vec![0u8; ceiling.signature.len()]);
                assert!(app
                    .execute_contract(
                        owner.clone(),
                        mandate.clone(),
                        &ExecuteMsg::PrepareInput { input: changed },
                        &[]
                    )
                    .is_err());
            }
        }
        app.execute_contract(owner.clone(), mandate.clone(), &setup, &[])
            .unwrap();
        for i in 1..=3u64 {
            let allowed: bool = app
                .wrap()
                .query_wasm_smart(
                    &mandate,
                    &QueryMsg::Allowed {
                        handle: i.into(),
                        account: agent.to_string(),
                    },
                )
                .unwrap();
            assert!(!allowed);
        }
        let order = Order {
            payee: mill.to_string(),
            price: price.into(),
            expires: env.block.time.seconds().into(),
            terms: vec![42; 32].into(),
        };
        let accept = |o: &Order, agent_signer: &ml_dsa_87::PrivateKey| {
            let quote = offer_digest(&env, o);
            ExecuteMsg::Accept {
                offer: o.clone(),
                seller_signature: sign(&seller_sk, &quote),
                agent_signature: sign(agent_signer, &order_digest(&env, &quote)),
            }
        };
        let mut expired = order.clone();
        expired.expires = expired.expires.checked_sub(Uint64::one()).unwrap();
        assert!(app
            .execute_contract(
                agent.clone(),
                mandate.clone(),
                &accept(&expired, &agent_sk),
                &[]
            )
            .is_err());
        assert!(app
            .execute_contract(
                agent.clone(),
                mandate.clone(),
                &accept(&order, &seller_sk),
                &[]
            )
            .is_err());
        let valid = accept(&order, &agent_sk);
        if let ExecuteMsg::Accept {
            seller_signature, ..
        } = &valid
        {
            if prepare {
                let preparation = ExecuteMsg::PrepareOffer {
                    offer: order.clone(),
                    seller_signature: seller_signature.clone(),
                };
                assert!(app
                    .execute_contract(owner.clone(), mandate.clone(), &preparation, &[])
                    .is_err());
                app.execute_contract(agent.clone(), mandate.clone(), &preparation, &[])
                    .unwrap();
                let mut changed = order.clone();
                changed.price = changed.price.checked_add(Uint64::one()).unwrap();
                let altered = ExecuteMsg::Accept {
                    agent_signature: sign(
                        &agent_sk,
                        &order_digest(&env, &offer_digest(&env, &changed)),
                    ),
                    offer: changed,
                    seller_signature: seller_signature.clone(),
                };
                assert!(app
                    .execute_contract(agent.clone(), mandate.clone(), &altered, &[])
                    .is_err());
            }
        }
        app.execute_contract(agent.clone(), mandate.clone(), &valid, &[])
            .unwrap();
        assert!(app
            .execute_contract(agent.clone(), mandate.clone(), &valid, &[])
            .is_err());
        let (_, handle): (bool, Option<Uint64>) = app
            .wrap()
            .query_wasm_smart(&mandate, &QueryMsg::Status {})
            .unwrap();
        let handle = handle.unwrap();
        let digests = engine.evaluate(&app, &mandate);
        let digest = digests[handle.u64() as usize - 1].clone();
        let opening = engine.call(json!({"cmd":"decrypt_ck","digest":digest}));
        let actual: Uint64 = opening["value"]
            .as_str()
            .unwrap()
            .parse::<u64>()
            .unwrap()
            .into();
        assert_eq!(actual.u64(), expected);
        let batch = signing::batch(
            &domain(&app, &settlement),
            mandate.as_str(),
            &keys,
            1,
            &digests,
        );
        app.execute_contract(
            owner.clone(),
            settlement.clone(),
            &NativeExecute::PostBatch {
                source: mandate.to_string(),
                first: Uint64::one(),
                digests,
                signature: sign(&attest, &batch),
            },
            &[],
        )
        .unwrap();
        assert!(app
            .execute_contract(
                agent.clone(),
                mandate.clone(),
                &ExecuteMsg::Payout {
                    handle,
                    value: actual
                },
                &[]
            )
            .is_err());
        let reveal = signing::reveal(
            &domain(&app, &oracle),
            mandate.as_str(),
            &keys,
            handle.u64(),
            &digest,
            actual.u64(),
        );
        for (member, (_, sk)) in committee.iter().take(2).enumerate() {
            app.execute_contract(
                owner.clone(),
                oracle.clone(),
                &NativeExecute::Vote {
                    source: mandate.to_string(),
                    handle,
                    value: actual,
                    member: member as u8,
                    signature: sign(sk, &reveal),
                },
                &[],
            )
            .unwrap();
        }
        paid += expected;
        assert_eq!(
            app.wrap()
                .query_balance(&mill, "uqor")
                .unwrap()
                .amount
                .u128(),
            paid as u128
        );
        assert_eq!(
            app.wrap()
                .query_balance(&mandate, "uqor")
                .unwrap()
                .amount
                .u128(),
            0
        );
        assert_eq!(
            app.wrap()
                .query_balance(&owner, "uqor")
                .unwrap()
                .amount
                .u128(),
            150 - paid as u128
        );
    }
}
