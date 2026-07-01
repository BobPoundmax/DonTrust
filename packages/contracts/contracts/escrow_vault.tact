import "./vault_messages.tact";

// Final settlement transfer to a user wallet. Gas is covered by the incoming
// message value (SendPayGasSeparately), so pooled funds of other deals are safe.
inline fun sendTon(to: Address, amount: Int) {
    send(SendParameters{
        to: to,
        value: amount,
        mode: SendPayGasSeparately,
        bounce: false,
        body: null,
    });
}

// EscrowVault v3.1 — single contract, dict dealId -> Deal, TON + USDT Jetton.
contract EscrowVault {
    oracle: Address;
    treasury: Address;
    jettonMaster: Address;
    defaultGracePeriod: Int as uint32;
    jettonWallet: Address? = null;
    deals: map<Int as uint64, Deal>;

    init(
        oracle: Address,
        treasury: Address,
        jettonMaster: Address,
        defaultGracePeriod: Int,
    ) {
        self.oracle = oracle;
        self.treasury = treasury;
        self.jettonMaster = jettonMaster;
        self.defaultGracePeriod = defaultGracePeriod;
    }

    // Deploy / top-up. Keep the value as a gas buffer.
    receive() {}

    // ---- helpers ----

    fun mustDeal(dealId: Int): Deal {
        let d: Deal? = self.deals.get(dealId);
        require(d != null, "no deal");
        return d!!;
    }

    fun minChunk(deal: Deal): Int {
        let onePct: Int = deal.escrowAmount / 100;
        let dust: Int = deal.currency == CURRENCY_TON ? TON_DUST : JETTON_DUST;
        if (onePct > dust) {
            return onePct;
        }
        return dust;
    }

    fun recordJettonWallet() {
        if (self.jettonWallet == null) {
            self.jettonWallet = sender();
        } else {
            require(sender() == self.jettonWallet!!, "bad jetton wallet");
        }
    }

    fun sendJetton(to: Address, amount: Int) {
        require(self.jettonWallet != null, "no jetton wallet");
        require(amount > 0, "zero jetton");
        send(SendParameters{
            to: self.jettonWallet!!,
            value: JETTON_FWD_TON,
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

    fun payExecutor(deal: Deal, amount: Int) {
        if (deal.currency == CURRENCY_TON) {
            require(context().value >= TON_DUST, "gas");
            sendTon(deal.executor, amount);
        } else {
            require(context().value >= JETTON_FWD_TON + TON_DUST, "gas");
            self.sendJetton(deal.executor, amount);
        }
    }

    fun payCustomer(deal: Deal, amount: Int) {
        if (deal.currency == CURRENCY_TON) {
            require(context().value >= TON_DUST, "gas");
            sendTon(deal.customer, amount);
        } else {
            require(context().value >= JETTON_FWD_TON + TON_DUST, "gas");
            self.sendJetton(deal.customer, amount);
        }
    }

    // ---- customer: open + fund (TON) ----

    receive(msg: OpenDeal) {
        require(msg.currency == CURRENCY_TON, "jetton opens via transfer");
        require(self.deals.get(msg.dealId) == null, "deal exists");
        require(msg.escrowAmount > 0, "zero escrow");
        require(msg.depositPercent >= 1 && msg.depositPercent <= 100, "bad percent");
        require(context().value >= msg.escrowAmount + TON_DUST, "insufficient escrow");

        let grace: Int = msg.gracePeriod;
        if (grace == 0) {
            grace = self.defaultGracePeriod;
        }

        self.deals.set(msg.dealId, Deal{
            customer: sender(),
            executor: msg.executor,
            escrowAmount: msg.escrowAmount,
            balance: msg.escrowAmount,
            depositPercent: msg.depositPercent,
            deadline: msg.deadline,
            gracePeriod: grace,
            currency: CURRENCY_TON,
            status: STATUS_OPEN,
            feePaid: false,
            resultDelivered: false,
            disputed: false,
            remainderRequested: false,
        });
    }

    // ---- executor: platform fee (TON) ----

    receive(msg: PayFee) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(deal.currency == CURRENCY_TON, "jetton fee via transfer");
        require(sender() == deal.executor, "not executor");
        require(deal.status == STATUS_OPEN, "bad status");
        require(!deal.feePaid, "fee paid");

        let fee: Int = (deal.escrowAmount * deal.depositPercent) / 100;
        require(fee > 0, "zero fee");
        require(context().value >= fee + TON_DUST, "insufficient fee");
        sendTon(self.treasury, fee);

        deal.feePaid = true;
        deal.status = STATUS_ACTIVE;
        self.deals.set(msg.dealId, deal);
    }

    // ---- customer: cancel before executor fee ----

    receive(msg: CancelOpenDeal) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.customer || sender() == self.oracle, "not customer or oracle");
        require(deal.status == STATUS_OPEN, "bad status");
        require(!deal.feePaid, "fee paid");
        require(deal.balance > 0, "empty");

        self.payCustomer(deal, deal.balance);
        deal.balance = 0;
        deal.status = STATUS_CANCELLED;
        self.deals.set(msg.dealId, deal);
    }

    // ---- customer: partial payment ----

    receive(msg: PayPartial) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.customer, "not customer");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(msg.amount > 0, "zero amount");
        require(msg.amount <= deal.balance, "over balance");

        let floor: Int = self.minChunk(deal);
        require(msg.amount >= floor || msg.amount == deal.balance, "below min chunk");

        self.payExecutor(deal, msg.amount);
        deal.balance = deal.balance - msg.amount;
        if (deal.balance == 0) {
            deal.status = STATUS_COMPLETED;
        }
        self.deals.set(msg.dealId, deal);
    }

    // ---- customer: full release (allowed even if disputed) ----

    receive(msg: Release) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.customer, "not customer");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(deal.balance > 0, "empty");

        self.payExecutor(deal, deal.balance);
        deal.balance = 0;
        deal.status = STATUS_COMPLETED;
        self.deals.set(msg.dealId, deal);
    }

    // ---- customer: extend deadline (later only) ----

    receive(msg: ExtendDeadline) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.customer, "not customer");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(msg.newDeadline > deal.deadline, "only later");
        deal.deadline = msg.newDeadline;
        self.deals.set(msg.dealId, deal);
    }

    // ---- customer: request / cancel remainder hold ----

    receive(msg: RequestRemainder) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.customer, "not customer");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(deal.resultDelivered, "not delivered");
        require(!deal.remainderRequested, "already requested");
        deal.remainderRequested = true;
        self.deals.set(msg.dealId, deal);
    }

    receive(msg: CancelRemainderRequest) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.customer, "not customer");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(deal.remainderRequested, "not requested");
        deal.remainderRequested = false;
        self.deals.set(msg.dealId, deal);
    }

    // ---- executor: claim / decline remainder after grace ----

    receive(msg: ClaimRemaining) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.executor, "not executor");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(!deal.remainderRequested, "remainder requested");
        require(!deal.disputed, "disputed");
        require(now() >= deal.deadline + deal.gracePeriod, "grace not passed");
        require(deal.balance > 0, "empty");

        self.payExecutor(deal, deal.balance);
        deal.balance = 0;
        deal.status = STATUS_COMPLETED;
        self.deals.set(msg.dealId, deal);
    }

    receive(msg: DeclineRemaining) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == deal.executor, "not executor");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(deal.balance > 0, "empty");

        self.payCustomer(deal, deal.balance);
        deal.balance = 0;
        deal.status = STATUS_COMPLETED;
        self.deals.set(msg.dealId, deal);
    }

    // ---- oracle: dispute resolution + off-chain state mirrors ----

    receive(msg: Resolve) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == self.oracle, "not oracle");
        require(deal.status == STATUS_ACTIVE, "bad status");
        require(deal.disputed, "not disputed");
        require(msg.refundPercent <= 100, "bad percent");
        require(deal.balance > 0, "empty");

        let refund: Int = (deal.balance * msg.refundPercent) / 100;
        let execAmount: Int = deal.balance - refund;
        if (refund > 0) {
            self.payCustomer(deal, refund);
        }
        if (execAmount > 0) {
            self.payExecutor(deal, execAmount);
        }
        deal.balance = 0;
        deal.status = STATUS_COMPLETED;
        self.deals.set(msg.dealId, deal);
    }

    receive(msg: MarkDelivered) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == self.oracle, "not oracle");
        require(deal.status == STATUS_ACTIVE, "bad status");
        deal.resultDelivered = true;
        self.deals.set(msg.dealId, deal);
    }

    receive(msg: SetDisputed) {
        let deal: Deal = self.mustDeal(msg.dealId);
        require(sender() == self.oracle, "not oracle");
        require(deal.status == STATUS_ACTIVE, "bad status");
        deal.disputed = true;
        self.deals.set(msg.dealId, deal);
    }

    // ---- jetton (USDT) inbound: OpenDeal / PayFee via forward payload ----

    receive(msg: JettonTransferNotification) {
        self.recordJettonWallet();

        let fwd: Slice = msg.forwardPayload;
        if (fwd.bits() < 32) {
            return; // unrecognized transfer: keep jettons in the pool, ignore
        }
        let op: Int = fwd.loadUint(32);

        if (op == JETTON_OP_OPEN_DEAL) {
            let dealId: Int = fwd.loadUint(64);
            let executor: Address = fwd.loadAddress();
            let depositPercent: Int = fwd.loadUint(8);
            let deadline: Int = fwd.loadUint(32);
            let gracePeriod: Int = fwd.loadUint(32);

            require(self.deals.get(dealId) == null, "deal exists");
            require(msg.amount > 0, "zero escrow");
            require(depositPercent >= 1 && depositPercent <= 100, "bad percent");

            let grace: Int = gracePeriod;
            if (grace == 0) {
                grace = self.defaultGracePeriod;
            }

            self.deals.set(dealId, Deal{
                customer: msg.sender,
                executor: executor,
                escrowAmount: msg.amount,
                balance: msg.amount,
                depositPercent: depositPercent,
                deadline: deadline,
                gracePeriod: grace,
                currency: CURRENCY_JETTON,
                status: STATUS_OPEN,
                feePaid: false,
                resultDelivered: false,
                disputed: false,
                remainderRequested: false,
            });
            return;
        }

        if (op == JETTON_OP_PAY_FEE) {
            let dealId: Int = fwd.loadUint(64);
            let deal: Deal = self.mustDeal(dealId);
            require(deal.currency == CURRENCY_JETTON, "not jetton deal");
            require(deal.status == STATUS_OPEN, "bad status");
            require(!deal.feePaid, "fee paid");
            require(msg.sender == deal.executor, "not executor");

            let fee: Int = (deal.escrowAmount * deal.depositPercent) / 100;
            require(msg.amount >= fee, "insufficient fee");
            self.sendJetton(self.treasury, fee);
            let excess: Int = msg.amount - fee;
            if (excess > 0) {
                self.sendJetton(deal.executor, excess);
            }

            deal.feePaid = true;
            deal.status = STATUS_ACTIVE;
            self.deals.set(dealId, deal);
            return;
        }
    }

    bounced(msg: bounced<JettonTransfer>) {}

    // ---- getters (API / indexer) ----

    get fun deal(dealId: Int): Deal? {
        return self.deals.get(dealId);
    }

    get fun vaultJettonWallet(): Address? {
        return self.jettonWallet;
    }

    get fun oracleAddress(): Address {
        return self.oracle;
    }

    get fun treasuryAddress(): Address {
        return self.treasury;
    }
}
