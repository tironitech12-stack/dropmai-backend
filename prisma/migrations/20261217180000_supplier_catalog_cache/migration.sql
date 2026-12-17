-- CreateTable
CREATE TABLE "SupplierCatalogCache" (
    "supplierCode" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierCatalogCache_pkey" PRIMARY KEY ("supplierCode")
);

-- Only the API (table owner) reads it; it holds supplier costs.
ALTER TABLE "SupplierCatalogCache" ENABLE ROW LEVEL SECURITY;
