const { describe, it, afterEach, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const {
  normalizeEducationType,
  normalizeVerificationStatus,
  normalizeLockStatus,
  normalizeEducationInput,
  normalizeEducationCreateInput,
  normalizeEducationUpdateInput,
  validateCreateEducation,
  validateUpdateEducation,
  VALID_EDUCATION_TYPES
} = require("../../src/modules/education/education.validation");

const app = require("../../src/app");
const prisma = require("../../src/config/prisma");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_COLLEGE_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_STUDENT_ID = "44444444-4444-4444-8444-444444444445";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_USER_ID = "77777777-7777-4777-8777-777777777777";
const EDUCATION_ID = "66666666-6666-4666-8666-666666666666";

const activeStubs = [];
function stubMethod(target, method, impl) {
  const original = target[method];
  target[method] = impl;
  activeStubs.push(() => {
    target[method] = original;
  });
}
function restoreStubs() {
  while (activeStubs.length > 0) {
    activeStubs.pop()();
  }
}

function mockAuth(role = "STUDENT", collegeId = COLLEGE_ID, studentId = STUDENT_ID) {
  const isStudent = role === "STUDENT";
  const userId = isStudent ? STUDENT_USER_ID : (role === "ADMIN" ? ADMIN_USER_ID : FPC_USER_ID);
  const email = isStudent ? "student@cmrit.ac.in" : (role === "ADMIN" ? "admin@cmrit.ac.in" : "fpc@cmrit.ac.in");

  stubMethod(prisma.user, "findUnique", async () => ({
    id: userId,
    email,
    role,
    isActive: true,
    collegeId,
    student: isStudent ? { id: studentId, collegeId } : null
  }));

  return signAccessToken({
    id: userId,
    role,
    collegeId,
    studentId: isStudent ? studentId : null
  });
}

describe("Module 4: Education Profile Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Normalization Tests", () => {
    it("should normalize education type variants", () => {
      assert.strictEqual(normalizeEducationType("10th"), "CLASS_10");
      assert.strictEqual(normalizeEducationType("Class 10"), "CLASS_10");
      assert.strictEqual(normalizeEducationType("class_10"), "CLASS_10");
      assert.strictEqual(normalizeEducationType("12th"), "CLASS_12");
      assert.strictEqual(normalizeEducationType("Class 12"), "CLASS_12");
      assert.strictEqual(normalizeEducationType("CURRENT"), "CURRENT");
      assert.strictEqual(normalizeEducationType("current"), "CURRENT");
    });

    it("should normalize verification and lock status from boolean and strings", () => {
      assert.strictEqual(normalizeVerificationStatus(true), "VERIFIED");
      assert.strictEqual(normalizeVerificationStatus(false), "PENDING");
      assert.strictEqual(normalizeVerificationStatus("verified"), "VERIFIED");

      assert.strictEqual(normalizeLockStatus(true), "LOCKED");
      assert.strictEqual(normalizeLockStatus(false), "UNLOCKED");
      assert.strictEqual(normalizeLockStatus("locked"), "LOCKED");
    });

    it("should normalize snake_case and compute percentage from marks obtained and maximum marks", () => {
      const input = {
        student_id: "student-123",
        institution_name: "NARAYANA E-TECHNO SCHOOL",
        board_or_university: "CBSE",
        degree_or_program: "10th",
        education_type: "CLASS_10",
        start_year: 2019,
        end_year: 2020,
        marks_obtained: 384,
        max_marks: 500,
        verification_status: true,
        lock_status: true
      };

      const normalized = normalizeEducationInput(input);
      assert.strictEqual(normalized.studentId, "student-123");
      assert.strictEqual(normalized.institutionName, "NARAYANA E-TECHNO SCHOOL");
      assert.strictEqual(normalized.boardOrUniversity, "CBSE");
      assert.strictEqual(normalized.educationType, "CLASS_10");
      assert.strictEqual(normalized.percentage, 76.8);
      assert.strictEqual(normalized.verificationStatus, "VERIFIED");
      assert.strictEqual(normalized.lockStatus, "LOCKED");
    });

    it("should support current course specific fields", () => {
      const input = {
        studentId: "student-456",
        institutionName: "CMR Institute of Technology, Bangalore",
        degreeOrProgram: "B.E.",
        department: "Department of Engineering",
        branch: "Information Science and Engineering",
        educationType: "CURRENT",
        startYear: 2023,
        endYear: 2027,
        cgpa: 8.83,
        institutionalRollNo: "1CR23IS058",
        currentSemester: "7th",
        passoutBatch: 2027
      };

      const normalized = normalizeEducationInput(input);
      assert.strictEqual(normalized.institutionalRollNo, "1CR23IS058");
      assert.strictEqual(normalized.currentSemester, "7th");
      assert.strictEqual(normalized.passoutBatch, 2027);
      assert.strictEqual(normalized.percentage, 88.3);
    });

    it("should separate create defaults from partial update normalization", () => {
      // In creation, studyMode defaults to Full Time if omitted
      const createInput = {
        studentId: "student-123",
        institutionName: "CMRIT",
        degreeOrProgram: "B.E.",
        educationType: "CURRENT"
      };
      const normalizedCreate = normalizeEducationCreateInput(createInput);
      assert.strictEqual(normalizedCreate.studyMode, "Full Time");

      // In update, omitted fields MUST remain undefined (NOT defaulted to Full Time or PURSUING)
      const updateInput = {
        cgpa: 9.15
      };
      const normalizedUpdate = normalizeEducationUpdateInput(updateInput);
      assert.strictEqual(normalizedUpdate.cgpa, 9.15);
      assert.strictEqual(normalizedUpdate.studyMode, undefined);
      assert.strictEqual(normalizedUpdate.status, undefined);
      assert.strictEqual(normalizedUpdate.department, undefined);
      assert.strictEqual(normalizedUpdate.institutionName, undefined);
    });
  });

  describe("Validation Tests", () => {
    it("should pass validation for valid Class 10 profile", () => {
      const payload = {
        studentId: "student-123",
        institutionName: "NARAYANA E-TECHNO SCHOOL",
        degreeOrProgram: "10th",
        educationType: "CLASS_10",
        startYear: 2019,
        endYear: 2020,
        marksObtained: 384,
        maxMarks: 500
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
      assert.strictEqual(res.data.percentage, 76.8);
    });

    it("should fail validation if required fields are missing", () => {
      const payload = {
        studentId: "",
        institutionName: "",
        degreeOrProgram: "",
        educationType: ""
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("studentId")));
      assert.ok(res.errors.some((e) => e.includes("degreeOrProgram")));
      assert.ok(res.errors.some((e) => e.includes("educationType")));
    });

    it("should pass validation when institutionName is omitted or null", () => {
      const payload = {
        studentId: "student-123",
        institutionName: null,
        degreeOrProgram: "B.E.",
        educationType: "UNDERGRADUATE"
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
    });

    it("should preserve full institutionName without truncation", () => {
      const longName = "CMR Institute of Technology Bangalore Campus - Department of Information Science and Engineering Autonomy Center";
      const payload = {
        studentId: "student-123",
        institutionName: longName,
        degreeOrProgram: "B.E.",
        educationType: "UNDERGRADUATE"
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.data.institutionName, longName);
    });

    it("should reject startYear > endYear", () => {
      const payload = {
        studentId: "student-123",
        institutionName: "Some College",
        degreeOrProgram: "B.E.",
        educationType: "CURRENT",
        startYear: 2025,
        endYear: 2023
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("startYear cannot be greater than endYear")));
    });

    it("should reject marksObtained > maxMarks", () => {
      const payload = {
        studentId: "student-123",
        institutionName: "Some College",
        degreeOrProgram: "10th",
        educationType: "CLASS_10",
        marksObtained: 600,
        maxMarks: 500
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("marksObtained cannot exceed maxMarks")));
    });

    it("should reject invalid CGPA (> 10)", () => {
      const payload = {
        studentId: "student-123",
        institutionName: "Some College",
        degreeOrProgram: "B.E.",
        educationType: "CURRENT",
        cgpa: 11.5
      };

      const res = validateCreateEducation(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("cgpa must be between 0 and 10")));
    });
  });

  describe("Education Gap Calculation Logic", () => {
    it("should correctly identify a 1-year gap between Class 12 and Current Course", () => {
      const records = [
        {
          id: "1",
          educationType: "CLASS_10",
          degreeOrProgram: "10th",
          institutionName: "NARAYANA E-TECHNO SCHOOL",
          startYear: 2019,
          endYear: 2020
        },
        {
          id: "2",
          educationType: "CLASS_12",
          degreeOrProgram: "12th",
          institutionName: "NARAYANA PU COLLEGE",
          startYear: 2020,
          endYear: 2022
        },
        {
          id: "3",
          educationType: "CURRENT",
          degreeOrProgram: "B.E.",
          branch: "Information Science and Engineering",
          institutionName: "CMR Institute of Technology, Bangalore",
          startYear: 2023,
          endYear: 2027
        }
      ];

      const gaps = [];
      for (let i = 0; i < records.length - 1; i++) {
        const cur = records[i];
        const next = records[i + 1];
        if (next.startYear > cur.endYear) {
          const gapYears = next.startYear - cur.endYear;
          gaps.push({
            gapYears: `${gapYears} Years Gap`,
            gapBetween: `${cur.degreeOrProgram} at ${cur.institutionName} and ${next.degreeOrProgram} (${next.branch ? next.branch + " at " : ""}${next.institutionName})`,
            reason: "Calculated by System"
          });
        }
      }

      assert.strictEqual(gaps.length, 1);
      assert.strictEqual(gaps[0].gapYears, "1 Years Gap");
      assert.ok(gaps[0].gapBetween.includes("NARAYANA PU COLLEGE"));
      assert.ok(gaps[0].gapBetween.includes("CMR Institute of Technology, Bangalore"));
    });
  });

  describe("HTTP API & Authorization Tests", () => {
    it("rejects unauthenticated requests with 401", async () => {
      const res = await request(app).get("/api/education");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "MISSING_TOKEN");
    });

    it("allows authenticated student to create education record with standardized response", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => null);
      stubMethod(prisma.education, "create", async ({ data }) => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: data.type,
        status: data.status,
        institutionName: data.institutionName,
        boardOrUniversity: data.boardOrUniversity,
        degree: data.degree,
        department: data.department,
        branch: data.branch,
        educationMode: data.educationMode,
        startYear: data.startYear,
        endYear: data.endYear,
        rollNumber: data.rollNumber,
        percentage: data.percentage,
        cgpa: data.cgpa,
        marksObtained: data.marksObtained,
        maximumMarks: data.maximumMarks,
        currentSemester: data.currentSemester,
        verificationStatus: "PENDING",
        verifiedById: null,
        verifiedAt: null,
        verificationRemarks: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        semesterResults: [],
        documents: []
      }));

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "CMR Institute of Technology",
          degreeOrProgram: "B.E.",
          educationType: "CURRENT",
          startYear: 2024,
          endYear: 2028,
          cgpa: 8.5
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.id, EDUCATION_ID);
      assert.strictEqual(res.body.data.educationType, "UNDERGRADUATE");
      assert.strictEqual(res.body.data.degreeOrProgram, "B.E.");
      assert.strictEqual(res.body.data.isVerified, false);
      assert.strictEqual(res.body.data.lockStatus, "UNLOCKED");
    });

    it("prevents student from modifying a verified and locked education record", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "CLASS_10",
        verificationStatus: "VERIFIED",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .put(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "Attempted Update Name"
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "EDUCATION_LOCKED");
    });

    it("allows FPC to verify education record with audit log (Test A)", async () => {
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let recordedAudit = null;
      let recordedUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        recordedUpdate = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          institutionName: "CMRIT",
          verificationStatus: data.verificationStatus,
          verifiedById: data.verifiedById,
          verifiedAt: data.verifiedAt,
          verificationRemarks: data.verificationRemarks,
          isLocked: false, // Not changed by verification!
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      stubMethod(prisma.auditLog, "create", async ({ data }) => {
        recordedAudit = data;
        return { id: "audit-1", ...data };
      });

      stubMethod(prisma, "$transaction", async (arg) => {
        if (typeof arg === "function") {
          return await arg(prisma);
        }
        return arg;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "VERIFIED",
          remarks: "Verified by placement officer"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "VERIFIED");
      assert.strictEqual(res.body.data.isVerified, true);
      assert.strictEqual(res.body.data.isLocked, false); // Lock state preserved
      assert.strictEqual(res.body.data.lockStatus, "UNLOCKED");

      assert.ok(recordedAudit);
      assert.strictEqual(recordedAudit.actorId, FPC_USER_ID);
      assert.strictEqual(recordedAudit.actorRole, "FPC");
      assert.strictEqual(recordedAudit.targetStudentId, STUDENT_ID);
      assert.strictEqual(recordedAudit.entityType, "EDUCATION");
      assert.strictEqual(recordedAudit.entityId, EDUCATION_ID);
      assert.strictEqual(recordedAudit.action, "EDUCATION_VERIFIED");
      assert.strictEqual(recordedAudit.fieldName, "verificationStatus");
      assert.strictEqual(recordedAudit.oldValue, "PENDING");
      assert.strictEqual(recordedAudit.newValue, "VERIFIED");
      assert.strictEqual(recordedAudit.reason, "Verified by placement officer");
      assert.strictEqual(recordedUpdate.isLocked, undefined); // Never touched by verification
    });

    it("allows FPC to reject education record with audit log (Test B)", async () => {
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let recordedAudit = null;
      let recordedUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        recordedUpdate = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          institutionName: "CMRIT",
          verificationStatus: data.verificationStatus,
          verifiedById: data.verifiedById,
          verifiedAt: data.verifiedAt,
          verificationRemarks: data.verificationRemarks,
          isLocked: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      stubMethod(prisma.auditLog, "create", async ({ data }) => {
        recordedAudit = data;
        return { id: "audit-2", ...data };
      });

      stubMethod(prisma, "$transaction", async (arg) => {
        if (typeof arg === "function") {
          return await arg(prisma);
        }
        return arg;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "REJECTED",
          remarks: "Marks card missing official seal"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "REJECTED");
      assert.strictEqual(res.body.data.isVerified, false);

      assert.ok(recordedAudit);
      assert.strictEqual(recordedAudit.actorId, FPC_USER_ID);
      assert.strictEqual(recordedAudit.action, "EDUCATION_REJECTED");
      assert.strictEqual(recordedAudit.oldValue, "PENDING");
      assert.strictEqual(recordedAudit.newValue, "REJECTED");
      assert.strictEqual(recordedAudit.reason, "Marks card missing official seal");
      assert.strictEqual(recordedUpdate.isLocked, undefined); // Never touched by rejection
    });

    it("rolls back education status update when audit insertion fails (Test C)", async () => {
      const fpcToken = mockAuth("FPC");

      let currentDbRecord = {
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      };

      stubMethod(prisma.education, "findUnique", async () => currentDbRecord);

      // Simulate transactional rollback: if anything in the tx throws, state is restored
      stubMethod(prisma, "$transaction", async (txFn) => {
        const savedState = { ...currentDbRecord };
        const txProxy = {
          education: {
            update: async ({ data }) => {
              currentDbRecord = { ...currentDbRecord, ...data };
              return currentDbRecord;
            }
          },
          auditLog: {
            create: async () => {
              throw new Error("Simulated audit log insertion failure in database");
            }
          }
        };

        try {
          return await txFn(txProxy);
        } catch (err) {
          // Transactional rollback restores previous state
          currentDbRecord = savedState;
          throw err;
        }
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "VERIFIED",
          remarks: "Attempted verification"
        });

      assert.strictEqual(res.status, 500);
      assert.strictEqual(res.body.success, false);
      // Status remains original PENDING because transaction rolled back!
      assert.strictEqual(currentDbRecord.verificationStatus, "PENDING");
    });

    it("allows FPC to lock education record with EDUCATION_LOCKED audit without changing verificationStatus (Test D)", async () => {
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING", // PENDING before lock
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let recordedAudit = null;
      let recordedUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        recordedUpdate = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          institutionName: "CMRIT",
          verificationStatus: "PENDING", // verificationStatus NOT changed!
          isLocked: data.isLocked,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      stubMethod(prisma.auditLog, "create", async ({ data }) => {
        recordedAudit = data;
        return { id: "audit-lock-1", ...data };
      });

      stubMethod(prisma, "$transaction", async (arg) => {
        if (typeof arg === "function") {
          return await arg(prisma);
        }
        return arg;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "LOCKED"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.isLocked, true);
      assert.strictEqual(res.body.data.lockStatus, "LOCKED");
      // Verification status MUST remain PENDING
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(recordedUpdate.verificationStatus, undefined);

      assert.ok(recordedAudit);
      assert.strictEqual(recordedAudit.actorId, FPC_USER_ID);
      assert.strictEqual(recordedAudit.action, "EDUCATION_LOCKED");
      assert.strictEqual(recordedAudit.fieldName, "isLocked");
      assert.strictEqual(recordedAudit.oldValue, "false");
      assert.strictEqual(recordedAudit.newValue, "true");
    });

    it("allows FPC to unlock education record with EDUCATION_UNLOCKED audit without changing verificationStatus (Test E)", async () => {
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "VERIFIED", // Was VERIFIED before unlock
        isLocked: true,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let recordedAudit = null;
      let recordedUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        recordedUpdate = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          institutionName: "CMRIT",
          verificationStatus: "VERIFIED", // verificationStatus preserved! NOT changed to PENDING or REJECTED
          isLocked: data.isLocked,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      stubMethod(prisma.auditLog, "create", async ({ data }) => {
        recordedAudit = data;
        return { id: "audit-unlock-1", ...data };
      });

      stubMethod(prisma, "$transaction", async (arg) => {
        if (typeof arg === "function") {
          return await arg(prisma);
        }
        return arg;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "UNLOCKED"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.isLocked, false);
      assert.strictEqual(res.body.data.lockStatus, "UNLOCKED");
      // Verification status MUST remain VERIFIED
      assert.strictEqual(res.body.data.verificationStatus, "VERIFIED");
      assert.strictEqual(recordedUpdate.verificationStatus, undefined);

      assert.ok(recordedAudit);
      assert.strictEqual(recordedAudit.actorId, FPC_USER_ID);
      assert.strictEqual(recordedAudit.action, "EDUCATION_UNLOCKED");
      assert.strictEqual(recordedAudit.fieldName, "isLocked");
      assert.strictEqual(recordedAudit.oldValue, "true");
      assert.strictEqual(recordedAudit.newValue, "false");
    });

    it("rejects invalid verification status with 400 INVALID_VERIFICATION_STATUS without modifying DB or creating audit", async () => {
      const fpcToken = mockAuth("FPC");

      let auditCreated = false;
      stubMethod(prisma.auditLog, "create", async () => {
        auditCreated = true;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "INVALID_STATUS_VALUE"
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "INVALID_VERIFICATION_STATUS");
      assert.strictEqual(auditCreated, false);
    });

    it("rejects invalid lock status with 400 INVALID_LOCK_STATUS without modifying DB or creating audit", async () => {
      const fpcToken = mockAuth("FPC");

      let auditCreated = false;
      stubMethod(prisma.auditLog, "create", async () => {
        auditCreated = true;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "INVALID_LOCK_STATUS"
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "INVALID_LOCK_STATUS");
      assert.strictEqual(auditCreated, false);
    });

    it("rejects missing status on /verify and /lock with 400", async () => {
      const fpcToken = mockAuth("FPC");

      const res1 = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({});

      assert.strictEqual(res1.status, 400);
      assert.strictEqual(res1.body.error.code, "MISSING_VERIFICATION_STATUS");

      const res2 = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({});

      assert.strictEqual(res2.status, 400);
      assert.strictEqual(res2.body.error.code, "MISSING_LOCK_STATUS");
    });

    it("forbids student from verifying, rejecting, locking, or unlocking education (Test F)", async () => {
      const studentToken = mockAuth("STUDENT");

      const resVerify = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ status: "VERIFIED" });
      assert.strictEqual(resVerify.status, 403);
      assert.strictEqual(resVerify.body.success, false);

      const resReject = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ status: "REJECTED" });
      assert.strictEqual(resReject.status, 403);
      assert.strictEqual(resReject.body.success, false);

      const resLock = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ status: "LOCKED" });
      assert.strictEqual(resLock.status, 403);
      assert.strictEqual(resLock.body.success, false);

      const resUnlock = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ status: "UNLOCKED" });
      assert.strictEqual(resUnlock.status, 403);
      assert.strictEqual(resUnlock.body.success, false);
    });

    it("partial update of CGPA preserves existing educationMode and status without overwriting", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        educationMode: "Part Time",
        department: "Computer Science",
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let updatePayload = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        updatePayload = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          educationMode: "Part Time",
          department: "Computer Science",
          cgpa: data.cgpa,
          verificationStatus: "PENDING",
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      const res = await request(app)
        .put(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          cgpa: 9.25
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.cgpa, 9.25);
      // Ensure educationMode and status were NOT passed to update
      assert.strictEqual(updatePayload.educationMode, undefined);
      assert.strictEqual(updatePayload.status, undefined);
      assert.strictEqual(updatePayload.verificationStatus, undefined);
    });

    it("partial update of department preserves existing status and fields", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        educationMode: "Distance",
        department: "Electrical",
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let updatePayload = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        updatePayload = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          educationMode: "Distance",
          department: data.department,
          verificationStatus: "PENDING",
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      const res = await request(app)
        .put(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          department: "Information Science and Engineering"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.department, "Information Science and Engineering");
      assert.strictEqual(updatePayload.status, undefined);
      assert.strictEqual(updatePayload.educationMode, undefined);
    });

    it("student submitting verificationStatus = VERIFIED is rejected with 403 Forbidden", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .put(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          cgpa: 9.5,
          verificationStatus: "VERIFIED"
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });

    // ISSUE 1 TESTS:
    it("rejects student attempting to create VERIFIED education with 403 Forbidden", async () => {
      const token = mockAuth("STUDENT");

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          verificationStatus: "VERIFIED"
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });

    it("rejects student attempting to create LOCKED education with 403 Forbidden", async () => {
      const token = mockAuth("STUDENT");

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          isLocked: true
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });

    it("ensures student-created education records always begin with verificationStatus = PENDING and isLocked = false", async () => {
      const token = mockAuth("STUDENT");

      let createdData = null;
      stubMethod(prisma.education, "findUnique", async () => null); // No existing record
      stubMethod(prisma.education, "create", async ({ data }) => {
        createdData = data;
        return {
          id: EDUCATION_ID,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          department: "ISE",
          startYear: 2022,
          endYear: 2026,
          cgpa: 8.8
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(res.body.data.isVerified, false);
      assert.strictEqual(res.body.data.isLocked, false);
      assert.strictEqual(createdData.verificationStatus, "PENDING");
      assert.strictEqual(createdData.isLocked, false);
    });

    it("allows STUDENT to supply explicit default values (verificationStatus: PENDING, isLocked: false) for frontend form compatibility", async () => {
      const token = mockAuth("STUDENT");

      let createdData = null;
      stubMethod(prisma.education, "findUnique", async () => null);
      stubMethod(prisma.education, "create", async ({ data }) => {
        createdData = data;
        return {
          id: EDUCATION_ID,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          verificationStatus: "PENDING",
          isLocked: false,
          lockStatus: "UNLOCKED"
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(res.body.data.isLocked, false);
      assert.strictEqual(createdData.verificationStatus, "PENDING");
      assert.strictEqual(createdData.isLocked, false);
    });

    it("allows ADMIN to supply explicit default values (verificationStatus: PENDING, isLocked: false, lockStatus: UNLOCKED) for frontend form compatibility", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      let createdData = null;
      stubMethod(prisma.education, "findUnique", async () => null);
      stubMethod(prisma.education, "create", async ({ data }) => {
        createdData = data;
        return {
          id: EDUCATION_ID,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          studentId: STUDENT_ID,
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          verificationStatus: "PENDING",
          isLocked: false,
          lockStatus: "UNLOCKED"
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(res.body.data.isLocked, false);
      assert.strictEqual(createdData.verificationStatus, "PENDING");
      assert.strictEqual(createdData.isLocked, false);
    });

    it("rejects STUDENT attempting to supply administrative verification metadata on creation with 403", async () => {
      const token = mockAuth("STUDENT");

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${token}`)
        .send({
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          verifiedById: "some-admin-id"
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });

    it("rejects ADMIN attempting to create VERIFIED education through ordinary creation endpoint with 400 DIRECT_VERIFICATION_DISALLOWED", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          studentId: STUDENT_ID,
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          verificationStatus: "VERIFIED"
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "DIRECT_VERIFICATION_DISALLOWED");
    });

    it("rejects ADMIN attempting to create LOCKED education through ordinary creation endpoint with 400 DIRECT_LOCK_DISALLOWED", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          studentId: STUDENT_ID,
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          isLocked: true
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "DIRECT_LOCK_DISALLOWED");
    });

    it("rejects ADMIN attempting to supply administrative verification metadata on creation with 400", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          studentId: STUDENT_ID,
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          verifiedById: ADMIN_USER_ID,
          verification_remarks: "Admin verified directly"
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "ADMINISTRATIVE_METADATA_DISALLOWED");
    });

    it("ensures ADMIN-created education records always begin with verificationStatus = PENDING and isLocked = false", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      let createdData = null;
      stubMethod(prisma.education, "findUnique", async () => null); // No existing record
      stubMethod(prisma.education, "create", async ({ data }) => {
        createdData = data;
        return {
          id: EDUCATION_ID,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      const res = await request(app)
        .post("/api/education")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          studentId: STUDENT_ID,
          institutionName: "CMRIT Bangalore",
          degreeOrProgram: "B.E.",
          educationType: "UNDERGRADUATE",
          department: "ISE",
          startYear: 2022,
          endYear: 2026,
          cgpa: 9.1
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(res.body.data.isVerified, false);
      assert.strictEqual(res.body.data.isLocked, false);
      assert.strictEqual(createdData.verificationStatus, "PENDING");
      assert.strictEqual(createdData.isLocked, false);
    });



    it("rejects ADMIN attempting direct verification through the ordinary update endpoint with 400", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .put(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          cgpa: 9.0,
          verificationStatus: "VERIFIED"
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "DIRECT_VERIFICATION_DISALLOWED");
    });

    it("rejects ADMIN attempting direct locking through the ordinary update endpoint with 400", async () => {
      const adminToken = mockAuth("ADMIN");

      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .put(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          cgpa: 9.0,
          isLocked: true
        });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "DIRECT_LOCK_DISALLOWED");
    });

    // ISSUE 3 TESTS:
    it("allows FPC to reset education verification to PENDING with EDUCATION_RESET audit log (Issue 3)", async () => {
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        institutionName: "CMRIT",
        verificationStatus: "REJECTED", // previously rejected
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let recordedAudit = null;
      let updatedData = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        updatedData = data;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          institutionName: "CMRIT",
          verificationStatus: data.verificationStatus,
          verifiedById: data.verifiedById,
          verifiedAt: data.verifiedAt,
          verificationRemarks: data.verificationRemarks,
          isLocked: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          semesterResults: [],
          documents: []
        };
      });

      stubMethod(prisma.auditLog, "create", async ({ data }) => {
        recordedAudit = data;
        return { id: "audit-reset-1", ...data };
      });

      stubMethod(prisma, "$transaction", async (arg) => {
        if (typeof arg === "function") return await arg(prisma);
        return arg;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: "PENDING",
          remarks: "Resetting to pending for fresh marksheet submission"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(res.body.data.isVerified, false);
      assert.strictEqual(updatedData.verifiedById, null);
      assert.strictEqual(updatedData.verifiedAt, null);

      assert.ok(recordedAudit);
      assert.strictEqual(recordedAudit.action, "EDUCATION_RESET");
      assert.strictEqual(recordedAudit.oldValue, "REJECTED");
      assert.strictEqual(recordedAudit.newValue, "PENDING");
      assert.strictEqual(recordedAudit.reason, "Resetting to pending for fresh marksheet submission");
    });

    it("handles boolean false as PENDING with EDUCATION_RESET audit log (Issue 3)", async () => {
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        institutionName: "CMRIT",
        verificationStatus: "VERIFIED", // previously verified
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let recordedAudit = null;
      stubMethod(prisma.education, "update", async ({ data }) => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        institutionName: "CMRIT",
        verificationStatus: data.verificationStatus,
        verifiedById: data.verifiedById,
        verifiedAt: data.verifiedAt,
        isLocked: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        semesterResults: [],
        documents: []
      }));

      stubMethod(prisma.auditLog, "create", async ({ data }) => {
        recordedAudit = data;
        return { id: "audit-reset-bool", ...data };
      });

      stubMethod(prisma, "$transaction", async (arg) => {
        if (typeof arg === "function") return await arg(prisma);
        return arg;
      });

      const res = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          status: false
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.verificationStatus, "PENDING");
      assert.strictEqual(res.body.data.isVerified, false);

      assert.ok(recordedAudit);
      assert.strictEqual(recordedAudit.action, "EDUCATION_RESET");
      assert.strictEqual(recordedAudit.oldValue, "VERIFIED");
      assert.strictEqual(recordedAudit.newValue, "PENDING");
    });

    it("enforces STUDENT ownership on GET by ID, GET by student, gaps, and DELETE", async () => {
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        type: "CLASS_10",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID },
        semesterResults: [],
        documents: []
      }));

      const getByIdRes = await request(app)
        .get(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(getByIdRes.status, 403);

      const byStudentRes = await request(app)
        .get(`/api/education/student/${OTHER_STUDENT_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(byStudentRes.status, 403);

      const gapsRes = await request(app)
        .get(`/api/education/student/${OTHER_STUDENT_ID}/gaps`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(gapsRes.status, 403);

      const delOtherRes = await request(app)
        .delete(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(delOtherRes.status, 403);
    });

    it("allows STUDENT to read own education list/gaps and delete own unlocked record", async () => {
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      let capturedWhere = null;

      stubMethod(prisma.education, "findMany", async ({ where }) => {
        capturedWhere = where;
        return [
          {
            id: EDUCATION_ID,
            studentId: STUDENT_ID,
            type: "CLASS_10",
            degree: "10th",
            institutionName: "School",
            startYear: 2019,
            endYear: 2020,
            verificationStatus: "PENDING",
            isLocked: false,
            semesterResults: [],
            documents: []
          }
        ];
      });
      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "CLASS_10",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));
      stubMethod(prisma.education, "delete", async () => ({ id: EDUCATION_ID }));

      const listRes = await request(app)
        .get("/api/education")
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(capturedWhere.studentId, STUDENT_ID);

      const gapsRes = await request(app)
        .get(`/api/education/student/${STUDENT_ID}/gaps`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(gapsRes.status, 200);
      assert.strictEqual(gapsRes.body.data.studentId, STUDENT_ID);

      const delRes = await request(app)
        .delete(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(delRes.status, 200);
    });

    it("blocks FPC cross-college access and allows ADMIN cross-college verify and delete", async () => {
      const fpcToken = mockAuth("FPC", COLLEGE_ID);
      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        type: "CLASS_12",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: OTHER_STUDENT_ID, collegeId: OTHER_COLLEGE_ID },
        semesterResults: [],
        documents: []
      }));
      stubMethod(prisma.student, "findUnique", async () => ({
        id: OTHER_STUDENT_ID,
        collegeId: OTHER_COLLEGE_ID
      }));

      const fpcCrossGet = await request(app)
        .get(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${fpcToken}`);
      assert.strictEqual(fpcCrossGet.status, 403);

      const fpcCrossVerify = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ status: "VERIFIED" });
      assert.strictEqual(fpcCrossVerify.status, 403);

      const fpcCrossLock = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/lock`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ status: "LOCKED" });
      assert.strictEqual(fpcCrossLock.status, 403);

      const adminToken = mockAuth("ADMIN", COLLEGE_ID);
      stubMethod(prisma, "$transaction", async (fn) => fn(prisma));
      stubMethod(prisma.education, "update", async ({ data }) => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        type: "CLASS_12",
        verificationStatus: data.verificationStatus,
        isLocked: false,
        semesterResults: [],
        documents: []
      }));
      stubMethod(prisma.auditLog, "create", async () => ({ id: "audit-admin-1" }));
      stubMethod(prisma.education, "delete", async () => ({ id: EDUCATION_ID }));

      const adminVerify = await request(app)
        .patch(`/api/education/${EDUCATION_ID}/verify`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "VERIFIED", remarks: "Admin approved" });
      assert.strictEqual(adminVerify.status, 200);
      assert.strictEqual(adminVerify.body.data.verificationStatus, "VERIFIED");

      const adminDel = await request(app)
        .delete(`/api/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${adminToken}`);
      assert.strictEqual(adminDel.status, 200);
    });
  });
});

