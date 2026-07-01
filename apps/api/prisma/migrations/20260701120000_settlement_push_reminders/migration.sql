-- Settlement push reminder tracking (EscrowVault v3.1 phase 5)
ALTER TABLE "deals" ADD COLUMN "settlement_reminder_1d_sent_at" TIMESTAMP(3);
ALTER TABLE "deals" ADD COLUMN "settlement_reminder_24h_sent_at" TIMESTAMP(3);
ALTER TABLE "deals" ADD COLUMN "grace_started_notify_sent_at" TIMESTAMP(3);
ALTER TABLE "deals" ADD COLUMN "claim_available_reminder_sent_at" TIMESTAMP(3);
ALTER TABLE "deals" ADD COLUMN "remainder_requested_notify_sent_at" TIMESTAMP(3);
