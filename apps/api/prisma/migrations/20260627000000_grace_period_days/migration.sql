-- AlterTable
ALTER TABLE "platform_config" ADD COLUMN "grace_period_days" INTEGER NOT NULL DEFAULT 7;

-- AlterTable
ALTER TABLE "deals" ADD COLUMN "grace_period_days" INTEGER NOT NULL DEFAULT 7;
