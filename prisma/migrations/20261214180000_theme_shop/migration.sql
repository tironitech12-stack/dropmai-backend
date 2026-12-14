-- Theme shop: additive only.
ALTER TABLE "Store" ADD COLUMN "themeDraft" JSONB;

CREATE TABLE "ThemePurchase" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "themeId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "checkoutId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThemePurchase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ThemePurchase_checkoutId_key" ON "ThemePurchase"("checkoutId");
CREATE INDEX "ThemePurchase_storeId_themeId_status_idx" ON "ThemePurchase"("storeId", "themeId", "status");

ALTER TABLE "ThemePurchase" ADD CONSTRAINT "ThemePurchase_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- No policies on purpose: only the backend (table owner) reads or writes licences.
ALTER TABLE "ThemePurchase" ENABLE ROW LEVEL SECURITY;
