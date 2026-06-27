// Don Trust escrow — shared constants and messages

const CURRENCY_TON: Int = 0;
const CURRENCY_JETTON: Int = 1;

const STATUS_AWAITING_CUSTOMER: Int = 0;
const STATUS_AWAITING_EXECUTOR: Int = 1;
const STATUS_ACTIVE: Int = 2;
const STATUS_AWAITING_ACCEPTANCE: Int = 3;
const STATUS_GRACE: Int = 4;
const STATUS_DISPUTED: Int = 5;
const STATUS_COMPLETED: Int = 6;
const STATUS_CANCELLED: Int = 7;

const JETTON_TRANSFER_NOTIFICATION: Int = 0x7362d09c;

message CreateDeal {
    dealId: Int as uint64;
    customer: Address;
    executor: Address;
    escrowAmount: Int as coins;
    depositPercent: Int as uint8;
    deadline: Int as uint32;
    gracePeriod: Int as uint32;
    currency: Int as uint8;
}

message CustomerDeposit {}

message ExecutorDeposit {}

message DeliverResult {}

message ReleaseFull {}

message ReleasePartial {
    executorAmount: Int as coins;
}

message OpenDispute {}

message OracleResolve {
    refundPercent: Int as uint8;
}

message EnterGrace {}

message TriggerAutoRelease {}

message UpdateDeadline {
    newDeadline: Int as uint32;
}

message CancelDeal {}

message JettonTransferNotification {
    queryId: Int as uint64;
    amount: Int as coins;
    sender: Address;
    forwardPayload: Slice as remaining;
}

message(0xf8a7ea5) JettonTransfer {
    queryId: Int as uint64;
    amount: Int as coins;
    destination: Address;
    response_destination: Address;
    custom_payload: Cell?;
    forward_ton_amount: Int as coins;
    forward_payload: Slice as remaining;
}
