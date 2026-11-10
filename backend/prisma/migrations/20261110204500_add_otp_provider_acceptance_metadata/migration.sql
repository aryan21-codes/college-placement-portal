-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'OTP_PROVIDER_ACCEPTED';

-- AlterTable
ALTER TABLE "ContactVerificationChallenge"
ADD COLUMN "providerAcceptedAt" TIMESTAMP(3),
ADD COLUMN "providerAcceptanceStatus" TEXT,
ADD COLUMN "providerMessageId" TEXT;
