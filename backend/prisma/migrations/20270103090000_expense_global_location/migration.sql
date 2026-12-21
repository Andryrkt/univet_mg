-- AlterTable
ALTER TABLE "Expense" ALTER COLUMN "locationId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "RecurringExpense" ALTER COLUMN "locationId" DROP NOT NULL;

