-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('PHONE_VERIFICATION', 'PERSONAL_EMAIL_VERIFICATION');

-- CreateEnum
CREATE TYPE "OtpChallengeStatus" AS ENUM ('PENDING', 'CONSUMED', 'EXPIRED', 'MAX_ATTEMPTS_EXCEEDED', 'SUPERSEDED', 'DELIVERY_FAILED', 'REVOKED');

-- CreateEnum
CREATE TYPE "OtpDeliveryChannel" AS ENUM ('SMS', 'EMAIL');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'OTP_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_DELIVERY_SUCCEEDED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_DELIVERY_FAILED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_RESEND_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_INVALID_ATTEMPT';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_EXPIRED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_ATTEMPT_LIMIT_EXCEEDED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_REPLAY_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'OTP_RATE_LIMITED';
ALTER TYPE "AuditAction" ADD VALUE 'CONTACT_VERIFIED';

-- CreateTable
CREATE TABLE "ContactVerificationChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "purpose" "OtpPurpose" NOT NULL,
    "channel" "OtpDeliveryChannel" NOT NULL,
    "target" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "status" "OtpChallengeStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "resendCount" INTEGER NOT NULL DEFAULT 0,
    "lastSentAt" TIMESTAMP(3),
    "deliveryProvider" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "revokedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactVerificationChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OtpRateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OtpRateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "ContactVerificationChallenge_userId_purpose_status_createdA_idx" ON "ContactVerificationChallenge"("userId", "purpose", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ContactVerificationChallenge_userId_purpose_target_status_c_idx" ON "ContactVerificationChallenge"("userId", "purpose", "target", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ContactVerificationChallenge_studentId_purpose_status_creat_idx" ON "ContactVerificationChallenge"("studentId", "purpose", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ContactVerificationChallenge_expiresAt_status_idx" ON "ContactVerificationChallenge"("expiresAt", "status");

-- CreateIndex
CREATE INDEX "OtpRateLimitBucket_expiresAt_idx" ON "OtpRateLimitBucket"("expiresAt");

-- Enforce at most one active PENDING OTP challenge per (userId, purpose) at DB level
CREATE UNIQUE INDEX "ContactVerificationChallenge_one_pending_per_user_purpose_idx" ON "ContactVerificationChallenge"("userId", "purpose") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "ContactVerificationChallenge" ADD CONSTRAINT "ContactVerificationChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactVerificationChallenge" ADD CONSTRAINT "ContactVerificationChallenge_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
