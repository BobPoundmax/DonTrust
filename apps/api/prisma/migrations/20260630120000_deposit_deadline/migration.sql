-- AlterTable
ALTER TABLE "deals" ADD COLUMN "deposit_deadline_at" TIMESTAMP(3);

-- Backfill: existing pre-active deals get 24h from creation
UPDATE "deals"
SET "deposit_deadline_at" = "created_at" + INTERVAL '24 hours'
WHERE "status" IN ('draft', 'awaiting_customer_deposit', 'awaiting_executor', 'awaiting_executor_deposit')
  AND "deposit_deadline_at" IS NULL;
