-- CreateEnum
CREATE TYPE "ExpenseApproval" AS ENUM ('NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "ClinicSettings" ADD COLUMN     "expenseApprovalThreshold" INTEGER;

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "approvalStatus" "ExpenseApproval" NOT NULL DEFAULT 'NOT_REQUIRED',
ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "decidedById" TEXT,
ADD COLUMN     "decisionNote" TEXT;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

