-- Donations entered from the printed receipt book: which book and page the paper receipt is on.
ALTER TABLE "Donation" ADD COLUMN "bookNo" TEXT;
ALTER TABLE "Donation" ADD COLUMN "bookPage" INTEGER;
CREATE INDEX "Donation_bookNo_bookPage_idx" ON "Donation"("bookNo", "bookPage");

-- Banks page: the account an expense was paid from, and money moved between accounts.
ALTER TABLE "Expense" ADD COLUMN "bankId" TEXT;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "Bank"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "BankTransfer" (
    "id" TEXT NOT NULL,
    "fromBankId" TEXT,
    "toBankId" TEXT,
    "fundId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "transferDate" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "BankTransfer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BankTransfer_amount_positive" CHECK ("amountPaise" > 0),
    CONSTRAINT "BankTransfer_two_places" CHECK ("fromBankId" IS DISTINCT FROM "toBankId")
);
CREATE INDEX "BankTransfer_fundId_idx" ON "BankTransfer"("fundId");
CREATE INDEX "BankTransfer_transferDate_idx" ON "BankTransfer"("transferDate");
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_fromBankId_fkey" FOREIGN KEY ("fromBankId") REFERENCES "Bank"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_toBankId_fkey" FOREIGN KEY ("toBankId") REFERENCES "Bank"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BankTransfer" ADD CONSTRAINT "BankTransfer_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "Fund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Photo of the applicant's signature.
ALTER TYPE "AttachmentType" ADD VALUE IF NOT EXISTS 'SIGNATURE' BEFORE 'OTHER';

-- Numbers now start at 01 instead of 00001, so text order would put 100 before 99. This collation
-- compares the digits as numbers.
CREATE COLLATION IF NOT EXISTS "numeric_text" (provider = icu, locale = 'en-u-kn-true');
ALTER TABLE "Application" ALTER COLUMN "caseNo" TYPE TEXT COLLATE "numeric_text";
ALTER TABLE "Payment" ALTER COLUMN "voucherNo" TYPE TEXT COLLATE "numeric_text";
ALTER TABLE "Donation" ALTER COLUMN "receiptNo" TYPE TEXT COLLATE "numeric_text";
ALTER TABLE "Expense" ALTER COLUMN "voucherNo" TYPE TEXT COLLATE "numeric_text";
ALTER TABLE "Person" ALTER COLUMN "personCode" TYPE TEXT COLLATE "numeric_text";
ALTER TABLE "Donor" ALTER COLUMN "donorCode" TYPE TEXT COLLATE "numeric_text";

-- Application numbers no longer restart each fiscal year: one counter, continuing after the highest.
INSERT INTO "Counter" ("id", "value") SELECT 'case', MAX("serial") FROM "Application" HAVING MAX("serial") > 0;
