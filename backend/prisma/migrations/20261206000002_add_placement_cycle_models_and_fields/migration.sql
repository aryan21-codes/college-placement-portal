-- Add placement cycle, drive attachment, student enrollment, offer models and placement fields

-- 1. Create PlacementCycle
CREATE TABLE IF NOT EXISTS "PlacementCycle" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlacementCycle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PlacementCycle_slug_key" ON "PlacementCycle"("slug");

-- 2. Extend Company
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "logoUrl" TEXT;

-- 3. Extend PlacementDrive
ALTER TABLE "PlacementDrive"
  ADD COLUMN IF NOT EXISTS "cycleId" TEXT,
  ADD COLUMN IF NOT EXISTS "ctcRange" TEXT,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'Accepting Applications',
  ADD COLUMN IF NOT EXISTS "jobType" TEXT NOT NULL DEFAULT 'Full Time',
  ADD COLUMN IF NOT EXISTS "jobSource" TEXT NOT NULL DEFAULT 'Campus Placement',
  ADD COLUMN IF NOT EXISTS "location" TEXT,
  ADD COLUMN IF NOT EXISTS "dateOfVisit" TEXT,
  ADD COLUMN IF NOT EXISTS "collaborators" JSONB,
  ADD COLUMN IF NOT EXISTS "stages" JSONB,
  ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "packageLPA" SET DEFAULT 0,
  ALTER COLUMN "minCGPA" SET DEFAULT 0,
  ALTER COLUMN "deadline" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PlacementDrive_cycleId_fkey') THEN
    ALTER TABLE "PlacementDrive"
      ADD CONSTRAINT "PlacementDrive_cycleId_fkey"
      FOREIGN KEY ("cycleId") REFERENCES "PlacementCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Create DriveAttachment
CREATE TABLE IF NOT EXISTS "DriveAttachment" (
    "id" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL DEFAULT 'application/pdf',
    "fileSize" INTEGER NOT NULL,
    "fileData" BYTEA NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DriveAttachment_driveId_idx" ON "DriveAttachment"("driveId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DriveAttachment_driveId_fkey') THEN
    ALTER TABLE "DriveAttachment"
      ADD CONSTRAINT "DriveAttachment_driveId_fkey"
      FOREIGN KEY ("driveId") REFERENCES "PlacementDrive"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Create StudentPlacementCycle
CREATE TABLE IF NOT EXISTS "StudentPlacementCycle" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentPlacementCycle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentPlacementCycle_studentId_cycleId_key" ON "StudentPlacementCycle"("studentId", "cycleId");
CREATE INDEX IF NOT EXISTS "StudentPlacementCycle_cycleId_idx" ON "StudentPlacementCycle"("cycleId");
CREATE INDEX IF NOT EXISTS "StudentPlacementCycle_studentId_idx" ON "StudentPlacementCycle"("studentId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudentPlacementCycle_studentId_fkey') THEN
    ALTER TABLE "StudentPlacementCycle"
      ADD CONSTRAINT "StudentPlacementCycle_studentId_fkey"
      FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StudentPlacementCycle_cycleId_fkey') THEN
    ALTER TABLE "StudentPlacementCycle"
      ADD CONSTRAINT "StudentPlacementCycle_cycleId_fkey"
      FOREIGN KEY ("cycleId") REFERENCES "PlacementCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 6. Create Offer
CREATE TABLE IF NOT EXISTS "Offer" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "offeredCTC" TEXT,
    "ctcValue" DOUBLE PRECISION,
    "location" TEXT,
    "offerDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Offer_studentId_driveId_key" ON "Offer"("studentId", "driveId");
CREATE INDEX IF NOT EXISTS "Offer_studentId_idx" ON "Offer"("studentId");
CREATE INDEX IF NOT EXISTS "Offer_driveId_idx" ON "Offer"("driveId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Offer_studentId_fkey') THEN
    ALTER TABLE "Offer"
      ADD CONSTRAINT "Offer_studentId_fkey"
      FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Offer_driveId_fkey') THEN
    ALTER TABLE "Offer"
      ADD CONSTRAINT "Offer_driveId_fkey"
      FOREIGN KEY ("driveId") REFERENCES "PlacementDrive"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 7. Extend Application & Student
ALTER TABLE "Application"
  ADD COLUMN IF NOT EXISTS "stage" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "resumeFileName" TEXT;

ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "course" TEXT,
  ADD COLUMN IF NOT EXISTS "program" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT,
  ADD COLUMN IF NOT EXISTS "currentAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "permanentAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "tenthPercentage" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "tenthBoard" TEXT,
  ADD COLUMN IF NOT EXISTS "tenthPassingYear" INTEGER,
  ADD COLUMN IF NOT EXISTS "twelfthPercentage" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "twelfthBoard" TEXT,
  ADD COLUMN IF NOT EXISTS "twelfthPassingYear" INTEGER,
  ADD COLUMN IF NOT EXISTS "isLateralEntry" BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS "hasBacklogs" BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS "collegeName" TEXT,
  ADD COLUMN IF NOT EXISTS "resumeFileName" TEXT,
  ADD COLUMN IF NOT EXISTS "resumeUrl" TEXT;
