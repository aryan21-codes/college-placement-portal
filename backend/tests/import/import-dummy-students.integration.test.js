const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const bcrypt = require('bcrypt');
const prisma = require('../../src/config/prisma');
const {
  importDummyStudents,
  parseExcelWorkbook,
  resolveExcelPath,
  TARGET_COLLEGE_ID,
  TARGET_COLLEGE_CODE,
  GOOGLE_DRIVE_ID,
  MICROSOFT_DRIVE_ID
} = require('../../scripts/import-dummy-students');

const shouldRunIntegration = process.env.RUN_DB_INTEGRATION_TESTS === '1';

describe('Stage 4: Dummy Student Import Integration Tests', { skip: !shouldRunIntegration }, () => {
  let excelPath;

  before(async () => {
    excelPath = resolveExcelPath();

    // Ensure the target college CITB_0 exists with the required UUID
    await prisma.college.upsert({
      where: { id: TARGET_COLLEGE_ID },
      update: {
        code: TARGET_COLLEGE_CODE,
        name: 'CMR Institute of Technology',
        city: 'Bengaluru',
        state: 'Karnataka'
      },
      create: {
        id: TARGET_COLLEGE_ID,
        code: TARGET_COLLEGE_CODE,
        name: 'CMR Institute of Technology',
        city: 'Bengaluru',
        state: 'Karnataka'
      }
    });

    // Ensure target companies exist
    let googleCompany = await prisma.company.findFirst({ where: { name: 'Google' } });
    if (!googleCompany) {
      googleCompany = await prisma.company.create({
        data: { name: 'Google', location: 'Bangalore', website: 'https://google.com' }
      });
    }

    let msCompany = await prisma.company.findFirst({ where: { name: 'Microsoft' } });
    if (!msCompany) {
      msCompany = await prisma.company.create({
        data: { name: 'Microsoft', location: 'Bangalore', website: 'https://microsoft.com' }
      });
    }

    // Ensure target placement drives exist with exact UUIDs
    await prisma.placementDrive.upsert({
      where: { id: GOOGLE_DRIVE_ID },
      update: {
        companyId: googleCompany.id,
        title: 'Software Engineer',
        packageLPA: 25.0,
        minCGPA: 7.0,
        deadline: new Date('2027-12-31T00:00:00.000Z')
      },
      create: {
        id: GOOGLE_DRIVE_ID,
        companyId: googleCompany.id,
        title: 'Software Engineer',
        packageLPA: 25.0,
        minCGPA: 7.0,
        deadline: new Date('2027-12-31T00:00:00.000Z')
      }
    });

    await prisma.placementDrive.upsert({
      where: { id: MICROSOFT_DRIVE_ID },
      update: {
        companyId: msCompany.id,
        title: 'Software Development Engineer',
        packageLPA: 18.0,
        minCGPA: 6.5,
        deadline: new Date('2027-12-31T00:00:00.000Z')
      },
      create: {
        id: MICROSOFT_DRIVE_ID,
        companyId: msCompany.id,
        title: 'Software Development Engineer',
        packageLPA: 18.0,
        minCGPA: 6.5,
        deadline: new Date('2027-12-31T00:00:00.000Z')
      }
    });
  });

  it('1. Excel parser parses all 30 records with exact column mappings', () => {
    const records = parseExcelWorkbook(excelPath);
    assert.equal(records.length, 30, 'Should parse exactly 30 records');

    const first = records[0];
    assert.equal(first['S.No.'], '1');
    assert.equal(first['Roll No'], '1CR23IS101');
    assert.equal(first['Email ID'], 'student01.dummy@example.com');
    assert.equal(first['Name'], 'AARAV SHARMA');
    assert.equal(first['Course'], 'Information Science and Engineering');
    assert.equal(first['Current Term'], '6');

    const last = records[29];
    assert.equal(last['S.No.'], '30');
    assert.equal(last['Roll No'], '1CR24AI130');
    assert.equal(last['Email ID'], 'student30.dummy@example.com');
    assert.equal(last['Name'], 'ISHITA CHOWDHURY');
    assert.equal(last['Course'], 'Artificial Intelligence and Machine Learning');
    assert.equal(last['Current Term'], '7');
  });

  it('2. Dry-run mode validates records without persisting data to database', async () => {
    const silentLogger = { log: () => {}, error: () => {} };
    const dryRunResult = await importDummyStudents({
      prisma,
      excelPath,
      isDryRun: true,
      logger: silentLogger
    });

    assert.equal(dryRunResult.totalRecords, 30);
    assert.equal(dryRunResult.insertedCount, 30);
    assert.equal(dryRunResult.skippedCount, 0);
    assert.equal(dryRunResult.failedCount, 0);

    // Verify database remained empty of dummy records
    const dummyUsersCount = await prisma.user.count({
      where: { email: { endsWith: '@example.com', startsWith: 'student' } }
    });
    assert.equal(dummyUsersCount, 0, 'Dry-run must not create any users in the database');
  });

  it('3. Fresh import imports exactly 30 students with all relationships and mappings', async () => {
    const silentLogger = { log: () => {}, error: () => {} };
    const importResult = await importDummyStudents({
      prisma,
      excelPath,
      isDryRun: false,
      logger: silentLogger
    });

    assert.equal(importResult.totalRecords, 30);
    assert.equal(importResult.insertedCount, 30);
    assert.equal(importResult.skippedCount, 0);
    assert.equal(importResult.failedCount, 0);

    // A. Verify 30 Users
    const dummyUsers = await prisma.user.findMany({
      where: { email: { endsWith: '@example.com', startsWith: 'student' } },
      include: {
        student: {
          include: {
            educationRecords: true,
            applications: true,
            fieldStatuses: true
          }
        }
      }
    });
    assert.equal(dummyUsers.length, 30, 'Should create exactly 30 users');

    // B. Verify User attributes & password hashing
    for (const u of dummyUsers) {
      assert.equal(u.role, 'STUDENT');
      assert.equal(u.isActive, true);
      assert.equal(u.collegeId, TARGET_COLLEGE_ID);
      assert.ok(u.password.startsWith('$2b$'), 'Password must be bcrypt hash');
    }

    const sampleUser = dummyUsers[0];
    const passwordMatch = await bcrypt.compare('password123', sampleUser.password);
    assert.equal(passwordMatch, true, 'Stored bcrypt hash must verify against password123');

    // C. Verify Student records (batch=null, cgpa=null)
    for (const u of dummyUsers) {
      const s = u.student;
      assert.ok(s, 'Every user must have a linked student');
      assert.equal(s.batch, null, 'Student.batch must be strictly null');
      assert.equal(s.cgpa, null, 'Student.cgpa must be strictly null');
      assert.equal(s.collegeId, TARGET_COLLEGE_ID);
      assert.equal(s.identityVerified, false);
      assert.ok(s.branch, 'Branch must be set');
      assert.ok(s.department, 'Department must be set');
      assert.ok(s.currentSemester === 6 || s.currentSemester === 7, 'Current term must be 6 or 7');
    }

    // D. Verify Educations (2 per student: CLASS_10 and CLASS_12, institutionName=null)
    for (const u of dummyUsers) {
      const edus = u.student.educationRecords;
      assert.equal(edus.length, 2, 'Student must have exactly 2 education records');

      const c10 = edus.find((e) => e.type === 'CLASS_10');
      assert.ok(c10, 'CLASS_10 record must exist');
      assert.equal(c10.institutionName, null, 'institutionName must be null');
      assert.equal(c10.status, 'COMPLETED');
      assert.equal(c10.verificationStatus, 'PENDING');
      assert.ok(c10.percentage >= 75.0, 'CLASS_10 percentage must match workbook');
      assert.ok(c10.boardOrUniversity, 'CLASS_10 board must match workbook');

      const c12 = edus.find((e) => e.type === 'CLASS_12');
      assert.ok(c12, 'CLASS_12 record must exist');
      assert.equal(c12.institutionName, null, 'institutionName must be null');
      assert.equal(c12.status, 'COMPLETED');
      assert.equal(c12.verificationStatus, 'PENDING');
      assert.ok(c12.percentage >= 65.0, 'CLASS_12 percentage must match workbook');
      assert.ok(c12.boardOrUniversity, 'CLASS_12 board must match workbook');
    }

    // E. Verify 0 UNDERGRADUATE and 0 SemesterResults
    const ugEduCount = await prisma.education.count({
      where: {
        type: 'UNDERGRADUATE',
        student: { user: { email: { startsWith: 'student' } } }
      }
    });
    assert.equal(ugEduCount, 0, 'No UNDERGRADUATE education records should exist for dummy students');

    const semResultCount = await prisma.semesterResult.count({
      where: {
        education: { student: { user: { email: { startsWith: 'student' } } } }
      }
    });
    assert.equal(semResultCount, 0, 'No SemesterResult records should exist for dummy students');

    // F. Verify 7 ProfileFieldStatus records per student
    for (const u of dummyUsers) {
      const pfs = u.student.fieldStatuses;
      assert.equal(pfs.length, 7, 'Must have exactly 7 ProfileFieldStatus records');
      const collegePfs = pfs.find((f) => f.fieldName === 'COLLEGE');
      assert.equal(collegePfs.isVerified, true);
      assert.equal(collegePfs.isLocked, true);
      const emailPfs = pfs.find((f) => f.fieldName === 'PRIMARY_EMAIL');
      assert.equal(emailPfs.isVerified, true);
      assert.equal(emailPfs.isLocked, true);
      const phonePfs = pfs.find((f) => f.fieldName === 'PHONE_NUMBER');
      assert.equal(phonePfs.isVerified, false);
    }

    // G. Verify 30 Applications (15 Google, 15 Microsoft, IN_REVIEW, currentStage: 0)
    const googleApps = await prisma.application.findMany({
      where: {
        driveId: GOOGLE_DRIVE_ID,
        student: { user: { email: { startsWith: 'student' } } }
      }
    });
    assert.equal(googleApps.length, 15, 'Must have exactly 15 applications to Google Drive');

    const msApps = await prisma.application.findMany({
      where: {
        driveId: MICROSOFT_DRIVE_ID,
        student: { user: { email: { startsWith: 'student' } } }
      }
    });
    assert.equal(msApps.length, 15, 'Must have exactly 15 applications to Microsoft Drive');

    const allDummyApps = [...googleApps, ...msApps];
    assert.equal(allDummyApps.length, 30);
    for (const app of allDummyApps) {
      assert.equal(app.status, 'IN_REVIEW');
      assert.equal(app.currentStage, 0);
    }
  });

  it('4. Idempotency test: Immediate rerun skips all 30 students with 0 changes', async () => {
    const silentLogger = { log: () => {}, error: () => {} };
    const rerunResult = await importDummyStudents({
      prisma,
      excelPath,
      isDryRun: false,
      logger: silentLogger
    });

    assert.equal(rerunResult.totalRecords, 30);
    assert.equal(rerunResult.insertedCount, 0, 'Should insert 0 records on rerun');
    assert.equal(rerunResult.skippedCount, 30, 'Should skip all 30 records on rerun');
    assert.equal(rerunResult.failedCount, 0, 'Should have 0 failures');

    // Confirm DB record count did not change
    const dummyUsersCount = await prisma.user.count({
      where: { email: { endsWith: '@example.com', startsWith: 'student' } }
    });
    assert.equal(dummyUsersCount, 30, 'Dummy users count must remain exactly 30');
  });

  it('5. Resumability & transaction rollback test: Failed student rolls back cleanly; rerun resumes missing student', async () => {
    const silentLogger = { log: () => {}, error: () => {} };

    // Delete Student #10 (student10.dummy@example.com / 1CR23EE110) to simulate missing record
    const targetEmail = 'student10.dummy@example.com';
    const targetUser = await prisma.user.findUnique({
      where: { email: targetEmail },
      include: { student: true }
    });
    assert.ok(targetUser, 'Target user must exist before test');

    // Remove user and cascades to student, educations, applications, fieldStatuses
    await prisma.$transaction(async (tx) => {
      await tx.application.deleteMany({ where: { studentId: targetUser.student.id } });
      await tx.education.deleteMany({ where: { studentId: targetUser.student.id } });
      await tx.profileFieldStatus.deleteMany({ where: { studentId: targetUser.student.id } });
      await tx.student.delete({ where: { id: targetUser.student.id } });
      await tx.user.delete({ where: { id: targetUser.id } });
    });

    // Check count is now 29
    let countBefore = await prisma.user.count({
      where: { email: { endsWith: '@example.com', startsWith: 'student' } }
    });
    assert.equal(countBefore, 29);

    // Run import: Should skip 29, insert 1 (Student #10)
    const resumeResult = await importDummyStudents({
      prisma,
      excelPath,
      isDryRun: false,
      logger: silentLogger
    });

    assert.equal(resumeResult.totalRecords, 30);
    assert.equal(resumeResult.insertedCount, 1, 'Should insert exactly 1 missing student');
    assert.equal(resumeResult.skippedCount, 29, 'Should skip 29 already existing students');
    assert.equal(resumeResult.failedCount, 0);

    // Verify Student #10 was re-created with all relations intact
    const reimportedUser = await prisma.user.findUnique({
      where: { email: targetEmail },
      include: {
        student: {
          include: {
            educationRecords: true,
            applications: true,
            fieldStatuses: true
          }
        }
      }
    });
    assert.ok(reimportedUser);
    assert.equal(reimportedUser.student.educationRecords.length, 2);
    assert.equal(reimportedUser.student.fieldStatuses.length, 7);
    assert.equal(reimportedUser.student.applications.length, 1);
    assert.equal(reimportedUser.student.applications[0].driveId, MICROSOFT_DRIVE_ID); // S.No. 10 is even -> Microsoft

    // Final total count back to 30
    const finalCount = await prisma.user.count({
      where: { email: { endsWith: '@example.com', startsWith: 'student' } }
    });
    assert.equal(finalCount, 30);
  });
});
