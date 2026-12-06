/**
 * Stage 4: Import Dummy Students Script
 * 
 * Idempotent, resumable, transaction-safe import of 30 dummy students
 * from the Excel dataset into the College Placement Portal.
 * 
 * Rules:
 * - One transaction per student (no partial records on failure).
 * - Safe resumability: completed students stay committed; reruns skip them.
 * - Single primary email (User.email); no personalEmail.
 * - Password hashed with bcrypt (cost 12) for 'password123'.
 * - batch = null, cgpa = null on Student.
 * - 2 Education records per student (CLASS_10 & CLASS_12), institutionName = null.
 * - 7 ProfileFieldStatus records per student.
 * - 30 Applications: 15 to Google (odd S.No.), 15 to Microsoft (even S.No.), status: IN_REVIEW, currentStage: 0.
 * - College UUID: 9edb7bf8-ed56-4b18-9bd0-9736013a9a26 (CITB_0).
 * - No --force, --rollback, or deletion capabilities.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const BCRYPT_SALT_ROUNDS = 12;
const DEFAULT_PASSWORD = 'password123';
const TARGET_COLLEGE_CODE = 'CITB_0';
const TARGET_COLLEGE_ID = '9edb7bf8-ed56-4b18-9bd0-9736013a9a26';
const GOOGLE_DRIVE_ID = '22f316ff-8475-4259-8ffe-3cb1d3a5e189';
const MICROSOFT_DRIVE_ID = '1b819612-854a-48f7-85e8-fd1b12778408';

const DEFAULT_EXCEL_PATHS = [
  path.resolve(__dirname, '../../college_placement_30_dummy_records_actual_format.xlsx'),
  path.resolve(__dirname, '../college_placement_30_dummy_records_actual_format.xlsx'),
  'C:/Users/shanu/.gemini/antigravity/brain/2e7d084e-664c-4ee5-bca3-9fefe5ddde08/.user_uploaded/media_1795361841864_6bacdd5d.xlsx'
];

/**
 * Pure Node.js uncompressed / deflated PKZip reader (zero external dependencies).
 */
function readZipEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  const entries = {};
  let offset = 0;
  while (offset < buf.length - 4) {
    if (buf.readUInt32LE(offset) === 0x04034b50) {
      const compMethod = buf.readUInt16LE(offset + 8);
      const compSize = buf.readUInt32LE(offset + 18);
      const nameLen = buf.readUInt16LE(offset + 26);
      const extraLen = buf.readUInt16LE(offset + 28);
      const name = buf.toString('utf8', offset + 30, offset + 30 + nameLen);
      const dataStart = offset + 30 + nameLen + extraLen;
      const compData = buf.subarray(dataStart, dataStart + compSize);
      let data = compMethod === 0 ? compData : zlib.inflateRawSync(compData);
      entries[name] = data.toString('utf8');
      offset = dataStart + compSize;
    } else {
      offset++;
    }
  }
  return entries;
}

/**
 * Parses the OpenXML Excel sheet and returns an array of row objects.
 */
