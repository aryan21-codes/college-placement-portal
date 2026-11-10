-- CreateEnum
CREATE TYPE "IdentityVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED', 'EXPIRED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'IDENTITY_VERIFICATION_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'IDENTITY_VERIFICATION_COMPLETED';
ALTER TYPE "AuditAction" ADD VALUE 'IDENTITY_VERIFICATION_FAILED';
ALTER TYPE "AuditAction" ADD VALUE 'IDENTITY_VERIFICATION_CANCELLED';
ALTER TYPE "AuditAction" ADD VALUE 'IDENTITY_VERIFICATION_EXPIRED';

-- AlterEnum
ALTER TYPE "VerificationSource" ADD VALUE 'MOCK_PROVIDER';

-- CreateTable
CREATE TABLE "IdentityVerificationSession" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "initiatedByUserId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" "IdentityVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "providerTransactionId" TEXT,
    "failureCode" TEXT,
    "failureReason" TEXT,
    "metadata" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdentityVerificationSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdentityVerificationSession_studentId_status_createdAt_idx" ON "IdentityVerificationSession"("studentId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "IdentityVerificationSession_expiresAt_status_idx" ON "IdentityVerificationSession"("expiresAt", "status");

-- CreateIndex
CREATE UNIQUE INDEX "IdentityVerificationSession_provider_providerTransactionId_key" ON "IdentityVerificationSession"("provider", "providerTransactionId");

-- Enforce at most one PENDING identity verification session per student at DB level
CREATE UNIQUE INDEX "IdentityVerificationSession_one_pending_per_student_idx" ON "IdentityVerificationSession"("studentId") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "IdentityVerificationSession" ADD CONSTRAINT "IdentityVerificationSession_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdentityVerificationSession" ADD CONSTRAINT "IdentityVerificationSession_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
