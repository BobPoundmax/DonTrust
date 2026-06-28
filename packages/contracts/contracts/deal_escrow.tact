import "./messages.tact";

inline fun sendTon(to: Address, amount: Int, mode: Int) {
    send(SendParameters{
        to: to,
        value: amount,
        mode: mode,
        bounce: true,
        body: null,
    });
}

contract DealEscrow {
    dealId: Int as uint64;
    customer: Address;
    executor: Address;
    oracle: Address;
    treasury: Address;
    jettonMaster: Address;
    escrowAmount: Int as coins;
    depositPercent: Int as uint8;
    deadline: Int as uint32;
    gracePeriod: Int as uint32;
    currency: Int as uint8;
    status: Int as uint8 = STATUS_AWAITING_CUSTOMER;
    resultDelivered: Bool = false;
    disputed: Bool = false;
    customerDeposited: Bool = false;
    executorDeposited: Bool = false;
    jettonEscrowBalance: Int as coins = 0;
    jettonWallet: Address? = null;

    init(
        dealId: Int,
        customer: Address,
        executor: Address,
        oracle: Address,
        treasury: Address,
        jettonMaster: Address,
        escrowAmount: Int,
        depositPercent: Int,
        deadline: Int,
        gracePeriod: Int,
        currency: Int,
    ) {
        self.dealId = dealId;
        self.customer = customer;
        self.executor = executor;
        self.oracle = oracle;
        self.treasury = treasury;
        self.jettonMaster = jettonMaster;
        self.escrowAmount = escrowAmount;
        self.depositPercent = depositPercent;
        self.deadline = deadline;
        self.gracePeriod = gracePeriod;
        self.currency = currency;
    }

    fun requireCustomer() {
        require(sender() == self.customer, "not customer");
    }

    fun requireExecutor() {
        require(sender() == self.executor, "not executor");
    }

    fun requireOracle() {
        require(sender() == self.oracle, "not oracle");
    }

    fun requireCustomerOrOracle() {
        require(sender() == self.customer || sender() == self.oracle, "not customer or oracle");
    }

    fun requireParticipant() {
        require(
            sender() == self.customer || sender() == self.executor,
            "not participant",
        );
    }

    fun requireNotCompleted() {
        require(
            self.status != STATUS_COMPLETED && self.status != STATUS_CANCELLED,
            "deal closed",
        );
    }

    fun recordJettonWallet() {
        if (self.jettonWallet == null) {
            self.jettonWallet = sender();
        }
    }

    fun sendJetton(to: Address, amount: Int) {
        require(self.jettonWallet != null, "no jetton wallet");
        require(amount > 0, "zero jetton");
        require(self.jettonEscrowBalance >= amount, "insufficient jetton balance");
        self.jettonEscrowBalance = self.jettonEscrowBalance - amount;
        send(SendParameters{
            to: self.jettonWallet!!,
            value: ton("0.05"),
            mode: SendPayGasSeparately,
            bounce: true,
            body: JettonTransfer{
                queryId: 0,
                amount: amount,
                destination: to,
                response_destination: myAddress(),
                custom_payload: null,
                forward_ton_amount: 1,
                forward_payload: emptySlice(),
            }.toCell(),
        });
    }

    fun releaseAllTonToExecutor() {
        let balance: Int = myBalance();
        let keep: Int = ton("0.01");
        let sendAmount: Int = balance - keep;
        require(sendAmount > 0, "empty escrow");
        sendTon(self.executor, sendAmount, SendPayGasSeparately);
    }

    fun refundCustomerTon() {
        let balance: Int = myBalance();
        let keep: Int = ton("0.01");
        let sendAmount: Int = balance - keep;
        if (sendAmount > 0) {
            sendTon(self.customer, sendAmount, SendPayGasSeparately);
        }
    }

    fun splitTonEscrow(customerAmount: Int, executorAmount: Int) {
        if (customerAmount > 0) {
            sendTon(self.customer, customerAmount, SendPayGasSeparately);
        }
        if (executorAmount > 0) {
            sendTon(self.executor, executorAmount, SendPayGasSeparately);
        }
    }

    fun releaseAllJettonToExecutor() {
        self.sendJetton(self.executor, self.escrowAmount);
    }

    fun splitJettonEscrow(customerAmount: Int, executorAmount: Int) {
        if (customerAmount > 0) {
            self.sendJetton(self.customer, customerAmount);
        }
        if (executorAmount > 0) {
            self.sendJetton(self.executor, executorAmount);
        }
    }

    fun refundCustomerJetton() {
        if (self.jettonEscrowBalance > 0) {
            self.sendJetton(self.customer, self.jettonEscrowBalance);
        }
    }

    receive(msg: CustomerDeposit) {
        self.requireCustomer();
        self.requireNotCompleted();
        require(self.status == STATUS_AWAITING_CUSTOMER, "bad status");
        require(self.currency == CURRENCY_TON, "not TON deal");
        require(!self.customerDeposited, "already deposited");
        require(context().value >= self.escrowAmount, "insufficient escrow");
        self.customerDeposited = true;
        self.status = STATUS_AWAITING_EXECUTOR;
    }

    receive(msg: ExecutorDeposit) {
        self.requireExecutor();
        self.requireNotCompleted();
        require(self.status == STATUS_AWAITING_EXECUTOR, "bad status");
        require(self.customerDeposited, "customer not deposited");
        require(!self.executorDeposited, "already deposited");
        require(self.currency == CURRENCY_TON, "jetton uses transfer");

        let deposit: Int = (self.escrowAmount * self.depositPercent) / 100;
        require(deposit > 0, "deposit zero");
        require(context().value >= deposit, "insufficient deposit");
        sendTon(self.treasury, deposit, SendRemainingValue);

        self.executorDeposited = true;
        self.status = STATUS_ACTIVE;
    }

    receive(msg: DeliverResult) {
        self.requireExecutor();
        self.requireNotCompleted();
        require(
            self.status == STATUS_ACTIVE || self.status == STATUS_GRACE,
            "bad status",
        );
        self.resultDelivered = true;
        self.status = STATUS_AWAITING_ACCEPTANCE;
    }

    receive(msg: ReleaseFull) {
        self.requireNotCompleted();
        require(
            sender() == self.customer || sender() == self.oracle,
            "unauthorized",
        );
        require(
            self.status == STATUS_AWAITING_ACCEPTANCE || self.status == STATUS_GRACE,
            "bad status",
        );
        require(!self.disputed, "disputed");
        if (self.currency == CURRENCY_TON) {
            self.releaseAllTonToExecutor();
        } else {
            self.releaseAllJettonToExecutor();
        }
        self.status = STATUS_COMPLETED;
    }

    receive(msg: ReleasePartial) {
        self.requireOracle();
        self.requireNotCompleted();
        require(
            self.status == STATUS_AWAITING_ACCEPTANCE
                || self.status == STATUS_GRACE
                || self.status == STATUS_DISPUTED,
            "bad status",
        );

        let execAmount: Int = msg.executorAmount;
        let minExec: Int = self.escrowAmount / 100;
        require(execAmount >= minExec, "min 1% executor");
        require(execAmount <= self.escrowAmount, "too much");

        let customerAmount: Int = self.escrowAmount - execAmount;
        if (self.currency == CURRENCY_TON) {
            self.splitTonEscrow(customerAmount, execAmount);
        } else {
            self.splitJettonEscrow(customerAmount, execAmount);
        }
        self.status = STATUS_COMPLETED;
    }

    receive(msg: OpenDispute) {
        self.requireParticipant();
        self.requireNotCompleted();
        require(!self.disputed, "already disputed");
        self.disputed = true;
        self.status = STATUS_DISPUTED;
    }

    receive(msg: OracleResolve) {
        self.requireOracle();
        self.requireNotCompleted();
        require(self.disputed, "not disputed");

        let refundPercent: Int = msg.refundPercent;
        require(refundPercent <= 100, "bad percent");

        let refundAmount: Int = (self.escrowAmount * refundPercent) / 100;
        let execAmount: Int = self.escrowAmount - refundAmount;

        if (self.currency == CURRENCY_TON) {
            self.splitTonEscrow(refundAmount, execAmount);
        } else {
            self.splitJettonEscrow(refundAmount, execAmount);
        }
        self.status = STATUS_COMPLETED;
    }

    receive(msg: EnterGrace) {
        self.requireOracle();
        self.requireNotCompleted();
        require(!self.disputed, "disputed");
        require(now() > self.deadline, "deadline not passed");
        self.status = STATUS_GRACE;
    }

    receive(msg: TriggerAutoRelease) {
        self.requireOracle();
        self.requireNotCompleted();
        require(!self.disputed, "disputed");
        require(self.resultDelivered, "no result");
        require(now() >= self.deadline + self.gracePeriod, "grace not expired");
        require(
            self.status == STATUS_GRACE || self.status == STATUS_AWAITING_ACCEPTANCE,
            "bad status",
        );
        if (self.currency == CURRENCY_TON) {
            self.releaseAllTonToExecutor();
        } else {
            self.releaseAllJettonToExecutor();
        }
        self.status = STATUS_COMPLETED;
    }

    receive(msg: UpdateDeadline) {
        self.requireOracle();
        self.requireNotCompleted();
        require(msg.newDeadline > now(), "must be future");
        self.deadline = msg.newDeadline;
    }

    receive(msg: CancelDeal) {
        self.requireCustomerOrOracle();
        self.requireNotCompleted();
        require(
            self.status == STATUS_AWAITING_CUSTOMER
                || self.status == STATUS_AWAITING_EXECUTOR,
            "cannot cancel",
        );
        if (self.currency == CURRENCY_TON && self.customerDeposited) {
            self.refundCustomerTon();
        } else if (self.currency == CURRENCY_JETTON && self.customerDeposited) {
            self.refundCustomerJetton();
        }
        self.status = STATUS_CANCELLED;
    }

    receive(msg: JettonTransferNotification) {
        self.requireNotCompleted();
        require(self.currency == CURRENCY_JETTON, "not jetton deal");
        self.recordJettonWallet();

        if (self.status == STATUS_AWAITING_CUSTOMER && !self.customerDeposited) {
            require(msg.sender == self.customer, "not customer jetton");
            require(msg.amount >= self.escrowAmount, "insufficient jetton");
            self.jettonEscrowBalance = self.jettonEscrowBalance + msg.amount;
            self.customerDeposited = true;
            self.status = STATUS_AWAITING_EXECUTOR;
            return;
        }

        if (self.status == STATUS_AWAITING_EXECUTOR && !self.executorDeposited) {
            require(msg.sender == self.executor, "not executor jetton");
            let deposit: Int = (self.escrowAmount * self.depositPercent) / 100;
            require(msg.amount >= deposit, "insufficient jetton deposit");
            self.jettonEscrowBalance = self.jettonEscrowBalance + msg.amount;
            self.sendJetton(self.treasury, deposit);
            self.executorDeposited = true;
            self.status = STATUS_ACTIVE;
        }
    }

    bounced(msg: bounced<JettonTransferNotification>) {}
}
