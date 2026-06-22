-- CreateTable
CREATE TABLE "platform_config" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "deposit_percent" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_config_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "disputes" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ai_pending';
ALTER TABLE "disputes" ADD COLUMN "appeal_reason" TEXT;
ALTER TABLE "disputes" ADD COLUMN "admin_refund_percent" INTEGER;
ALTER TABLE "disputes" ADD COLUMN "admin_resolved_at" TIMESTAMP(3);
ALTER TABLE "disputes" ADD COLUMN "admin_resolved_by_id" TEXT;

-- CreateIndex
CREATE INDEX "disputes_status_idx" ON "disputes"("status");

-- Seed platform config
INSERT INTO "platform_config" ("id", "deposit_percent", "updated_at")
VALUES ('default', 1, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
