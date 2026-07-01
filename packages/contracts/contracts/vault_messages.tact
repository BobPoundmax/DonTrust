// Don Trust — EscrowVault v3.1 shared constants and messages (ADR-0018)
//
// One vault holds many deals in a dict `dealId -> Deal`. Both TON and USDT
// Jetton escrows live in the same vault. There is NO on-chain DeliverResult
// signed by the executor and NO oracle timer/payout transactions: settlement
// after grace is an explicit action by the customer or the executor.

// --- currencies ---
const CURRENCY_TON: Int = 0;
const CURRENCY_JETTON: Int = 1;

// --- per-deal status ---
const STATUS_OPEN: Int = 0; // escrow funded, awaiting executor PayFee
const STATUS_ACTIVE: Int = 1; // fee paid, work in progress / settlement window
const STATUS_COMPLETED: Int = 2; // balance settled to 0
const STATUS_CANCELLED: Int = 3; // reserved (customer cancel before fee)

// --- jetton forward-payload ops (OpenDeal / PayFee arriving via jetton transfer) ---
const JETTON_OP_OPEN_DEAL: Int = 0x4f50454e; // "OPEN"
const JETTON_OP_PAY_FEE: Int = 0x50464545; // "PFEE"

// --- gas / dust (nano) ---
const TON_DUST: Int = 10000000; // 0.01 TON — min meaningful chunk + gas floor
const JETTON_FWD_TON: Int = 50000000; // 0.05 TON carried with an outbound jetton transfer
const JETTON_DUST: Int = 10000; // 0.01 USDT (6 decimals) — jetton min chunk floor

// Per-deal record stored in the vault dict.
struct Deal {
    customer: Address;
    executor: Address;
    escrowAmount: Int as coins; // original escrow (basis for min PayPartial chunk)
    balance: Int as coins; // remaining escrow held for this deal
    depositPercent: Int as uint8; // executor platform fee percent (N%)
    deadline: Int as uint32; // work deadline (unix seconds)
    gracePeriod: Int as uint32; // grace seconds after deadline
    currency: Int as uint8;
    status: Int as uint8;
    feePaid: Bool;
    resultDelivered: Bool; // mirrored from off-chain deliver by the oracle
    disputed: Bool; // mirrored from off-chain dispute by the oracle
    remainderRequested: Bool; // customer asked to hold remainder; blocks ClaimRemaining
}

// Customer opens + funds a TON escrow deal. (Jetton deals arrive via jetton transfer.)
message OpenDeal {
    dealId: Int as uint64;
    executor: Address;
    escrowAmount: Int as coins;
    depositPercent: Int as uint8;
    deadline: Int as uint32;
    gracePeriod: Int as uint32;
    currency: Int as uint8;
}

// Executor pays N% platform fee -> treasury. (Jetton fee arrives via jetton transfer.)
message PayFee {
    dealId: Int as uint64;
}

// Customer cancels a funded OPEN deal before executor PayFee; refunds remaining escrow.
message CancelOpenDeal {
    dealId: Int as uint64;
}

// Customer pays a chunk to the executor. Repeatable, capped by balance.
message PayPartial {
    dealId: Int as uint64;
    amount: Int as coins;
}

// Customer releases the full remaining balance to the executor. Allowed even if disputed.
message Release {
    dealId: Int as uint64;
}

// Customer extends the on-chain work deadline (only to a later date).
message ExtendDeadline {
    dealId: Int as uint64;
    newDeadline: Int as uint32;
}

// Customer requests the remainder be held; blocks executor ClaimRemaining. After deliver only.
message RequestRemainder {
    dealId: Int as uint64;
}

// Customer reverses a remainder request; ClaimRemaining becomes available again after grace.
message CancelRemainderRequest {
    dealId: Int as uint64;
}

// Executor claims the remaining balance after deadline+grace, if no remainder request is open.
message ClaimRemaining {
    dealId: Int as uint64;
}

// Executor declines the remaining balance; it is refunded to the customer.
message DeclineRemaining {
    dealId: Int as uint64;
}

// Oracle resolves a disputed deal: refundPercent% -> customer, remainder -> executor.
message Resolve {
    dealId: Int as uint64;
    refundPercent: Int as uint8;
}

// Oracle mirrors off-chain deliver so RequestRemainder can be gated on-chain. No funds move.
message MarkDelivered {
    dealId: Int as uint64;
}

// Oracle mirrors an off-chain dispute open. No funds move.
message SetDisputed {
    dealId: Int as uint64;
}

// Standard jetton transfer notification (TEP-74). Carries OpenDeal / PayFee in forward payload.
message JettonTransferNotification {
    queryId: Int as uint64;
    amount: Int as coins;
    sender: Address;
    forwardPayload: Slice as remaining;
}

// Standard jetton transfer body (TEP-74) for outbound payouts from the vault jetton wallet.
message(0xf8a7ea5) JettonTransfer {
    queryId: Int as uint64;
    amount: Int as coins;
    destination: Address;
    response_destination: Address;
    custom_payload: Cell?;
    forward_ton_amount: Int as coins;
    forward_payload: Slice as remaining;
}
