ALTER TABLE "BillingSubscription" ADD COLUMN "currentPeriodEnd" TIMESTAMP(3);
ALTER TABLE "BillingSubscription" ADD COLUMN "lastPaymentId" TEXT;
ALTER TABLE "BillingSubscription" ADD COLUMN "asaasCustomerId" TEXT;
ALTER TABLE "BillingSubscription" ADD COLUMN "termEndsAt" TIMESTAMP(3);
