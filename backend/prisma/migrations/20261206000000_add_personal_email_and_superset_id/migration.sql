-- Re-add PERSONAL_EMAIL to ProfileField enum and add Student.personalEmail + Student.supersetId
ALTER TYPE "ProfileField" ADD VALUE IF NOT EXISTS 'PERSONAL_EMAIL';

ALTER TABLE "Student"
ADD COLUMN IF NOT EXISTS "personalEmail" TEXT,
ADD COLUMN IF NOT EXISTS "supersetId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Student_personalEmail_key"
ON "Student"("personalEmail");
