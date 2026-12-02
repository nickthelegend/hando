// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BlindBuyer} from "../src/BlindBuyer.sol";
import {NativeJudgeDesk} from "../src/NativeJudgeDesk.sol";
import {JudgeDesk} from "../src/JudgeDesk.sol";
import {HandoMandate} from "../src/HandoMandate.sol";
import {TokenApp, FhishToken} from "fhish/src/usecases/TokenApp.sol";
import {externalEuint64, externalEbool, euint64} from "fhish/src/FHE.sol";
import {FhishBase, Vm, FhishExecutor} from "fhish/test/utils/FhishBase.sol";
import {Pqc} from "fhish/test/utils/PqcHarness.sol";

interface CallCount {
    function expectCall(address callee, bytes calldata data, uint64 count) external;
}

contract HandoMandateTest is FhishBase {
    HandoMandate buyer;
    FhishToken cash;
    bytes sellerKey;
    bytes agentKey;
    mapping(bytes32 => uint256) values;

    function setUp() public override {
        super.setUp();
        sellerKey = Pqc.pk(31);
        agentKey = Pqc.pk(32);
        cash = new FhishToken(executor, oracle, FhishToken.Mode.Native, address(0), 1, 0, "Unit", "U");
        buyer = new HandoMandate(cash, alice, keccak256(agentKey));
        cash.wrap{value: 20}(address(buyer), 20);
    }

    function candidate(address payee, bool allowed) private returns (HandoMandate.Candidate memory) {
        bytes32 id = keccak256(abi.encode(payee, allowed));
        values[id] = allowed ? 1 : 0;
        (bytes32 h, bytes memory p) = _input(address(buyer), address(this), id, 0);
        return BlindBuyer.Candidate(payee, keccak256(sellerKey), externalEbool.wrap(h), p);
    }

    function configure(bool allowed, uint64 limit) private {
        configureRoster(allowed, limit, 2);
    }

    function configureRoster(bool allowed, uint64 limit, uint256 count) private {
        HandoMandate.Candidate[] memory roster = new HandoMandate.Candidate[](count);
        roster[0] = candidate(address(this), allowed);
        roster[1] = candidate(address(cash), !allowed);
        if (count == 3) roster[2] = candidate(address(token), false);
        bytes32 id = keccak256(abi.encode("limit", limit));
        values[id] = limit;
        (bytes32 h, bytes memory p) = _input(address(buyer), address(this), id, 5);
        buyer.configure(TokenApp.Input(externalEuint64.wrap(h), p), roster);
    }

    // Interpret the actual executor instructions over known test vectors.
    function evaluate() private {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != address(executor) || logs[i].topics[0] != FhishExecutor.FheOp.selector) continue;
            (FhishExecutor.Op op, bytes32 a, bytes32 b, bytes32 c,) =
                abi.decode(logs[i].data, (FhishExecutor.Op, bytes32, bytes32, bytes32, bytes32));
            assertFalse(executor.isAllowed(logs[i].topics[2], alice));
            assertFalse(executor.publicDecryptable(logs[i].topics[2]));
            uint256 v;
            if (op == FhishExecutor.Op.Input) v = values[a];
            else if (op == FhishExecutor.Op.Trivial) v = uint256(a);
            else if (op == FhishExecutor.Op.Select) v = values[a] == 1 ? values[b] : values[c];
            else if (op == FhishExecutor.Op.Le) v = values[a] <= values[b] ? 1 : 0;
            else if (op == FhishExecutor.Op.Sub) v = values[a] - values[b];
            else if (op == FhishExecutor.Op.Add) v = values[a] + values[b];
            else revert("unexpected operation");
            values[logs[i].topics[2]] = v;
        }
    }

    function exercise(bool allowed, uint64 limit, uint64 price, uint64 paid) private {
        configure(allowed, limit);
        checkTransfer(address(this), price, paid);
    }

    function checkTransfer(address payee, uint64 price, uint64 paid) private {
        HandoMandate.Offer memory o = HandoMandate.Offer(payee, price, uint64(block.timestamp), keccak256("paper"));
        bytes32 quote = buyer.offerDigest(o);
        bytes memory sig = Pqc.sign(31, quote);
        bytes memory order = Pqc.sign(32, buyer.orderDigest(quote));
        vm.prank(alice);
        buyer.accept(o, sellerKey, sig, agentKey, order);
        evaluate();
        assertEq(values[euint64.unwrap(cash.confidentialBalanceOf(payee))], paid);
        assertEq(values[euint64.unwrap(cash.confidentialBalanceOf(address(buyer)))], 20 - paid);
        vm.expectRevert("agent or consumed");
        vm.prank(alice);
        buyer.accept(o, sellerKey, sig, agentKey, order);
    }

    function testHostedSessionReplayAndCallbackAuthority() public {
        JudgeDesk desk = new JudgeDesk(cash, alice, keccak256(agentKey));
        buyer = desk;
        cash.wrap{value: 20}(address(desk), 20);
        configure(true, 8);
        HandoMandate.Offer memory offer = HandoMandate.Offer(address(this), 9, uint64(block.timestamp), keccak256("session"));
        bytes32 quote = desk.offerDigest(offer);
        bytes memory supplier = Pqc.sign(31, quote);
        bytes memory order = Pqc.sign(32, desk.orderDigest(quote));
        vm.prank(alice);
        desk.accept(offer, sellerKey, supplier, agentKey, order);
        assertTrue(desk.usedTerms(offer.terms));
        assertEq(desk.requestedQuote(0), quote);
        vm.expectRevert("session already consumed");
        vm.prank(alice);
        desk.accept(offer, sellerKey, supplier, agentKey, order);
        vm.expectRevert(bytes4(keccak256("OnlyOracle()")));
        desk.onCheck(0, 1);
    }

    function testNativeReservationNeverCallsExecutor() public {
        NativeJudgeDesk desk = new NativeJudgeDesk(cash, alice, keccak256(agentKey));
        buyer = desk;
        configure(true, 12);
        HandoMandate.Offer memory offer = HandoMandate.Offer(address(this), 9, uint64(block.timestamp + 60), keccak256("reserve only"));
        // Empty calldata prefix matches every executor method, including nested calls from the token.
        CallCount(address(vm)).expectCall(address(executor), bytes(""), 0);
        desk.reserve{value: 9}(offer);
        assertEq(desk.reservedBacking(desk.offerDigest(offer)), 9);
    }

    function testNativeBackingFundsOnlyItsSignedOrder() public {
        NativeJudgeDesk desk = new NativeJudgeDesk(cash, alice, keccak256(agentKey));
        buyer = desk;
        configure(true, 12);
        HandoMandate.Offer memory offer = HandoMandate.Offer(address(this), 9, uint64(block.timestamp + 60), keccak256("native"));
        bytes32 quote = desk.offerDigest(offer);
        bytes memory supplier = Pqc.sign(31, quote);
        bytes memory agent = Pqc.sign(32, desk.orderDigest(quote));
        vm.expectRevert("native reservation required");
        vm.prank(alice);
        desk.accept(offer, sellerKey, supplier, agentKey, agent);

        desk.reserve{value: 9}(offer);
        assertEq(desk.reservedBacking(quote), 9);
        vm.prank(alice);
        desk.accept(offer, sellerKey, supplier, agentKey, agent);
        assertEq(desk.reservedBacking(quote), 0);
        assertEq(desk.requestedQuote(0), quote);
        assertEq(address(desk).balance, 0);
    }

    function testExpiredSignedOfferLeavesMandateUsable() public {
        configure(true, 8);
        HandoMandate.Offer memory offer = HandoMandate.Offer(address(this), 8, uint64(block.timestamp - 1), keccak256("expiry"));
        bytes32 quote = buyer.offerDigest(offer);
        bytes memory sellerSig = Pqc.sign(31, quote);
        bytes memory buyerSig = Pqc.sign(32, buyer.orderDigest(quote));
        vm.expectRevert("invalid quote");
        vm.prank(alice);
        buyer.accept(offer, sellerKey, sellerSig, agentKey, buyerSig);
        assertFalse(buyer.consumed());
        checkTransfer(address(this), 8, 8);
    }

    function testInclusiveCeiling() public {
        exercise(true, 9, 9, 9);
    }

    function testOverLimit() public {
        exercise(true, 8, 9, 0);
    }

    function testDeniedSupplier() public {
        exercise(false, 12, 9, 0);
    }

    function testThirdSupplierWithEncryptedDenial() public {
        configureRoster(true, 12, 3);
        checkTransfer(address(token), 9, 0);
    }

    function testInsufficientFunding() public {
        exercise(true, 21, 21, 0);
    }

    function testSupplierCannotAuthorizeBuyerOrder() public {
        configure(true, 9);
        HandoMandate.Offer memory o = HandoMandate.Offer(address(this), 8, uint64(block.timestamp), bytes32(0));
        bytes32 quote = buyer.offerDigest(o);
        bytes memory sellerSig = Pqc.sign(31, quote);
        bytes memory wrongOrder = Pqc.sign(31, buyer.orderDigest(quote));
        vm.expectRevert("agent signature");
        vm.prank(alice);
        buyer.accept(o, sellerKey, sellerSig, agentKey, wrongOrder);
        assertFalse(buyer.consumed());
    }

    function testChangedPriceInvalidatesSignature() public {
        configure(true, 9);
        HandoMandate.Offer memory o = HandoMandate.Offer(address(this), 8, uint64(block.timestamp), bytes32(0));
        bytes memory sig = Pqc.sign(31, buyer.offerDigest(o));
        ++o.price;
        vm.expectRevert("supplier signature");
        vm.prank(alice);
        buyer.accept(o, sellerKey, sig, agentKey, "");
        assertFalse(buyer.consumed());
    }
}
