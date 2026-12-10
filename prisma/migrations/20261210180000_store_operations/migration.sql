-- Store-level product customization, coupons, newsletter subscribers and pages.
-- Additive only: no existing column or row is changed or removed.

ALTER TABLE "StoreProduct" ADD COLUMN "descriptionOverride" TEXT;
ALTER TABLE "StoreProduct" ADD COLUMN "imageUrlOverride" TEXT;

ALTER TABLE "Order" ADD COLUMN "couponCode" TEXT;

CREATE TYPE "CouponType" AS ENUM ('PERCENT', 'FIXED');

CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" "CouponType" NOT NULL,
    "value" DECIMAL(18,2) NOT NULL,
    "minSubtotal" DECIMAL(18,2),
    "maxUses" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "startsAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StoreSubscriber" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StoreSubscriber_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StorePage" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StorePage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Coupon_storeId_code_key" ON "Coupon"("storeId", "code");
CREATE INDEX "Coupon_storeId_active_idx" ON "Coupon"("storeId", "active");
CREATE UNIQUE INDEX "StoreSubscriber_storeId_email_key" ON "StoreSubscriber"("storeId", "email");
CREATE INDEX "StoreSubscriber_storeId_createdAt_idx" ON "StoreSubscriber"("storeId", "createdAt");
CREATE UNIQUE INDEX "StorePage_storeId_slug_key" ON "StorePage"("storeId", "slug");
CREATE INDEX "StorePage_storeId_published_idx" ON "StorePage"("storeId", "published");

ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreSubscriber" ADD CONSTRAINT "StoreSubscriber_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StorePage" ADD CONSTRAINT "StorePage_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Order index for customer aggregation by email
CREATE INDEX "Order_storeId_customerEmail_idx" ON "Order"("storeId", "customerEmail");
