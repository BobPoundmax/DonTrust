-- AlterTable
ALTER TABLE "deals" ADD COLUMN "archive_forum_chat_id" TEXT,
ADD COLUMN "archive_thread_id" INTEGER,
ADD COLUMN "archive_topic_created_at" TIMESTAMP(3),
ADD COLUMN "closed_at" TIMESTAMP(3);
