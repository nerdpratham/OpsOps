-- CreateEnum
CREATE TYPE "ProjectType" AS ENUM ('BILLABLE', 'POC');

-- CreateEnum
CREATE TYPE "BillingStatus" AS ENUM ('NOT_DUE', 'READY_TO_BILL', 'INVOICED', 'PAID');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "billing_status" "BillingStatus",
ADD COLUMN     "invoice_number" TEXT,
ADD COLUMN     "invoiced_at" TIMESTAMP(3),
ADD COLUMN     "paid_at" TIMESTAMP(3),
ADD COLUMN     "type" "ProjectType" NOT NULL DEFAULT 'BILLABLE';

-- CreateIndex
CREATE INDEX "projects_type_billing_status_idx" ON "projects"("type", "billing_status");

-- Backfill: existing projects default to BILLABLE; give them a billing status.
UPDATE "projects"
SET "billing_status" = CASE WHEN "status" = 'COMPLETED' THEN 'READY_TO_BILL'::"BillingStatus" ELSE 'NOT_DUE'::"BillingStatus" END
WHERE "type" = 'BILLABLE' AND "billing_status" IS NULL;
