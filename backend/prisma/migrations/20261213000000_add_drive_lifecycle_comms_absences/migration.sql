-- Additive migration for drive status lifecycle, category/withdrawal settings,
-- activity logs, communication logs, and absence tracking.

ALTER TABLE "PlacementDrive"
  ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT,
  ADD COLUMN IF NOT EXISTS "maxOffers" INTEGER,
  ADD COLUMN IF NOT EXISTS "maxAttemptsBeforeOffer" INTEGER,
  ADD COLUMN IF NOT EXISTS "maxAttemptsAfterOffer" INTEGER,
  ADD COLUMN IF NOT EXISTS "allowWithdrawalInProcess" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "DriveActivityLog" (
  "id" TEXT NOT NULL,
  "driveId" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DriveActivityLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DriveActivityLog_driveId_createdAt_idx"
  ON "DriveActivityLog"("driveId", "createdAt");

ALTER TABLE "DriveActivityLog"
  ADD CONSTRAINT "DriveActivityLog_driveId_fkey"
  FOREIGN KEY ("driveId") REFERENCES "PlacementDrive"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "DriveCommunicationLog" (
  "id" TEXT NOT NULL,
  "driveId" TEXT NOT NULL,
  "sentById" TEXT,
  "type" TEXT NOT NULL DEFAULT 'REMINDER',
  "subject" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "recipientCount" INTEGER NOT NULL DEFAULT 0,
  "deliveryStatus" TEXT NOT NULL DEFAULT 'RECORDED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DriveCommunicationLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DriveCommunicationLog_driveId_createdAt_idx"
  ON "DriveCommunicationLog"("driveId", "createdAt");

ALTER TABLE "DriveCommunicationLog"
  ADD CONSTRAINT "DriveCommunicationLog_driveId_fkey"
  FOREIGN KEY ("driveId") REFERENCES "PlacementDrive"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "DriveAbsence" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "driveId" TEXT NOT NULL,
  "stage" TEXT NOT NULL DEFAULT 'General',
  "status" TEXT NOT NULL DEFAULT 'ABSENT',
  "reason" TEXT,
  "recordedById" TEXT,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DriveAbsence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DriveAbsence_studentId_driveId_stage_key"
  ON "DriveAbsence"("studentId", "driveId", "stage");

CREATE INDEX IF NOT EXISTS "DriveAbsence_driveId_idx"
  ON "DriveAbsence"("driveId");

CREATE INDEX IF NOT EXISTS "DriveAbsence_studentId_idx"
  ON "DriveAbsence"("studentId");

ALTER TABLE "DriveAbsence"
  ADD CONSTRAINT "DriveAbsence_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DriveAbsence"
  ADD CONSTRAINT "DriveAbsence_driveId_fkey"
  FOREIGN KEY ("driveId") REFERENCES "PlacementDrive"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
