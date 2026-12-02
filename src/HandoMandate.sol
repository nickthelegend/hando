// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool, externalEbool} from "fhish/src/FHE.sol";
import {TokenApp, FhishToken} from "fhish/src/usecases/TokenApp.sol";
import {PQC} from "fhish/src/lib/PQC.sol";

/// One mandate buys one item. Both private predicates follow the same public path.
contract HandoMandate is TokenApp {
    struct Candidate {
        address payee;
        bytes32 signingKeyHash;
        externalEbool member;
        bytes proof;
    }

    struct Offer {
        address payee;
        uint64 price;
        uint64 expires;
        bytes32 terms;
    }

    address public immutable owner;
    address public immutable agent;
    bytes32 public immutable agentKeyHash;
    mapping(address => bytes32) public supplierKey;
    mapping(address => ebool) private membership;
    euint64 private ceiling;
    bool public consumed;

    event Processed(bytes32 indexed quote, bytes32 encryptedMovement);

    constructor(FhishToken cash, address buyerAgent, bytes32 signingKeyHash) TokenApp(cash) {
        require(buyerAgent != address(0) && signingKeyHash != 0, "agent");
        owner = msg.sender;
        agent = buyerAgent;
        agentKeyHash = signingKeyHash;
    }

    function configure(Input calldata limit, Candidate[] calldata candidates) external {
        require(msg.sender == owner && !FHE.isInitialized(ceiling), "owner or configured");
        require(candidates.length >= 2 && candidates.length <= 3, "roster");
        ceiling = _input(limit);
        for (uint256 i; i < candidates.length; ++i) {
            Candidate calldata c = candidates[i];
            require(
                c.payee != address(0) && c.payee != address(this) && c.signingKeyHash != 0 && supplierKey[c.payee] == 0,
                "candidate"
            );
            supplierKey[c.payee] = c.signingKeyHash;
            membership[c.payee] = FHE.fromExternal(c.member, c.proof);
        }
    }

    function offerDigest(Offer calldata o) public view returns (bytes32) {
        return keccak256(abi.encode("BlindBuyer/offer/1", block.chainid, address(this), o));
    }

    function orderDigest(bytes32 quote) public view returns (bytes32) {
        return keccak256(abi.encode("BlindBuyer/order/1", block.chainid, address(this), quote));
    }

    function accept(
        Offer calldata o,
        bytes calldata sellerKey,
        bytes calldata sellerSig,
        bytes calldata buyerKey,
        bytes calldata buyerSig
    ) external {
        require(msg.sender == agent, "agent or consumed");
        _consume(o.terms);
        require(o.price > 0 && o.expires >= block.timestamp, "invalid quote");
        bytes32 quote = offerDigest(o);
        require(
            keccak256(sellerKey) == supplierKey[o.payee] && PQC.verifyDigest(sellerKey, sellerSig, quote),
            "supplier signature"
        );
        require(
            keccak256(buyerKey) == agentKeyHash && PQC.verifyDigest(buyerKey, buyerSig, orderDigest(quote)),
            "agent signature"
        );
        _fundOrder(quote, o.price);
        euint64 amount = FHE.asEuint64(o.price);
        euint64 zero = _zero();
        euint64 withinLimit = FHE.select(FHE.le(amount, ceiling), amount, zero);
        euint64 moved = _send(token, o.payee, FHE.select(membership[o.payee], withinLimit, zero));
        FHE.allow(moved, owner);
        emit Processed(quote, FHE.toBytes32(moved));
        _afterPayment(quote, moved, zero);
    }

    function _fundOrder(bytes32, uint64) internal virtual {}

    function _consume(bytes32) internal virtual {
        require(!consumed, "agent or consumed");
        consumed = true;
    }

    function _afterPayment(bytes32, euint64, euint64) internal virtual {}

    function reclaim(Input calldata amount) external {
        require(msg.sender == owner, "owner");
        _send(token, owner, _input(amount));
    }
}
