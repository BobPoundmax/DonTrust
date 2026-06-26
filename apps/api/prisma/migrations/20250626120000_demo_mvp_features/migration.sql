-- AlterTable
ALTER TABLE "deals" ADD COLUMN "last_summary_at" TIMESTAMP(3),
ADD COLUMN "messages_since_summary" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "deadline_reminder_sent_at" TIMESTAMP(3),
ADD COLUMN "grace_reminder_3_sent_at" TIMESTAMP(3),
ADD COLUMN "grace_reminder_1_sent_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "messages" ALTER COLUMN "body" DROP NOT NULL;
ALTER TABLE "messages" ADD COLUMN "attachment_type" TEXT,
ADD COLUMN "attachment_name" TEXT,
ADD COLUMN "attachment_mime_type" TEXT,
ADD COLUMN "telegram_file_id" TEXT,
ADD COLUMN "edited_at" TIMESTAMP(3),
ADD COLUMN "deleted_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "dispute_evidence" (
    "id" TEXT NOT NULL,
    "dispute_id" TEXT NOT NULL,
    "uploaded_by_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "url" TEXT,
    "name" TEXT,
    "telegram_file_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispute_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dispute_evidence_dispute_id_idx" ON "dispute_evidence"("dispute_id");

-- AddForeignKey
ALTER TABLE "dispute_evidence" ADD CONSTRAINT "dispute_evidence_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
