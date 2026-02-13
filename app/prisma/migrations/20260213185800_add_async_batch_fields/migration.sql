-- AlterTable
ALTER TABLE "Batch" ADD COLUMN "webhookSecret" TEXT;
ALTER TABLE "Batch" ADD COLUMN "webhookUrl" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN "fileData" TEXT;
