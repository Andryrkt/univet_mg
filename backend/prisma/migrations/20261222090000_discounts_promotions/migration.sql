-- CreateEnum
CREATE TYPE "SaleDiscountSource" AS ENUM ('PROMOTION', 'LOYALTY', 'MANUAL');

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "loyaltyPercent" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "ClinicSettings" ADD COLUMN     "sellerMaxDiscountPercent" INTEGER NOT NULL DEFAULT 10;

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "discountLabel" TEXT,
ADD COLUMN     "discountSource" "SaleDiscountSource",
ADD COLUMN     "listUnitPrice" DECIMAL(10,2);

-- Lignes existantes : vendues sans remise de ligne, prix catalogue = prix facturé.
UPDATE "SaleItem" SET "listUnitPrice" = "unitPrice";
ALTER TABLE "SaleItem" ALTER COLUMN "listUnitPrice" SET NOT NULL;

-- CreateTable
CREATE TABLE "Promotion" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "locationId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromotionItem" (
    "id" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sellUnitId" TEXT,
    "percent" DECIMAL(5,2),
    "price" DECIMAL(10,2),

    CONSTRAINT "PromotionItem_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionItem" ADD CONSTRAINT "PromotionItem_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionItem" ADD CONSTRAINT "PromotionItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionItem" ADD CONSTRAINT "PromotionItem_sellUnitId_fkey" FOREIGN KEY ("sellUnitId") REFERENCES "ProductSellUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

