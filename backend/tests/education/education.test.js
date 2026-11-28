const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");

const prisma = require("../../src/config/prisma");
const educationService = require("../../src/modules/education/education.service");
const educationController = require("../../src/modules/education/education.controller");
const {
  normalizeEducationType,
  normalizeVerificationStatus,
  normalizeLockStatus,
  normalizeEducationCreateInput,
  normalizeEducationUpdateInput,
  validateCreateEducation,
  validateUpdateEducation,
  VALID_EDUCATION_TYPES
} = require("../../src/modules/education/education.validation");

// Helper to mock Express req and res objects
function mockReqRes(reqOptions = {}) {
  const req = {
    params: {},
    query: {},
    body: {},
    headers: {},
    user: null,
    ...reqOptions
  };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
  return { req, res };
}

// Stub management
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
      assert.strictEqual(normalizeVerificationStatus("PENDING"), "PENDING");
      assert.strictEqual(normalizeVerificationStatus("REJECTED"), "REJECTED");

      assert.strictEqual(normalizeLockStatus(true), "LOCKED");
      assert.strictEqual(normalizeLockStatus(false), "UNLOCKED");
      assert.strictEqual(normalizeLockStatus("locked"), "LOCKED");
      assert.strictEqual(normalizeLockStatus("UNLOCKED"), "UNLOCKED");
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

      const normalized = normalizeEducationCreateInput(input);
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

      const normalized = normalizeEducationCreateInput(input);
      assert.strictEqual(normalized.institutionalRollNo, "1CR23IS058");
      assert.strictEqual(normalized.currentSemester, "7th");
      assert.strictEqual(normalized.passoutBatch, 2027);
      assert.strictEqual(normalized.percentage, 88.3);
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

  describe("Scenario 1: Create education record with valid data (201)", () => {
    it("should create education record and return 201 with system defaults applied", async () => {
      const mockCreated = {
        id: "edu-uuid-1",
        studentId: "student-123",
        institutionName: "CMR Institute of Technology",
        degreeOrProgram: "B.E.",
        educationType: "CURRENT",
        studyMode: "Full Time",
        verificationStatus: "PENDING",
        lockStatus: "UNLOCKED",
        semesterResults: [],
        documents: []
      };

      stubMethod(prisma.education, "create", async ({ data }) => {
        return { id: "edu-uuid-1", ...data, semesterResults: [], documents: [] };
      });

      const { req, res } = mockReqRes({
        body: {
          studentId: "student-123",
          institutionName: "CMR Institute of Technology",
          degreeOrProgram: "B.E.",
          educationType: "CURRENT"
        }
      });

      await educationController.createEducation(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.id, "edu-uuid-1");
      assert.strictEqual(res.body.verificationStatus, "PENDING");
      assert.strictEqual(res.body.lockStatus, "UNLOCKED");
      assert.strictEqual(res.body.studyMode, "Full Time");
    });
  });

  describe("Scenario 2: Update education record without affecting verificationStatus or lockStatus", () => {
    it("should only normalize explicitly supplied fields in PUT request without resetting omitted ones", () => {
      const updatePayload = {
        institutionName: "New Institution Name"
      };

      const normalized = normalizeEducationUpdateInput(updatePayload);
      assert.strictEqual(normalized.institutionName, "New Institution Name");
      assert.strictEqual(normalized.verificationStatus, undefined);
      assert.strictEqual(normalized.lockStatus, undefined);
      assert.strictEqual(normalized.studyMode, undefined);
    });

    it("should update record via controller/service preserving existing verification and lock statuses", async () => {
      let passedUpdatePayload = null;
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-uuid-1",
        institutionName: "Old Name",
        verificationStatus: "VERIFIED",
        lockStatus: "UNLOCKED"
      }));

      stubMethod(prisma.education, "update", async ({ data }) => {
        passedUpdatePayload = data;
        return {
          id: "edu-uuid-1",
          institutionName: data.institutionName,
          verificationStatus: "VERIFIED",
          lockStatus: "UNLOCKED",
          semesterResults: [],
          documents: []
        };
      });

      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: {
          institutionName: "New Institution Name"
        }
      });

      await educationController.updateEducation(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(passedUpdatePayload.institutionName, "New Institution Name");
      assert.strictEqual(passedUpdatePayload.verificationStatus, undefined);
      assert.strictEqual(passedUpdatePayload.lockStatus, undefined);
      assert.strictEqual(res.body.verificationStatus, "VERIFIED");
      assert.strictEqual(res.body.lockStatus, "UNLOCKED");
    });
  });

  describe("Scenario 3: Reject invalid lockStatus with 400", () => {
    it("should return null for invalid lock status in normalizeLockStatus without silent defaulting", () => {
      assert.strictEqual(normalizeLockStatus("INVALID_STATUS"), null);
      assert.strictEqual(normalizeLockStatus("UNKNOWN"), null);
      assert.strictEqual(normalizeLockStatus("123"), null);
    });

    it("should fail validation when invalid lockStatus is passed in update payload", () => {
      const res = validateUpdateEducation({
        lockStatus: "INVALID_LOCK_VALUE"
      });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("lockStatus must be one of: LOCKED, UNLOCKED")));
    });

    it("should return 400 from lockEducation controller endpoint on invalid lockStatus", async () => {
      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { status: "INVALID_LOCK" }
      });

      await educationController.lockEducation(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.ok(res.body.message.includes("lockStatus must be one of"));
    });
  });

  describe("Scenario 4: Reject invalid verificationStatus with 400", () => {
    it("should return null for invalid verification status in normalizeVerificationStatus without silent defaulting", () => {
      assert.strictEqual(normalizeVerificationStatus("APPROVED"), null);
      assert.strictEqual(normalizeVerificationStatus("ACCEPTED"), null);
      assert.strictEqual(normalizeVerificationStatus("INVALID"), null);
    });

    it("should fail validation when invalid verificationStatus is passed in update payload", () => {
      const res = validateUpdateEducation({
        verificationStatus: "APPROVED"
      });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("verificationStatus must be one of: PENDING, VERIFIED, REJECTED")));
    });

    it("should return 400 from verifyEducation controller endpoint on invalid verificationStatus", async () => {
      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { status: "APPROVED" }
      });

      await educationController.verifyEducation(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.ok(res.body.message.includes("verificationStatus must be one of"));
    });
  });

  describe("Scenario 5: Prevent unauthorized lock updates (STUDENT -> 403)", () => {
    it("should return 403 when a student calls lockEducation endpoint", async () => {
      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { status: "LOCKED" },
        user: { id: "user-1", role: "STUDENT" }
      });

      await educationController.lockEducation(req, res);
      assert.strictEqual(res.statusCode, 403);
      assert.ok(res.body.message.includes("Students are not authorized"));
    });

    it("should return 403 when a student tries to modify lockStatus in updateEducation endpoint", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-uuid-1",
        lockStatus: "UNLOCKED"
      }));

      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { lockStatus: "LOCKED" },
        user: { id: "user-1", role: "STUDENT" }
      });

      await educationController.updateEducation(req, res);
      assert.strictEqual(res.statusCode, 403);
      assert.ok(res.body.message.includes("Students are not authorized to modify verificationStatus or lockStatus"));
    });
  });

  describe("Scenario 6: Prevent unauthorized verification updates (STUDENT -> 403)", () => {
    it("should return 403 when a student calls verifyEducation endpoint", async () => {
      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { status: "VERIFIED" },
        user: { id: "user-1", role: "STUDENT" }
      });

      await educationController.verifyEducation(req, res);
      assert.strictEqual(res.statusCode, 403);
      assert.ok(res.body.message.includes("Students are not authorized"));
    });

    it("should return 403 when a student tries to modify verificationStatus in updateEducation endpoint", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-uuid-1",
        lockStatus: "UNLOCKED"
      }));

      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { verificationStatus: "VERIFIED" },
        user: { id: "user-1", role: "STUDENT" }
      });

      await educationController.updateEducation(req, res);
      assert.strictEqual(res.statusCode, 403);
      assert.ok(res.body.message.includes("Students are not authorized to modify verificationStatus or lockStatus"));
    });
  });

  describe("Scenario 7: Allow FPC or ADMIN to verify and lock education records (200)", () => {
    it("should allow ADMIN to verify education record with 200 OK", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-uuid-1",
        verificationStatus: "PENDING"
      }));

      stubMethod(prisma.education, "update", async ({ data }) => ({
        id: "edu-uuid-1",
        verificationStatus: data.verificationStatus
      }));

      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { status: "VERIFIED" },
        user: { id: "admin-1", role: "ADMIN" }
      });

      await educationController.verifyEducation(req, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.education.verificationStatus, "VERIFIED");
    });

    it("should allow FPC to lock/unlock education record with 200 OK", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-uuid-1",
        lockStatus: "UNLOCKED"
      }));

      stubMethod(prisma.education, "update", async ({ data }) => ({
        id: "edu-uuid-1",
        lockStatus: data.lockStatus
      }));

      const { req, res } = mockReqRes({
        params: { id: "edu-uuid-1" },
        body: { status: "LOCKED" },
        user: { id: "fpc-1", role: "FPC", collegeId: "college-1" }
      });

      await educationController.lockEducation(req, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.education.lockStatus, "LOCKED");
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
});
