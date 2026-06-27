import "@stdlib/deploy";
import "./deal_escrow.tact";

contract EscrowFactory {
    treasury: Address;
    oracle: Address;
    jettonMaster: Address;
    defaultGracePeriod: Int as uint32;

    init(
        treasury: Address,
        oracle: Address,
        jettonMaster: Address,
        defaultGracePeriod: Int,
    ) {
        self.treasury = treasury;
        self.oracle = oracle;
        self.jettonMaster = jettonMaster;
        self.defaultGracePeriod = defaultGracePeriod;
    }

    receive() {
        cashback(sender());
    }

    receive(msg: CreateDeal) {
        require(msg.depositPercent >= 1 && msg.depositPercent <= 100, "bad deposit %");
        require(msg.escrowAmount > 0, "zero escrow");
        require(msg.gracePeriod > 0, "zero grace");
        require(
            msg.currency == CURRENCY_TON || msg.currency == CURRENCY_JETTON,
            "bad currency",
        );

        let grace: Int = msg.gracePeriod;
        if (grace == 0) {
            grace = self.defaultGracePeriod;
        }

        let childInit: StateInit = initOf DealEscrow(
            msg.dealId,
            msg.customer,
            msg.executor,
            self.oracle,
            self.treasury,
            self.jettonMaster,
            msg.escrowAmount,
            msg.depositPercent,
            msg.deadline,
            grace,
            msg.currency,
        );
        send(SendParameters{
            to: contractAddress(childInit),
            value: ton("0.05"),
            mode: SendIgnoreErrors,
            code: childInit.code,
            data: childInit.data,
            body: null,
        });
    }
}
