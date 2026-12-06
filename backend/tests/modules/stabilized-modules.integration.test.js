process.env.NODE_ENV = "test";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const RUN_DB_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === "1";

if (
  RUN_DB_TESTS &&
  (process.env.DATABASE_URL?.includes("neon.tech") ||
    /:5432\/placement_portal\b/.test(process.env.DATABASE_URL || ""))
) {
  throw new Error(
    "SAFETY_ERROR: Refusing to run destructive integration tests against shared/live placement_portal database."
  );
}

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { hashPassword } = require("../../src/utils/password");
const { signAccessToken } = require("../../src/utils/jwt");

describe(
  "Phase 1 Stabilized Modules PostgreSQL Integration Tests",
  { skip: !RUN_DB_TESTS ? "Set RUN_DB_INTEGRATION_TESTS=1 against disposable PostgreSQL" : false },
  () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    let collegeA;
    let collegeB;
    let studentAUser;
    let studentA;
    let studentBUser;
    let studentB;
    let fpcAUser;
    let fpcBUser;
    let adminUser;

    let tokenStudentA;
    let tokenStudentB;
    let tokenFpcA;
    let tokenFpcB;
    let tokenAdmin;

    before(async () => {
      const passwordHash = await hashPassword("TestPass@123");

      collegeA = await prisma.college.create({
        data: {
          name: `Test College Alpha ${suffix}`,
          code: `TCA_${suffix}`,
          city: "Bengaluru",
          state: "Karnataka"
        }
      });

      collegeB = await prisma.college.create({
        data: {
          name: `Test College Beta ${suffix}`,
          code: `TCB_${suffix}`,
          city: "Mysuru",
          state: "Karnataka"
        }
      });

      studentAUser = await prisma.user.create({
        data: {
          email: `stab.stud.a.${suffix}@test.edu`,
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: collegeA.id
        }
      });
      studentA = await prisma.student.create({
        data: {
          userId: studentAUser.id,
          usn: `STABA_${suffix}`.slice(0, 20),
          name: "Stabilized Student A",
          branch: "ISE",
          department: "ISE",
          batch: 2027,
          collegeId: collegeA.id
        }
      });

      studentBUser = await prisma.user.create({
        data: {
          email: `stab.stud.b.${suffix}@test.edu`,
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: collegeA.id
        }
      });
      studentB = await prisma.student.create({
        data: {
          userId: studentBUser.id,
          usn: `STABB_${suffix}`.slice(0, 20),
          name: "Stabilized Student B",
          branch: "CSE",
          department: "CSE",
          batch: 2027,
          collegeId: collegeA.id
        }
      });

      fpcAUser = await prisma.user.create({
        data: {
          email: `stab.fpc.a.${suffix}@test.edu`,
          password: passwordHash,
          passwordHash,
          role: "FPC",
          isActive: true,
          collegeId: collegeA.id
        }
      });

      fpcBUser = await prisma.user.create({
        data: {
          email: `stab.fpc.b.${suffix}@test.edu`,
          password: passwordHash,
          passwordHash,
          role: "FPC",
          isActive: true,
          collegeId: collegeB.id
        }
      });

      adminUser = await prisma.user.create({
        data: {
          email: `stab.admin.${suffix}@test.edu`,
          password: passwordHash,
          passwordHash,
          role: "ADMIN",
          isActive: true
        }
      });

      tokenStudentA = signAccessToken({
        id: studentAUser.id,
        role: "STUDENT",
        collegeId: collegeA.id,
        studentId: studentA.id
      });
      tokenStudentB = signAccessToken({
        id: studentBUser.id,
        role: "STUDENT",
        collegeId: collegeA.id,
        studentId: studentB.id
      });
      tokenFpcA = signAccessToken({
        id: fpcAUser.id,
        role: "FPC",
        collegeId: collegeA.id,
        studentId: null
      });
      tokenFpcB = signAccessToken({
        id: fpcBUser.id,
        role: "FPC",
        collegeId: collegeB.id,
        studentId: null
      });
      tokenAdmin = signAccessToken({
        id: adminUser.id,
        role: "ADMIN",
        collegeId: null,
        studentId: null
      });

      await prisma.studentSkill.create({
        data: { studentId: studentA.id, skillName: "PostgreSQL", proficiency: "ADVANCED" }
      });
      await prisma.studentLanguage.create({
        data: { studentId: studentA.id, languageName: "English", proficiency: "FLUENT" }
      });
      await prisma.studentSubject.create({
        data: { studentId: studentA.id, subjectName: "Operating Systems" }
      });
    });

    after(async () => {
      if (studentA && studentB) {
        await prisma.auditLog.deleteMany({
          where: { targetStudentId: { in: [studentA.id, studentB.id] } }
        });
        await prisma.workExperience.deleteMany({
          where: { studentId: { in: [studentA.id, studentB.id] } }
        });
        await prisma.studentSkill.deleteMany({
          where: { studentId: { in: [studentA.id, studentB.id] } }
        });
        await prisma.studentLanguage.deleteMany({
          where: { studentId: { in: [studentA.id, studentB.id] } }
        });
        await prisma.studentSubject.deleteMany({
          where: { studentId: { in: [studentA.id, studentB.id] } }
        });
        await prisma.education.deleteMany({
          where: { studentId: { in: [studentA.id, studentB.id] } }
        });
        await prisma.student.deleteMany({
          where: { id: { in: [studentA.id, studentB.id] } }
        });
      }
      const userIds = [studentAUser?.id, studentBUser?.id, fpcAUser?.id, fpcBUser?.id, adminUser?.id].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      const collegeIds = [collegeA?.id, collegeB?.id].filter(Boolean);
      if (collegeIds.length > 0) {
        await prisma.college.deleteMany({ where: { id: { in: collegeIds } } });
      }
    });

    it("enforces Education CRUD, ownership, FPC verify/lock, and ADMIN access against PostgreSQL", async () => {
      const unauth = await request(app).get("/api/education");
      assert.equal(unauth.status, 401);

      const create10 = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({
          institutionName: "Test School",
          boardOrUniversity: "CBSE",
          degreeOrProgram: "10th",
          educationType: "CLASS_10",
          startYear: 2019,
          endYear: 2020,
          marksObtained: 450,
          maxMarks: 500
        });
      assert.equal(create10.status, 201);
      const edu10Id = create10.body.data.id;

      const createUg = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({
          institutionName: "CMRIT",
          boardOrUniversity: "VTU",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          startYear: 2023,
          endYear: 2027
        });
      assert.equal(createUg.status, 201);
      const eduUgId = createUg.body.data.id;

      // Cross-student blocked
      const crossGet = await request(app)
        .get(`/api/education/${eduUgId}`)
        .set("Authorization", `Bearer ${tokenStudentB}`);
      assert.equal(crossGet.status, 403);

      // Cross-college FPC blocked
      const crossFpcVerify = await request(app)
        .patch(`/api/education/${edu10Id}/verify`)
        .set("Authorization", `Bearer ${tokenFpcB}`)
        .send({ status: "VERIFIED", remarks: "Should fail" });
      assert.equal(crossFpcVerify.status, 403);

      // Same-college FPC verify + lock
      const fpcVerify = await request(app)
        .patch(`/api/education/${edu10Id}/verify`)
        .set("Authorization", `Bearer ${tokenFpcA}`)
        .send({ status: "VERIFIED", remarks: "Checked marksheet" });
      assert.equal(fpcVerify.status, 200);
      assert.equal(fpcVerify.body.data.verificationStatus, "VERIFIED");

      const fpcLock = await request(app)
        .patch(`/api/education/${edu10Id}/lock`)
        .set("Authorization", `Bearer ${tokenFpcA}`)
        .send({ status: "LOCKED" });
      assert.equal(fpcLock.status, 200);
      assert.equal(fpcLock.body.data.isLocked, true);

      // Student cannot edit locked/verified record
      const lockedEdit = await request(app)
        .put(`/api/education/${edu10Id}`)
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({ institutionName: "Modified School" });
      assert.equal(lockedEdit.status, 403);

      // Admin can verify/unlock cross-college
      const adminUnlock = await request(app)
        .patch(`/api/education/${edu10Id}/lock`)
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({ status: "UNLOCKED" });
      assert.equal(adminUnlock.status, 200);
      assert.equal(adminUnlock.body.data.isLocked, false);
    });

    it("persists Semester Results on UNDERGRADUATE education, syncs CGPA, and rejects CLASS_10", async () => {
      const eduRecords = await prisma.education.findMany({
        where: { studentId: studentA.id }
      });
      const edu10 = eduRecords.find((e) => e.type === "CLASS_10");
      const eduUg = eduRecords.find((e) => e.type === "UNDERGRADUATE");
      assert.ok(edu10 && eduUg);

      // Reject CLASS_10
      const invalidTypeRes = await request(app)
        .post("/api/semester-results")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({ educationId: edu10.id, semester: 1, sgpa: 9.0, cgpa: 9.0 });
      assert.equal(invalidTypeRes.status, 400);
      assert.equal(invalidTypeRes.body.error.code, "INVALID_EDUCATION_TYPE");

      // Bulk upsert on UNDERGRADUATE
      const bulkRes = await request(app)
        .post("/api/semester-results/bulk")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({
          educationId: eduUg.id,
          results: [
            { semesterNumber: 1, sgpa: 8.5, cgpa: 8.5, ongoingBacklogs: 1, totalBacklogs: 1 },
            { semesterNumber: 2, sgpa: 9.1, cgpa: 8.8, ongoingBacklogs: 0, totalBacklogs: 1 }
          ]
        });
      assert.equal(bulkRes.status, 201);
      assert.equal(bulkRes.body.data.length, 2);

      const ugAfterBulk = await prisma.education.findUnique({ where: { id: eduUg.id } });
      assert.equal(ugAfterBulk.cgpa, 8.8);
      assert.equal(ugAfterBulk.percentage, 88);

      // Partial PUT preserves backlogs on sem 1
      const sem1 = bulkRes.body.data.find((s) => s.semesterNumber === 1);
      const putRes = await request(app)
        .put(`/api/semester-results/${sem1.id}`)
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({ sgpa: 8.6 });
      assert.equal(putRes.status, 200);
      assert.equal(putRes.body.data.ongoingBacklogs, 1);
      assert.equal(putRes.body.data.totalBacklogs, 1);

      // Cross-student and cross-college FPC blocked
      const crossStudentGet = await request(app)
        .get(`/api/semester-results/${sem1.id}`)
        .set("Authorization", `Bearer ${tokenStudentB}`);
      assert.equal(crossStudentGet.status, 403);

      const fpcSameRead = await request(app)
        .get(`/api/semester-results/education/${eduUg.id}`)
        .set("Authorization", `Bearer ${tokenFpcA}`);
      assert.equal(fpcSameRead.status, 200);
      assert.equal(fpcSameRead.body.data.length, 2);

      const fpcCrossRead = await request(app)
        .get(`/api/semester-results/education/${eduUg.id}`)
        .set("Authorization", `Bearer ${tokenFpcB}`);
      assert.equal(fpcCrossRead.status, 403);

      const fpcWrite = await request(app)
        .put(`/api/semester-results/${sem1.id}`)
        .set("Authorization", `Bearer ${tokenFpcA}`)
        .send({ sgpa: 9.5 });
      assert.equal(fpcWrite.status, 403);

      // Strict semester parsing rejects malformed strings over HTTP
      const malformedRes = await request(app)
        .post("/api/semester-results")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({ educationId: eduUg.id, semester: "invalid3", sgpa: 8.5, cgpa: 8.5 });
      assert.equal(malformedRes.status, 400);
      assert.equal(malformedRes.body.error.code, "VALIDATION_ERROR");

      // Partial service upserts preserve existing sgpa/cgpa in PostgreSQL and keep parent CGPA synced
      const semesterService = require("../../src/modules/semester-results/semester.service");
      const studentActor = { id: studentAUser.id, role: "STUDENT", studentId: studentA.id };

      const updatedSem1 = await semesterService.createSemesterResult(
        { educationId: eduUg.id, semesterNumber: 1, cgpa: 8.65 },
        studentActor
      );
      assert.equal(updatedSem1.sgpa, 8.6);
      assert.equal(updatedSem1.cgpa, 8.65);
      assert.equal(updatedSem1.ongoingBacklogs, 1);

      const bulkPartial = await semesterService.bulkCreateOrUpdateSemesterResults(
        eduUg.id,
        [
          { semesterNumber: 2, sgpa: 9.2 },
          { semesterNumber: 3, sgpa: 9.4 }
        ],
        studentActor
      );
      const persistedSem2 = bulkPartial.find((s) => s.semesterNumber === 2);
      const createdSem3 = bulkPartial.find((s) => s.semesterNumber === 3);
      assert.equal(persistedSem2.sgpa, 9.2);
      assert.equal(persistedSem2.cgpa, 8.8);
      assert.equal(createdSem3.sgpa, 9.4);
      assert.equal(createdSem3.cgpa, null);

      const syncedBulkSem2 = await semesterService.bulkCreateOrUpdateSemesterResults(
        eduUg.id,
        [{ semesterNumber: 3, cgpa: 9.0 }],
        studentActor
      );
      assert.equal(syncedBulkSem2[0].sgpa, 9.4);
      assert.equal(syncedBulkSem2[0].cgpa, 9.0);

      const ugFinal = await prisma.education.findUnique({ where: { id: eduUg.id } });
      assert.equal(ugFinal.cgpa, 9.0);
      assert.equal(ugFinal.percentage, 90);
    });

    it("manages EducationDocument CRUD with authz and partial updates against PostgreSQL", async () => {
      const eduUg = await prisma.education.findFirst({
        where: { studentId: studentA.id, type: "UNDERGRADUATE" }
      });
      let sem2 = await prisma.semesterResult.findFirst({
        where: { educationId: eduUg.id, semesterNumber: 2 }
      });
      if (!sem2) {
        sem2 = await prisma.semesterResult.create({
          data: { educationId: eduUg.id, semesterNumber: 2, sgpa: 9.0, cgpa: 8.8 }
        });
      }

      const unauth = await request(app).get("/api/documents");
      assert.equal(unauth.status, 401);

      const jsonRejected = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({
          educationId: eduUg.id,
          semesterResultId: sem2.id,
          documentType: "SEMESTER_MARKSHEET",
          fileName: "sem2_marksheet.pdf"
        });
      assert.equal(jsonRejected.status, 400);
      assert.equal(jsonRejected.body.error.code, "FILE_REQUIRED");

      const createDoc = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .field("educationId", eduUg.id)
        .field("semesterResultId", sem2.id)
        .field("documentType", "SEMESTER_MARKSHEET")
        .attach("file", Buffer.from("%PDF-1.4 sem2 marksheet"), "sem2_marksheet.pdf");
      assert.equal(createDoc.status, 201);
      const docId = createDoc.body.data.id;
      const createdStorageKey = createDoc.body.data.storageKey;
      const createdFileUrl = createDoc.body.data.fileUrl;
      assert.ok(createdStorageKey.startsWith("documents/"));
      assert.equal(createdFileUrl, `/uploads/${createdStorageKey}`);

      const immutableUrlPut = await request(app)
        .put(`/api/documents/${docId}`)
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({ fileUrl: "/uploads/documents/forged.pdf" });
      assert.equal(immutableUrlPut.status, 400);
      assert.equal(immutableUrlPut.body.error.code, "VALIDATION_ERROR");

      const putDoc = await request(app)
        .put(`/api/documents/${docId}`)
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({ fileName: "sem2_verified.pdf" });
      assert.equal(putDoc.status, 200);
      assert.equal(putDoc.body.data.fileName, "sem2_verified.pdf");
      assert.equal(putDoc.body.data.semesterResultId, sem2.id);
      assert.equal(putDoc.body.data.storageKey, createdStorageKey);
      assert.equal(putDoc.body.data.fileUrl, createdFileUrl);

      const crossStudentGet = await request(app)
        .get(`/api/documents/${docId}`)
        .set("Authorization", `Bearer ${tokenStudentB}`);
      assert.equal(crossStudentGet.status, 403);

      const fpcCrossRead = await request(app)
        .get(`/api/documents/student/${studentA.id}`)
        .set("Authorization", `Bearer ${tokenFpcB}`);
      assert.equal(fpcCrossRead.status, 403);

      const fpcSameRead = await request(app)
        .get(`/api/documents/student/${studentA.id}`)
        .set("Authorization", `Bearer ${tokenFpcA}`);
      assert.equal(fpcSameRead.status, 200);
      assert.equal(fpcSameRead.body.data.length, 1);

      const delDoc = await request(app)
        .delete(`/api/documents/${docId}`)
        .set("Authorization", `Bearer ${tokenStudentA}`);
      assert.equal(delDoc.status, 200);
    });

    it("validates WorkExperience UUID params, enforces ownership, and exposes complete Reviewer profile", async () => {
      const badUuid = await request(app)
        .get("/api/work-experience/not-a-uuid")
        .set("Authorization", `Bearer ${tokenStudentA}`);
      assert.equal(badUuid.status, 400);
      assert.equal(badUuid.body.error.code, "VALIDATION_ERROR");

      const createWx = await request(app)
        .post("/api/students/me/work-experience")
        .set("Authorization", `Bearer ${tokenStudentA}`)
        .send({
          companyName: "TechCorp",
          companySector: "Software",
          jobTitle: "Backend Intern",
          jobLocation: "Bengaluru",
          positionType: "Internship",
          jobFunction: "Engineering",
          tags: ["Node.js", "PostgreSQL"],
          startDate: "2026-01-15",
          isCurrent: true,
          salaryStipendRange: "25000 INR/month"
        });
      assert.equal(createWx.status, 201);
      const wxId = createWx.body.data.id;

      const crossWxGet = await request(app)
        .get(`/api/work-experience/${wxId}`)
        .set("Authorization", `Bearer ${tokenStudentB}`);
      assert.equal(crossWxGet.status, 403);

      // Reviewer API returns skills, languages, subjects, and workExperiences
      const reviewerSame = await request(app)
        .get(`/api/students/${studentA.id}`)
        .set("Authorization", `Bearer ${tokenFpcA}`);
      assert.equal(reviewerSame.status, 200);
      assert.equal(reviewerSame.body.data.skills.length, 1);
      assert.equal(reviewerSame.body.data.languages.length, 1);
      assert.equal(reviewerSame.body.data.subjects.length, 1);
      assert.equal(reviewerSame.body.data.workExperiences.length, 1);
      assert.equal(reviewerSame.body.data.workExperiences[0].companyName, "TechCorp");

      const reviewerCross = await request(app)
        .get(`/api/students/${studentA.id}`)
        .set("Authorization", `Bearer ${tokenFpcB}`);
      assert.equal(reviewerCross.status, 403);
      assert.equal(reviewerCross.body.error.code, "CROSS_COLLEGE_ACCESS_DENIED");
    });
  }
);