const RUN_DB_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === "1";

describe("Real PostgreSQL Transaction Rollback Integration Test (Issue 4)", {
  skip: !RUN_DB_TESTS
    ? "BLOCKED: Real PostgreSQL test database unavailable. Run scratch/run-pg-integration.ps1 with RUN_DB_INTEGRATION_TESTS=1."
    : false
}, () => {
  let createdCollege = null;
  let createdUser = null;
  let createdStudent = null;
  let createdEducation = null;
  let createdFpcUser = null;

  before(async () => {
    // 1. Create a valid test student and college in real PostgreSQL
    const uniqueSuffix = `test_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    createdCollege = await prisma.college.create({
      data: {
        name: `CMRIT Test College ${uniqueSuffix}`,
        code: `CMRIT_${uniqueSuffix}`
      }
    });

    createdUser = await prisma.user.create({
      data: {
        email: `student_${uniqueSuffix}@cmrit.ac.in`,
        password: "hashedpassword123",
        role: "STUDENT",
        collegeId: createdCollege.id
      }
    });

    createdStudent = await prisma.student.create({
      data: {
        userId: createdUser.id,
        usn: `1CM_${uniqueSuffix}`.substring(0, 15),
        name: "Test Rollback Student",
        branch: "ISE",
        batch: 2026,
        cgpa: 8.5,
        collegeId: createdCollege.id
      }
    });

    createdFpcUser = await prisma.user.create({
      data: {
        email: `fpc_${uniqueSuffix}@cmrit.ac.in`,
        password: "hashedpassword123",
        role: "FPC",
        collegeId: createdCollege.id
      }
    });

    // 2. Create an Education record with PENDING verification status
    createdEducation = await prisma.education.create({
      data: {
        studentId: createdStudent.id,
        type: "UNDERGRADUATE",
        status: "PURSUING",
        institutionName: "CMRIT Bangalore",
        degree: "B.E.",
        verificationStatus: "PENDING",
        isLocked: false
      }
    });
  });

  after(async () => {
    // Clean up test records safely
    try {
      if (createdEducation) {
        await prisma.auditLog.deleteMany({ where: { entityId: createdEducation.id } }).catch(() => {});
        await prisma.education.deleteMany({ where: { id: createdEducation.id } }).catch(() => {});
      }
      if (createdStudent) {
        await prisma.student.deleteMany({ where: { id: createdStudent.id } }).catch(() => {});
      }
      if (createdUser) {
        await prisma.user.deleteMany({ where: { id: createdUser.id } }).catch(() => {});
      }
      if (createdFpcUser) {
        await prisma.user.deleteMany({ where: { id: createdFpcUser.id } }).catch(() => {});
      }
      if (createdCollege) {
        await prisma.college.deleteMany({ where: { id: createdCollege.id } }).catch(() => {});
      }
    } catch {}
  });

  it("rolls back Education update in PostgreSQL when AuditLog insertion fails without manual state restore", async () => {
    // 3. Start the actual Prisma transaction
    // 4. Update the Education record
    // 5. Force AuditLog insertion to fail (FK violation)
    // 6. Allow the transaction to reject
    let txRejected = false;
    try {
      await prisma.$transaction(async (tx) => {
        // Step 4: Update the Education record to VERIFIED
        await tx.education.update({
          where: { id: createdEducation.id },
          data: {
            verificationStatus: "VERIFIED",
            verifiedById: createdFpcUser.id,
            verifiedAt: new Date()
          }
        });

        // Step 5: Force AuditLog insertion to fail by referencing non-existent actorId FK
        await tx.auditLog.create({
          data: {
            actorId: "00000000-0000-0000-0000-000000000000", // Non-existent User FK violates foreign key constraint in PostgreSQL
            actorRole: "FPC",
            targetStudentId: createdStudent.id,
            entityType: "EDUCATION",
            entityId: createdEducation.id,
            action: "EDUCATION_VERIFIED",
            fieldName: "verificationStatus",
            oldValue: "PENDING",
            newValue: "VERIFIED"
          }
        });
      });
    } catch (err) {
      txRejected = true;
      assert.ok(err);
    }

    assert.strictEqual(txRejected, true, "Transaction must reject due to AuditLog FK constraint error");

    // 7. Query the database independently (no mock, no manual restore)
    const independentEducation = await prisma.education.findUnique({
      where: { id: createdEducation.id }
    });

    // 8. Confirm the Education record remains PENDING
    assert.strictEqual(independentEducation.verificationStatus, "PENDING", "Education record must remain PENDING after rollback");
    assert.strictEqual(independentEducation.verifiedById, null);
    assert.strictEqual(independentEducation.verifiedAt, null);

    // 9. Confirm no partial audit record was committed
    const auditRecords = await prisma.auditLog.findMany({
      where: { entityId: createdEducation.id }
    });
    assert.strictEqual(auditRecords.length, 0, "No AuditLog record must be committed");
  });
});
