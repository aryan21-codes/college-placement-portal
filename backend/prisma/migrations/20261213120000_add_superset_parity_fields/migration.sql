-- Additive migration for Superset-parity fields on Student and PlacementDrive.

ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "trainingAttendance" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "classroomAttendance" DOUBLE PRECISION;

ALTER TABLE "PlacementDrive"
  ADD COLUMN IF NOT EXISTS "jobProfileGroup" TEXT,
  ADD COLUMN IF NOT EXISTS "flexibleShortlistingMode" BOOLEAN NOT NULL DEFAULT false;
