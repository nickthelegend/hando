// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HandoMandate} from "./HandoMandate.sol";
import {FhishToken} from "fhish/src/usecases/TokenApp.sol";
import {FHE, euint64, ebool} from "fhish/src/FHE.sol";

/// Hosted mandate. Each session has independent signed terms and one checkout.
contract JudgeDesk is HandoMandate {
    mapping(bytes32 => bool) public usedTerms;
    mapping(uint256 => bytes32) public requestedQuote;
    event CheckRequested(uint256 indexed id, bytes32 indexed quote, bytes32 zeroCheck);
    event OrderChecked(uint256 indexed id, bytes32 indexed quote, bool nothingMoved);

    constructor(FhishToken cash, address buyerAgent, bytes32 signingKeyHash)
        HandoMandate(cash, buyerAgent, signingKeyHash) {}

    function _consume(bytes32 terms) internal override {
        require(!usedTerms[terms], "session already consumed");
        usedTerms[terms] = true;
        consumed = true;
    }

    function _afterPayment(bytes32 quote, euint64 moved, euint64 zero) internal override {
        ebool empty = FHE.makePubliclyDecryptable(FHE.eq(moved, zero));
        bytes32 handle = FHE.toBytes32(empty);
        uint256 id = oracle.requestDecryption(handle, this.onCheck.selector);
        requestedQuote[id] = quote;
        emit CheckRequested(id, quote, handle);
    }

    function onCheck(uint256 id, uint64 value) external onlyOracle {
        require(value <= 1, "invalid result");
        emit OrderChecked(id, requestedQuote[id], value == 1);
    }
}
