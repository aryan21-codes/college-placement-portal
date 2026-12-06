
-- CreateEnum
CREATE TYPE "ProfileField" AS ENUM (
    'FULL_NAME',
    'DATE_OF_BIRTH',
    'GENDER',
    'COLLEGE',
    'PHONE_NUMBER',
    'PRIMARY_EMAIL',
    'PERSONAL_EMAIL',
    'PROFILE_PHOTO'
);

-- CreateEnum
CREATE TYPE "VerificationSource" AS ENUM (
    'NONE',
    'COLLEGE_POLICY',
    'FPC_VERIFIED',
    'EMAIL_OTP',
    'PHONE_OTP',
    'DOCUMENT_VERIFIED',
    'EXTERNAL_SYNC'
);

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM (
    'FPC_RESTRICTED_EDIT',
    'CHANGE_REQUEST_APPROVED',
    'CHANGE_REQUEST_REJECTED',
    'FIELD_POLICY_UPDATED',
    'EDUCATION_VERIFIED',
    'EDUCATION_REJECTED',
    'DOCUMENT_VERIFIED',
    'DOCUMENT_REJECTED'
);

-- Validate existing field names before enum conversion.
-- Abort instead of silently losing or changing unexpected values.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "ProfileChangeRequest"
        WHERE "fieldName" IS NULL
           OR "fieldName" NOT IN (
                'FULL_NAME',
                'DATE_OF_BIRTH',
                'GENDER',
                'COLLEGE',
                'PHONE_NUMBER',
                'PRIMARY_EMAIL',
                'PERSONAL_EMAIL',
                'PROFILE_PHOTO'
           )
    ) THEN
        RAISE EXCEPTION
            'Migration aborted: ProfileChangeRequest contains unsupported fieldName values.';
    END IF;
END $$;

-- Alter Education
ALTER TABLE "Education"
ADD COLUMN "verificationRemarks" TEXT,
ADD COLUMN "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "verifiedAt" TIMESTAMP(3),
ADD COLUMN "verifiedById" TEXT;

-- Alter EducationDocument
ALTER TABLE "EducationDocument"
ADD COLUMN "verificationRemarks" TEXT,
ADD COLUMN "verifiedAt" TIMESTAMP(3),
ADD COLUMN "verifiedById" TEXT;

-- Alter ProfileChangeRequest
-- Preserve the existing fieldName values during conversion.
ALTER TABLE "ProfileChangeRequest"
ADD COLUMN "supportingDocumentKey" TEXT,
ADD COLUMN "supportingDocumentMimeType" TEXT,
ADD COLUMN "supportingDocumentName" TEXT,
ADD COLUMN "supportingDocumentSizeBytes" INTEGER,
ADD COLUMN "supportingDocumentUrl" TEXT;

ALTER TABLE "ProfileChangeRequest"
ALTER COLUMN "fieldName" TYPE "ProfileField"
USING ("fieldName"::"ProfileField");

-- Alter Student
ALTER TABLE "Student"
ALTER COLUMN "dateOfBirth" SET DATA TYPE DATE;

-- CreateTable ProfileFieldStatus
CREATE TABLE "ProfileFieldStatus" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "fieldName" "ProfileField" NOT NULL,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "verificationSource" "VerificationSource" NOT NULL DEFAULT 'NONE',
    "allowChangeRequest" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfileFieldStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable AuditLog
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" "Role" NOT NULL,
    "targetStudentId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "fieldName" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- Create indexes
CREATE INDEX "ProfileFieldStatus_studentId_idx"
ON "ProfileFieldStatus"("studentId");

CREATE UNIQUE INDEX "ProfileFieldStatus_studentId_fieldName_key"
ON "ProfileFieldStatus"("studentId", "fieldName");

CREATE INDEX "AuditLog_targetStudentId_createdAt_idx"
ON "AuditLog"("targetStudentId", "createdAt");

CREATE INDEX "AuditLog_actorId_createdAt_idx"
ON "AuditLog"("actorId", "createdAt");

CREATE INDEX "AuditLog_entityType_entityId_idx"
ON "AuditLog"("entityType", "entityId");

CREATE INDEX "Education_studentId_verificationStatus_idx"
ON "Education"("studentId", "verificationStatus");

CREATE INDEX "EducationDocument_verificationStatus_idx"
ON "EducationDocument"("verificationStatus");

CREATE INDEX "ProfileChangeRequest_studentId_fieldName_status_idx"
ON "ProfileChangeRequest"("studentId", "fieldName", "status");

CREATE UNIQUE INDEX "Student_personalEmail_key"
ON "Student"("personalEmail");

-- Add foreign keys
ALTER TABLE "ProfileFieldStatus"
ADD CONSTRAINT "ProfileFieldStatus_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "Student"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProfileFieldStatus"
ADD CONSTRAINT "ProfileFieldStatus_verifiedById_fkey"
FOREIGN KEY ("verifiedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Education"
ADD CONSTRAINT "Education_verifiedById_fkey"
FOREIGN KEY ("verifiedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "EducationDocument"
ADD CONSTRAINT "EducationDocument_verifiedById_fkey"
FOREIGN KEY ("verifiedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
ADD CONSTRAINT "AuditLog_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
ADD CONSTRAINT "AuditLog_targetStudentId_fkey"
FOREIGN KEY ("targetStudentId") REFERENCES "Student"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
