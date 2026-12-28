-- DropIndex
DROP INDEX "Order_yooKassaPaymentId_key";

-- AlterTable
ALTER TABLE "Order" DROP COLUMN "yooKassaPaymentId";

