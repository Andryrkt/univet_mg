-- AlterTable
ALTER TABLE "UserSession" ADD COLUMN     "endedById" TEXT;

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

