-- AlterEnum
ALTER TYPE "StockMovementType" ADD VALUE 'SALE_RETURN';

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "baseQuantity" INTEGER,
ADD COLUMN     "returnedQuantity" INTEGER NOT NULL DEFAULT 0;

-- Backfill baseQuantity (quantité en unité de stock) des lignes existantes :
-- d'abord via le facteur de l'unité de vente dont le libellé correspond
-- (1 pour l'unité de stock), puis la valeur exacte tirée des mouvements de
-- stock de la vente quand le produit n'y figure que sur une ligne.
UPDATE "SaleItem" si
SET "baseQuantity" = si."quantity" * COALESCE((
  SELECT psu."conversionFactor"
  FROM "ProductSellUnit" psu JOIN "Unit" u ON u."id" = psu."unitId"
  WHERE psu."productId" = si."productId" AND COALESCE(u."symbol", u."name") = si."unitLabel"
  LIMIT 1
), 1);

UPDATE "SaleItem" si
SET "baseQuantity" = m."qty"
FROM (
  SELECT "referenceId" AS "saleId", "productId", SUM(-"quantity") AS "qty"
  FROM "StockMovement"
  WHERE "type" = 'SALE' AND "referenceType" = 'Sale'
  GROUP BY "referenceId", "productId"
) m
WHERE m."saleId" = si."saleId" AND m."productId" = si."productId"
  AND (SELECT COUNT(*) FROM "SaleItem" o WHERE o."saleId" = si."saleId" AND o."productId" = si."productId") = 1;

ALTER TABLE "SaleItem" ALTER COLUMN "baseQuantity" SET NOT NULL;

-- CreateTable
CREATE TABLE "SaleReturn" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "refundAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "refundMethod" "PaymentMethod",
    "reason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleReturnItem" (
    "id" TEXT NOT NULL,
    "saleReturnId" TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "SaleReturnItem_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "SaleReturn" ADD CONSTRAINT "SaleReturn_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleReturn" ADD CONSTRAINT "SaleReturn_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleReturnItem" ADD CONSTRAINT "SaleReturnItem_saleReturnId_fkey" FOREIGN KEY ("saleReturnId") REFERENCES "SaleReturn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleReturnItem" ADD CONSTRAINT "SaleReturnItem_saleItemId_fkey" FOREIGN KEY ("saleItemId") REFERENCES "SaleItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

