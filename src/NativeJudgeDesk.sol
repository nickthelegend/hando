// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JudgeDesk} from "./JudgeDesk.sol";
import {FhishToken} from "fhish/src/usecases/TokenApp.sol";

/// A native linked key reserves the signed quote's exact backing. A separate EVM
/// settlement emits the FheOp events through Diana's Ethereum log index.
contract NativeJudgeDesk is JudgeDesk {
    mapping(bytes32 => uint256) public reservedBacking;

    event Reserved(bytes32 indexed quote, uint256 backingWei);
    event Refunded(bytes32 indexed quote, uint256 backingWei);

    constructor(FhishToken cash, address buyerAgent, bytes32 signingKeyHash)
        JudgeDesk(cash, buyerAgent, signingKeyHash) {}

    function reserve(Offer calldata offer) external payable {
        require(msg.sender == owner, "canonical account");
        require(offer.price != 0 && offer.expires >= block.timestamp && supplierKey[offer.payee] != 0, "invalid quote");
        bytes32 quote = offerDigest(offer);
        require(!usedTerms[offer.terms] && reservedBacking[quote] == 0, "already reserved or used");
        require(msg.value == uint256(offer.price) * token.unit(), "quote backing");
        reservedBacking[quote] = msg.value;
        emit Reserved(quote, msg.value);
    }

    function _fundOrder(bytes32 quote, uint64 price) internal override {
        uint256 backing = reservedBacking[quote];
        require(backing != 0 && backing == uint256(price) * token.unit(), "native reservation required");
        delete reservedBacking[quote];
        token.wrap{value: backing}(address(this), backing);
    }

    function refundExpired(Offer calldata offer) external {
        require(block.timestamp > offer.expires, "quote still live");
        bytes32 quote = offerDigest(offer);
        uint256 backing = reservedBacking[quote];
        require(backing != 0, "no reservation");
        delete reservedBacking[quote];
        (bool ok,) = payable(owner).call{value: backing}("");
        require(ok, "refund failed");
        emit Refunded(quote, backing);
    }
}