function parseExcelWorkbook(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Excel workbook not found at path: ${filePath}`);
  }

  const entries = readZipEntries(filePath);
  if (!entries['xl/worksheets/sheet1.xml']) {
    throw new Error('Invalid Excel file: xl/worksheets/sheet1.xml missing');
  }

  // Parse shared strings
  const sharedStrings = [];
  if (entries['xl/sharedStrings.xml']) {
    const sstMatches = entries['xl/sharedStrings.xml'].match(/<si>[\s\S]*?<\/si>/g) || [];
    for (const si of sstMatches) {
      const tMatches = si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [];
      const text = tMatches.map((t) => t.replace(/<[^>]+>/g, '')).join('');
      sharedStrings.push(text);
    }
  }

  // Parse sheet1 rows
  const rows = [];
  const rowMatches = entries['xl/worksheets/sheet1.xml'].match(/<row[\s\S]*?<\/row>/g) || [];
  for (const rowXml of rowMatches) {
    const rowVals = {};
    const cMatches = rowXml.match(/<c[\s\S]*?<\/c>|<c[^\/>]*\/>/g) || [];
    for (const cXml of cMatches) {
      const rMatch = cXml.match(/r="([A-Z]+)\d+"/);
      if (!rMatch) continue;
      const col = rMatch[1];
      const isShared = /t="s"/.test(cXml);
      const vMatch = cXml.match(/<v>([\s\S]*?)<\/v>/);
      let val = vMatch ? vMatch[1] : '';
      if (isShared && val !== '') {
        val = sharedStrings[parseInt(val, 10)] || '';
      }
      rowVals[col] = val;
    }
    rows.push(rowVals);
  }

  if (rows.length < 2) {
    throw new Error('Excel workbook contains no data rows');
  }

  const headerRow = rows[0];
  const colKeys = Object.keys(headerRow);
  const headers = {};
  for (const k of colKeys) {
    headers[k] = headerRow[k].trim();
  }

  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const rec = {};
    for (const k of colKeys) {
      rec[headers[k]] = (rows[i][k] || '').trim();
    }
    records.push(rec);
  }

  return records;
}

/**
 * Parse strict DD/MM/YYYY date string into JavaScript Date (at UTC midnight)
 */
function parseDateDDMMYYYY(dateStr) {
  if (!dateStr) return null;
  const parts = dateStr.split('/');
  if (parts.length !== 3) return null;
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const year = parseInt(parts[2], 10);
  const d = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Resolves the Excel file path from arguments, environment, or default locations.
 */
function resolveExcelPath(explicitPath) {
  if (explicitPath && fs.existsSync(explicitPath)) {
    return explicitPath;
  }
  if (process.env.EXCEL_FILE_PATH && fs.existsSync(process.env.EXCEL_FILE_PATH)) {
    return process.env.EXCEL_FILE_PATH;
  }
  for (const p of DEFAULT_EXCEL_PATHS) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  throw new Error(
    `Excel workbook could not be located. Checked paths:\n${DEFAULT_EXCEL_PATHS.join('\n')}`
  );
}

/**
 * Pre-flight verification of target college and placement drives.
 */
async function preflightVerification(prisma, targetCollegeId, googleDriveId, microsoftDriveId) {
  const college = await prisma.college.findFirst({
    where: {
      OR: [
        { id: targetCollegeId },
        { code: TARGET_COLLEGE_CODE }
      ]
    }
  });

  if (!college) {
    throw new Error(`Target College (${TARGET_COLLEGE_CODE} / ${targetCollegeId}) does not exist in database.`);
  }

  const googleDrive = await prisma.placementDrive.findUnique({
    where: { id: googleDriveId }
  });
  if (!googleDrive) {
    throw new Error(`Target Google PlacementDrive (${googleDriveId}) does not exist in database.`);
  }

  const microsoftDrive = await prisma.placementDrive.findUnique({
    where: { id: microsoftDriveId }
  });
  if (!microsoftDrive) {
    throw new Error(`Target Microsoft PlacementDrive (${microsoftDriveId}) does not exist in database.`);
  }

  return { college, googleDrive, microsoftDrive };
}

/**
 * Imports a single student inside a transaction.
 */
async function importSingleStudent(tx, record, { precomputedHash, collegeId, googleDriveId, microsoftDriveId }) {
  const sNo = parseInt(record['S.No.'], 10);
  const email = record['Email ID'].toLowerCase().trim();
  const usn = record['Roll No'].toUpperCase().trim();
  const name = record['Name'].trim();
  const branch = record['Course'].trim();
  const department = record['Department'].trim();
  const dateOfBirth = parseDateDDMMYYYY(record['DOB']);
  const gender = record['Gender'].trim() || null;
  const phoneNumber = record['Mobile'].trim() || null;
  const currentSemester = record['Current Term'] ? parseInt(record['Current Term'], 10) : null;

  // 1. Create User
  const user = await tx.user.create({
    data: {
      email,
      password: precomputedHash,
      passwordHash: precomputedHash,
      role: 'STUDENT',
      isActive: true,
      collegeId
    }
  });

  // 2. Create Student (strictly batch=null, cgpa=null)
  const student = await tx.student.create({
    data: {
      userId: user.id,
      usn,
      name,
      branch,
      department,
      batch: null,
      cgpa: null,
      collegeId,
      dateOfBirth,
      gender,
      phoneNumber,
      currentSemester,
      identityVerified: false
    }
  });

  // 3. Create 7 baseline ProfileFieldStatus records
  const fieldStatuses = [
    { fieldName: 'FULL_NAME', isVerified: false, isLocked: false, verificationSource: 'NONE', allowChangeRequest: true },
    { fieldName: 'DATE_OF_BIRTH', isVerified: false, isLocked: false, verificationSource: 'NONE', allowChangeRequest: true },
    { fieldName: 'GENDER', isVerified: false, isLocked: false, verificationSource: 'NONE', allowChangeRequest: true },
    { fieldName: 'COLLEGE', isVerified: true, isLocked: true, verificationSource: 'COLLEGE_POLICY', allowChangeRequest: false },
    { fieldName: 'PHONE_NUMBER', isVerified: false, isLocked: false, verificationSource: 'NONE', allowChangeRequest: true },
    { fieldName: 'PRIMARY_EMAIL', isVerified: true, isLocked: true, verificationSource: 'COLLEGE_POLICY', allowChangeRequest: false },
    { fieldName: 'PROFILE_PHOTO', isVerified: false, isLocked: false, verificationSource: 'NONE', allowChangeRequest: false }
  ];

  await tx.profileFieldStatus.createMany({
    data: fieldStatuses.map((s) => ({
      studentId: student.id,
      fieldName: s.fieldName,
      isVerified: s.isVerified,
      isLocked: s.isLocked,
      verificationSource: s.verificationSource,
      allowChangeRequest: s.allowChangeRequest,
      verifiedAt: s.isVerified ? new Date() : null
    }))
  });

  // 4. Create 2 Education records (CLASS_10 & CLASS_12)
  const xPercentage = record['Xth percentage'] ? parseFloat(record['Xth percentage']) : null;
  const xBoard = record['Xth Board'] ? record['Xth Board'].trim() : null;
  const xYear = record['Year of passing 10th'] ? parseInt(record['Year of passing 10th'], 10) : null;

  await tx.education.create({
    data: {
      studentId: student.id,
      type: 'CLASS_10',
      status: 'COMPLETED',
      institutionName: null,
      boardOrUniversity: xBoard,
      endYear: xYear,
      percentage: xPercentage,
      verificationStatus: 'PENDING'
    }
  });

  const xiiPercentage = record['XIIth/Equivalent percentage'] ? parseFloat(record['XIIth/Equivalent percentage']) : null;
  const xiiBoard = record['XIIth/Equivalent Board'] ? record['XIIth/Equivalent Board'].trim() : null;
  const xiiYear = record['Year of passing 12th/Equivalent'] ? parseInt(record['Year of passing 12th/Equivalent'], 10) : null;

  await tx.education.create({
    data: {
      studentId: student.id,
      type: 'CLASS_12',
      status: 'COMPLETED',
      institutionName: null,
      boardOrUniversity: xiiBoard,
      endYear: xiiYear,
      percentage: xiiPercentage,
      verificationStatus: 'PENDING'
    }
  });

  // 5. Create 1 Application (Odd S.No. -> Google, Even S.No. -> Microsoft)
  const driveId = (sNo % 2 !== 0) ? googleDriveId : microsoftDriveId;

  await tx.application.create({
    data: {
      studentId: student.id,
      driveId,
      status: 'IN_REVIEW',
      currentStage: 0
    }
  });

  return { user, student, driveId };
}

/**
 * Main import runner.
 */
async function importDummyStudents({
  prisma,
  excelPath,
  isDryRun = false,
  targetCollegeId = TARGET_COLLEGE_ID,
  googleDriveId = GOOGLE_DRIVE_ID,
  microsoftDriveId = MICROSOFT_DRIVE_ID,
  logger = console
} = {}) {
  const resolvedPath = resolveExcelPath(excelPath);
  logger.log(`\n======================================================`);
  logger.log(`STAGE 4: DUMMY STUDENT IMPORT PROCESS`);
  logger.log(`Mode: ${isDryRun ? 'DRY RUN (Read-Only Validation)' : 'LIVE IMPORT (One Transaction Per Student)'}`);
  logger.log(`Excel Workbook: ${resolvedPath}`);
  logger.log(`======================================================\n`);

  // 1. Pre-flight checks
  const { college } = await preflightVerification(prisma, targetCollegeId, googleDriveId, microsoftDriveId);
  const activeCollegeId = college.id;
  logger.log(`[PRE-FLIGHT] College verified: ${college.name} (${college.code}, UUID: ${activeCollegeId})`);
  logger.log(`[PRE-FLIGHT] Google Drive verified: ${googleDriveId}`);
  logger.log(`[PRE-FLIGHT] Microsoft Drive verified: ${microsoftDriveId}`);

  // 2. Parse Excel
  const records = parseExcelWorkbook(resolvedPath);
  logger.log(`[EXCEL] Successfully parsed ${records.length} records from workbook.\n`);

  if (records.length !== 30) {
    throw new Error(`Expected exactly 30 records in workbook, but found ${records.length}.`);
  }

  // 3. Pre-compute bcrypt password hash
  const precomputedHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_SALT_ROUNDS);
  logger.log(`[SECURITY] Precomputed bcrypt hash for '${DEFAULT_PASSWORD}' (salt rounds: ${BCRYPT_SALT_ROUNDS}).\n`);

  // 4. Process each student
  let insertedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const results = [];

  for (const record of records) {
    const sNo = parseInt(record['S.No.'], 10);
    const email = record['Email ID'].toLowerCase().trim();
    const usn = record['Roll No'].toUpperCase().trim();
    const name = record['Name'].trim();
    const targetDriveName = (sNo % 2 !== 0) ? 'Google (22f316ff...)' : 'Microsoft (1b819612...)';

    // Duplicate check: check both User.email and Student.usn
    const [existingUser, existingStudent] = await Promise.all([
      prisma.user.findUnique({ where: { email } }),
      prisma.student.findUnique({ where: { usn } })
    ]);

    if (existingUser || existingStudent) {
      const reason = existingUser && existingStudent
        ? `both email (${email}) and USN (${usn}) already exist`
        : existingUser
        ? `email (${email}) already exists`
        : `USN (${usn}) already exists`;

      logger.log(`[SKIP] Student #${sNo} (${usn} / ${email}): Already exists in database (${reason}).`);
      skippedCount++;
      results.push({ sNo, usn, email, status: 'SKIPPED', reason });
      continue;
    }

    if (isDryRun) {
      logger.log(`[DRY-RUN] Student #${sNo}: ${name} (${usn}) -> Would insert User, Student, 2 Educations, 7 ProfileFieldStatuses, and 1 Application to ${targetDriveName}.`);
      insertedCount++;
      results.push({ sNo, usn, email, status: 'DRY_RUN_OK' });
      continue;
    }

    // Live import: Isolated transaction per student
    try {
      await prisma.$transaction(async (tx) => {
        await importSingleStudent(tx, record, {
          precomputedHash,
          collegeId: activeCollegeId,
          googleDriveId,
          microsoftDriveId
        });
      });

      logger.log(`[INSERTED] Student #${sNo}: ${name} (${usn}) -> Committed successfully (Assigned: ${targetDriveName}).`);
      insertedCount++;
      results.push({ sNo, usn, email, status: 'INSERTED' });
    } catch (err) {
      logger.error(`[FAILED] Student #${sNo}: ${name} (${usn}) -> Transaction rolled back: ${err.message}`);
      failedCount++;
      results.push({ sNo, usn, email, status: 'FAILED', error: err.message });
    }
  }

  // 5. Final Report
  logger.log(`\n======================================================`);
  logger.log(`IMPORT EXECUTION SUMMARY`);
  logger.log(`======================================================`);
  logger.log(`Total Records Evaluated : ${records.length}`);
  logger.log(`Successfully Inserted   : ${insertedCount}`);
  logger.log(`Skipped (Already Exist) : ${skippedCount}`);
  logger.log(`Failed (Rolled Back)    : ${failedCount}`);
  logger.log(`======================================================\n`);

  return {
    totalRecords: records.length,
    insertedCount,
    skippedCount,
    failedCount,
    results
  };
}

// CLI Execution Support
if (require.main === module) {
  const isDryRun = process.argv.includes('--dry-run');
  const explicitPath = process.argv.find((arg) => arg.endsWith('.xlsx'));
  const prisma = new PrismaClient();

  importDummyStudents({ prisma, excelPath: explicitPath, isDryRun })
    .then((summary) => {
      if (summary.failedCount > 0) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(`Fatal import error:`, err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  importDummyStudents,
  importSingleStudent,
  parseExcelWorkbook,
  resolveExcelPath,
  preflightVerification,
  TARGET_COLLEGE_ID,
  TARGET_COLLEGE_CODE,
  GOOGLE_DRIVE_ID,
  MICROSOFT_DRIVE_ID
};
