const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const {
  normalizeSemesterInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
} = require("../../src/modules/semester-results/semester.validation");

const app = require("../../src/app");
const prisma = require("../../src/config/prisma");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const EDUCATION_ID = "66666666-6666-4666-8666-666666666666";
const SEMESTER_ID = "77777777-7777-4777-8777-777777777777";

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
  stubMethod(prisma.user, "findUnique", async () => ({
    id: STUDENT_USER_ID,
    email: "student@cmrit.ac.in",
    role,
    isActive: true,
    collegeId,
    student: isStudent ? { id: studentId, collegeId } : null
  }));

  return signAccessToken({
    id: STUDENT_USER_ID,
    role,
    collegeId,
    studentId: isStudent ? studentId : null
  });
}

describe("Module 5: Semester Results Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Normalization Tests", () => {
    it("should normalize snake_case semester inputs and assign defaults", () => {
      const input = {
        education_id: "edu-123",
        semester: "3",
        sgpa: "9.14",
        cgpa: "8.84",
        ongoing_backlogs: "0",
        total_backlogs: "0"
      };

      const normalized = normalizeSemesterInput(input);
      assert.strictEqual(normalized.educationId, "edu-123");
      assert.strictEqual(normalized.semester, 3);
      assert.strictEqual(normalized.sgpa, 9.14);
      assert.strictEqual(normalized.cgpa, 8.84);
      assert.strictEqual(normalized.ongoingBacklogs, 0);
      assert.strictEqual(normalized.totalBacklogs, 0);
    });
  });

  describe("Validation Tests", () => {
    it("should pass validation for valid semester result", () => {
      const payload = {
        educationId: "edu-123",
        semester: 1,
        sgpa: 8.55,
        cgpa: 8.55,
        ongoingBacklogs: 0,
        totalBacklogs: 0
      };

      const res = validateCreateSemesterResult(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
      assert.strictEqual(res.data.semester, 1);
    });

    it("should fail validation if educationId is missing", () => {
      const payload = {
        semester: 1,
        sgpa: 8.55,
        cgpa: 8.55
      };

      const res = validateCreateSemesterResult(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("educationId is required")));
    });

    it("should fail validation for invalid semester number (> 12 or < 1)", () => {
      const payload = {
        educationId: "edu-123",
        semester: 13,
        sgpa: 8.0,
        cgpa: 8.0
      };

      const res = validateCreateSemesterResult(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("semester must be an integer between 1 and 12")));
    });

    it("should fail validation for invalid SGPA (> 10)", () => {
      const payload = {
        educationId: "edu-123",
        semester: 2,
        sgpa: 11.0,
        cgpa: 8.5
      };

      const res = validateCreateSemesterResult(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("sgpa must be between 0.0 and 10.0")));
    });

    it("should reject negative backlogs", () => {
      const payload = {
        educationId: "edu-123",
        semester: 2,
        sgpa: 8.5,
        cgpa: 8.5,
        ongoingBacklogs: -1
      };

      const res = validateCreateSemesterResult(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("ongoingBacklogs must be a non-negative integer")));
    });
  });

  describe("Bulk Validation Tests", () => {
    it("should validate all 6 semesters from the screenshot successfully", () => {
      const payload = {
        educationId: "edu-123",
        results: [
          { semester: 1, cgpa: 8.55, sgpa: 8.55, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 2, cgpa: 8.68, sgpa: 8.80, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 3, cgpa: 8.84, sgpa: 9.14, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 4, cgpa: 8.83, sgpa: 8.84, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 5, cgpa: 8.83, sgpa: 8.82, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 6, cgpa: 8.83, sgpa: 8.83, ongoingBacklogs: 0, totalBacklogs: 0 }
        ]
      };

      const res = validateBulkSemesterResults(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.data.length, 6);
      assert.strictEqual(res.educationId, "edu-123");
    });

    it("should report errors per row in bulk upload", () => {
      const payload = {
        educationId: "edu-123",
        results: [
          { semester: 1, cgpa: 8.55, sgpa: 8.55 },
          { semester: 20, cgpa: 8.68, sgpa: 15.0 } // invalid semester & sgpa
        ]
      };

      const res = validateBulkSemesterResults(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("Row 2")));
    });
  });

  describe("HTTP API & Authorization Tests", () => {
    it("rejects unauthenticated semester requests with 401", async () => {
      const res = await request(app).get(`/api/semester-results/education/${EDUCATION_ID}`);
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("allows student to bulk upsert semester results with standardized envelope", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma, "$transaction", async (operations) => {
        return [
          {
            id: "sem-1",
            educationId: EDUCATION_ID,
            semesterNumber: 1,
            sgpa: 8.55,
            cgpa: 8.55,
            ongoingBacklogs: 0,
            totalBacklogs: 0,
            documents: []
          },
          {
            id: "sem-2",
            educationId: EDUCATION_ID,
            semesterNumber: 2,
            sgpa: 8.80,
            cgpa: 8.68,
            ongoingBacklogs: 0,
            totalBacklogs: 0,
            documents: []
          }
        ];
      });

      stubMethod(prisma.education, "update", async () => ({ id: EDUCATION_ID }));

      const res = await request(app)
        .post("/api/semester-results/bulk")
        .set("Authorization", `Bearer ${token}`)
        .send({
          educationId: EDUCATION_ID,
          results: [
            { semester: 1, sgpa: 8.55, cgpa: 8.55 },
            { semester: 2, sgpa: 8.80, cgpa: 8.68 }
          ]
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.length, 2);
      assert.strictEqual(res.body.data[0].semesterNumber, 1);
      assert.strictEqual(res.body.data[1].semesterNumber, 2);
    });

    it("prevents student from modifying semester results of a verified and locked education record", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        verificationStatus: "VERIFIED",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .post("/api/semester-results")
        .set("Authorization", `Bearer ${token}`)
        .send({
          educationId: EDUCATION_ID,
          semester: 1,
          sgpa: 8.5,
          cgpa: 8.5
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "EDUCATION_LOCKED");
    });
  });
});
