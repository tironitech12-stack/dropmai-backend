-- AlterTable
ALTER TABLE "PayoutAccount" ADD COLUMN     "asaasAccountId" TEXT,
ADD COLUMN     "subaccountStatus" TEXT NOT NULL DEFAULT 'NONE';

-- CreateIndex
CREATE UNIQUE INDEX "PayoutAccount_asaasAccountId_key" ON "PayoutAccount"("asaasAccountId");
