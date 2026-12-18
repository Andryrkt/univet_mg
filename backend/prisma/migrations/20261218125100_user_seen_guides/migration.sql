-- AlterTable
ALTER TABLE "User" ADD COLUMN     "seenGuides" TEXT[] DEFAULT ARRAY[]::TEXT[];

