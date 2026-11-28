-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'IN_REVIEW';

-- AlterEnum
BEGIN;
CREATE TYPE "OtpPurpose_new" AS ENUM ('PHONE_VERIFICATION');
ALTER TABLE "ContactVerificationChallenge" ALTER COLUMN "purpose" TYPE "OtpPurpose_new" USING ("purpose"::text::"OtpPurpose_new");
ALTER TYPE "OtpPurpose" RENAME TO "OtpPurpose_old";
ALTER TYPE "OtpPurpose_new" RENAME TO "OtpPurpose";
DROP TYPE "public"."OtpPurpose_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "ProfileField_new" AS ENUM ('FULL_NAME', 'DATE_OF_BIRTH', 'GENDER', 'COLLEGE', 'PHONE_NUMBER', 'PRIMARY_EMAIL', 'PROFILE_PHOTO');
ALTER TABLE "ProfileFieldStatus" ALTER COLUMN "fieldName" TYPE "ProfileField_new" USING ("fieldName"::text::"ProfileField_new");
ALTER TABLE "ProfileChangeRequest" ALTER COLUMN "fieldName" TYPE "ProfileField_new" USING ("fieldName"::text::"ProfileField_new");
ALTER TYPE "ProfileField" RENAME TO "ProfileField_old";
ALTER TYPE "ProfileField_new" RENAME TO "ProfileField";
DROP TYPE "public"."ProfileField_old";
COMMIT;

-- DropIndex
DROP INDEX "Student_personalEmail_key";

-- AlterTable
ALTER TABLE "Application" ADD COLUMN "currentStage" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Education" ALTER COLUMN "institutionName" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Student" DROP COLUMN "personalEmail",
ALTER COLUMN "batch" DROP NOT NULL,
ALTER COLUMN "cgpa" DROP NOT NULL;

-- Update College code to CITB_0
UPDATE "College" SET "code" = 'CITB_0' WHERE "id" = '9edb7bf8-ed56-4b18-9bd0-9736013a9a26';
