-- Restore Student.personalEmail and PERSONAL_EMAIL ProfileFieldStatus rows from pre-deploy backup tables.
-- Both backup tables must exist together; if only one exists, abort.
-- Verifies exact row counts, IDs, and every ProfileFieldStatus metadata column before dropping backup tables.
DO $$
DECLARE
  v_has_student_backup boolean := to_regclass('public."_backup_student_personal_email"') IS NOT NULL;
  v_has_pfs_backup boolean := to_regclass('public."_backup_pfs_personal_email"') IS NOT NULL;
  v_expected_students int;
  v_mismatch_students int;
  v_expected_pfs int;
  v_mismatch_pfs int;
BEGIN
  IF v_has_student_backup <> v_has_pfs_backup THEN
    RAISE EXCEPTION 'Inconsistent backup state: _backup_student_personal_email exists=%, _backup_pfs_personal_email exists=%. Aborting.',
      v_has_student_backup, v_has_pfs_backup;
  END IF;

  IF NOT v_has_student_backup AND NOT v_has_pfs_backup THEN
    RETURN;
  END IF;

  -- 1. Restore Student.personalEmail
  SELECT COUNT(*) INTO v_expected_students FROM "_backup_student_personal_email";

  IF EXISTS (
    SELECT 1
    FROM "_backup_student_personal_email" b
    JOIN "Student" s ON s."id" = b."id"
    WHERE s."personalEmail" IS NOT NULL
      AND s."personalEmail" IS DISTINCT FROM b."personalEmail"
  ) THEN
    RAISE EXCEPTION 'Student.personalEmail conflict: live row already has a different personalEmail.';
  END IF;

  UPDATE "Student" s
  SET "personalEmail" = b."personalEmail"
  FROM "_backup_student_personal_email" b
  WHERE s."id" = b."id"
    AND s."personalEmail" IS NULL;

  SELECT COUNT(*) INTO v_mismatch_students
  FROM "_backup_student_personal_email" b
  LEFT JOIN "Student" s ON s."id" = b."id"
  WHERE s."id" IS NULL
     OR s."personalEmail" IS DISTINCT FROM b."personalEmail";

  IF v_mismatch_students <> 0 THEN
    RAISE EXCEPTION 'Student.personalEmail verification failed: % of % backed-up row(s) missing or mismatched.',
      v_mismatch_students, v_expected_students;
  END IF;

  -- 2. Restore ProfileFieldStatus rows for PERSONAL_EMAIL
  SELECT COUNT(*) INTO v_expected_pfs FROM "_backup_pfs_personal_email";

  -- Abort if an existing ID has mismatched metadata
  IF EXISTS (
    SELECT 1
    FROM "_backup_pfs_personal_email" b
    JOIN "ProfileFieldStatus" p ON p."id" = b."id"
    WHERE p."studentId" IS DISTINCT FROM b."studentId"
       OR p."fieldName"::text IS DISTINCT FROM 'PERSONAL_EMAIL'
       OR p."isVerified" IS DISTINCT FROM b."isVerified"
       OR p."isLocked" IS DISTINCT FROM b."isLocked"
       OR p."verificationSource"::text IS DISTINCT FROM b."verificationSource"
       OR p."allowChangeRequest" IS DISTINCT FROM b."allowChangeRequest"
       OR p."verifiedAt" IS DISTINCT FROM b."verifiedAt"
       OR p."verifiedById" IS DISTINCT FROM b."verifiedById"
       OR p."createdAt" IS DISTINCT FROM b."createdAt"
       OR p."updatedAt" IS DISTINCT FROM b."updatedAt"
  ) THEN
    RAISE EXCEPTION 'ProfileFieldStatus conflict: existing row ID has mismatched metadata.';
  END IF;

  -- Abort if a different ID already occupies (studentId, PERSONAL_EMAIL)
  IF EXISTS (
    SELECT 1
    FROM "_backup_pfs_personal_email" b
    JOIN "ProfileFieldStatus" p
      ON p."studentId" = b."studentId"
     AND p."fieldName"::text = 'PERSONAL_EMAIL'
     AND p."id" <> b."id"
  ) THEN
    RAISE EXCEPTION 'ProfileFieldStatus conflict: (studentId, PERSONAL_EMAIL) already exists with a different ID.';
  END IF;

  INSERT INTO "ProfileFieldStatus" (
    "id",
    "studentId",
    "fieldName",
    "isVerified",
    "isLocked",
    "verificationSource",
    "allowChangeRequest",
    "verifiedAt",
    "verifiedById",
    "createdAt",
    "updatedAt"
  )
  SELECT
    b."id",
    b."studentId",
    'PERSONAL_EMAIL'::"ProfileField",
    b."isVerified",
    b."isLocked",
    b."verificationSource"::"VerificationSource",
    b."allowChangeRequest",
    b."verifiedAt",
    b."verifiedById",
    b."createdAt",
    b."updatedAt"
  FROM "_backup_pfs_personal_email" b
  WHERE NOT EXISTS (
    SELECT 1 FROM "ProfileFieldStatus" p WHERE p."id" = b."id"
  );

  -- Verify exact row count, IDs, and every column of restored ProfileFieldStatus records
  SELECT COUNT(*) INTO v_mismatch_pfs
  FROM "_backup_pfs_personal_email" b
  LEFT JOIN "ProfileFieldStatus" p ON p."id" = b."id"
  WHERE p."id" IS NULL
     OR p."studentId" IS DISTINCT FROM b."studentId"
     OR p."fieldName"::text IS DISTINCT FROM 'PERSONAL_EMAIL'
     OR p."isVerified" IS DISTINCT FROM b."isVerified"
     OR p."isLocked" IS DISTINCT FROM b."isLocked"
     OR p."verificationSource"::text IS DISTINCT FROM b."verificationSource"
     OR p."allowChangeRequest" IS DISTINCT FROM b."allowChangeRequest"
     OR p."verifiedAt" IS DISTINCT FROM b."verifiedAt"
     OR p."verifiedById" IS DISTINCT FROM b."verifiedById"
     OR p."createdAt" IS DISTINCT FROM b."createdAt"
     OR p."updatedAt" IS DISTINCT FROM b."updatedAt";

  IF v_mismatch_pfs <> 0 THEN
    RAISE EXCEPTION 'ProfileFieldStatus verification failed: % of % backed-up row(s) missing or mismatched.',
      v_mismatch_pfs, v_expected_pfs;
  END IF;

  -- 3. Drop both backup tables atomically only after every verification passes
  DROP TABLE "_backup_student_personal_email";
  DROP TABLE "_backup_pfs_personal_email";
END $$;
