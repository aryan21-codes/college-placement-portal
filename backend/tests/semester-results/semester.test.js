const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const {
  parseSemesterField,
  parseGpaField,
  normalizeSemesterInput,
  normalizeSemesterCreateInput,
  normalizeSemesterUpdateInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
} = require("../../src/modules/semester-results/semester.validation");

const app = require("../../src/app");
const prisma = require("../../src/config/prisma");
const semesterService = require("../../src/modules/semester-results/semester.service");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_COLLEGE_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_STUDENT_ID = "44444444-4444-4444-8444-444444444445";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_USER_ID = "77777777-7777-4777-8777-777777777777";
const EDUCATION_ID = "66666666-6666-4666-8666-666666666666";
const SEMESTER_ID = "88888888-8888-4888-8888-888888888888";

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

describe("Module 5: Semester Results Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Normalization Tests", () => {
    it("should normalize snake_case semester inputs and assign defaults on create", () => {
      const input = {
        education_id: EDUCATION_ID,
        semester_number: "3rd",
        sgpa: "9.14",
        cgpa: "8.84"
      };

      const normalized = normalizeSemesterInput(input);
      assert.strictEqual(normalized.educationId, EDUCATION_ID);
      assert.strictEqual(normalized.semester, 3);
      assert.strictEqual(normalized.semesterNumber, 3);
      assert.strictEqual(normalized.sgpa, 9.14);
      assert.strictEqual(normalized.cgpa, 8.84);
      assert.strictEqual(normalized.ongoingBacklogs, 0);
      assert.strictEqual(normalized.totalBacklogs, 0);
    });

    it("should not default backlogs to 0 in normalizeSemesterUpdateInput when omitted", () => {
      const normalized = normalizeSemesterUpdateInput({ sgpa: 9.14 });
      assert.strictEqual(normalized.sgpa, 9.14);
      assert.strictEqual(normalized.ongoingBacklogs, undefined);
      assert.strictEqual(normalized.totalBacklogs, undefined);
    });
  });

  describe("Validation Tests", () => {
    it("should pass validation for valid semester result", () => {
      const res = validateCreateSemesterResult({
        educationId: EDUCATION_ID,
        semester: 1,
        sgpa: 8.55,
        cgpa: 8.55,
        ongoingBacklogs: 0,
        totalBacklogs: 0
      });
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.data.semesterNumber, 1);
    });

    it("should fail validation if educationId is missing", () => {
      const res = validateCreateSemesterResult({ semester: 1, sgpa: 8.55, cgpa: 8.55 });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("educationId is required")));
    });

    it("should fail validation for invalid semester number (> 12 or < 1)", () => {
      const res = validateCreateSemesterResult({ educationId: EDUCATION_ID, semester: 15, sgpa: 8.0, cgpa: 8.0 });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("semester must be an integer between 1 and 12")));
    });

    it("should fail validation for invalid SGPA (> 10)", () => {
      const res = validateCreateSemesterResult({ educationId: EDUCATION_ID, semester: 2, sgpa: 10.5, cgpa: 8.5 });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("sgpa must be between 0.0 and 10.0")));
    });

    it("should reject negative backlogs", () => {
      const res = validateCreateSemesterResult({
        educationId: EDUCATION_ID,
        semester: 2,
        sgpa: 8.0,
        cgpa: 8.0,
        ongoingBacklogs: -1
      });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("ongoingBacklogs must be a non-negative integer")));
    });

    it("strictly parses valid integers, numeric strings, and ordinal strings while rejecting malformed inputs", () => {
      assert.strictEqual(parseSemesterField(1), 1);
      assert.strictEqual(parseSemesterField(12), 12);
      assert.strictEqual(parseSemesterField("3"), 3);
      assert.strictEqual(parseSemesterField(" 8 "), 8);
      assert.strictEqual(parseSemesterField("1st"), 1);
      assert.strictEqual(parseSemesterField("2nd"), 2);
      assert.strictEqual(parseSemesterField("3rd"), 3);
      assert.strictEqual(parseSemesterField("4th"), 4);
      assert.strictEqual(parseSemesterField("12TH"), 12);

      const invalidValues = [
        "invalid3",
        "3abc",
        "semester 3",
        "3st",
        "3.5",
        3.5,
        0,
        13,
        -1,
        true
      ];

      for (const bad of invalidValues) {
        assert.ok(Number.isNaN(parseSemesterField(bad)), `Expected NaN for ${String(bad)}`);

        const createRes = validateCreateSemesterResult({
          educationId: EDUCATION_ID,
          semester: bad,
          sgpa: 8.5,
          cgpa: 8.5
        });
        assert.strictEqual(createRes.isValid, false);

        const updateRes = validateUpdateSemesterResult({ semester: bad });
        assert.strictEqual(updateRes.isValid, false);

        const bulkRes = validateBulkSemesterResults({
          educationId: EDUCATION_ID,
          results: [{ semester: bad, sgpa: 8.5, cgpa: 8.5 }]
        });
        assert.strictEqual(bulkRes.isValid, false);
      }

      const emptyUpdate = validateUpdateSemesterResult({ semester: "" });
      assert.strictEqual(emptyUpdate.isValid, false);
    });

    it("rejects null, empty strings, and non-numeric SGPA/CGPA on create without coercing to 0", () => {
      for (const invalidGpa of [null, undefined, "", "   ", "abc", true, false, [], {}, Infinity]) {
        const res = validateCreateSemesterResult({
          educationId: EDUCATION_ID,
          semester: 1,
          sgpa: invalidGpa,
          cgpa: invalidGpa
        });
        assert.strictEqual(res.isValid, false, `Expected invalid create for ${String(invalidGpa)}`);
        assert.ok(res.errors.some((e) => e.includes("sgpa is required and must be a number")));
        assert.ok(res.errors.some((e) => e.includes("cgpa is required and must be a number")));
      }

      const validZero = validateCreateSemesterResult({
        educationId: EDUCATION_ID,
        semester: 1,
        sgpa: 0,
        cgpa: "0"
      });
      assert.strictEqual(validZero.isValid, true);
      assert.strictEqual(validZero.data.sgpa, 0);
      assert.strictEqual(validZero.data.cgpa, 0);
      assert.strictEqual(parseGpaField(" 8.75 "), 8.75);
    });

    it("handles omitted, explicit null, empty strings, and valid numbers consistently on update", () => {
      const omitted = validateUpdateSemesterResult({});
      assert.strictEqual(omitted.isValid, true);
      assert.strictEqual("sgpa" in omitted.data, false);
      assert.strictEqual("cgpa" in omitted.data, false);

      const explicitNull = validateUpdateSemesterResult({ sgpa: null, cgpa: null });
      assert.strictEqual(explicitNull.isValid, true);
      assert.strictEqual(explicitNull.data.sgpa, null);
      assert.strictEqual(explicitNull.data.cgpa, null);

      for (const emptyOrBad of ["", "   ", "not-a-num", true, [], {}]) {
        const invalidRes = validateUpdateSemesterResult({ sgpa: emptyOrBad, cgpa: emptyOrBad });
        assert.strictEqual(invalidRes.isValid, false, `Expected invalid update for ${String(emptyOrBad)}`);
        assert.ok(invalidRes.errors.some((e) => e.includes("sgpa must be between 0.0 and 10.0")));
        assert.ok(invalidRes.errors.some((e) => e.includes("cgpa must be between 0.0 and 10.0")));
      }

      const validNumeric = validateUpdateSemesterResult({ sgpa: "9.25", cgpa: 0 });
      assert.strictEqual(validNumeric.isValid, true);
      assert.strictEqual(validNumeric.data.sgpa, 9.25);
      assert.strictEqual(validNumeric.data.cgpa, 0);
    });
  });

  describe("Bulk Validation Tests", () => {
    it("should validate all 6 semesters from the screenshot successfully", () => {
      const payload = {
        educationId: EDUCATION_ID,
        results: [
          { semester: 1, cgpa: 8.55, sgpa: 8.55, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 2, cgpa: 8.68, sgpa: 8.8, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 3, cgpa: 8.84, sgpa: 9.14, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 4, cgpa: 8.83, sgpa: 8.84, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 5, cgpa: 8.83, sgpa: 8.82, ongoingBacklogs: 0, totalBacklogs: 0 },
          { semester: 6, cgpa: 8.83, sgpa: 8.83, ongoingBacklogs: 0, totalBacklogs: 0 }
        ]
      };

      const res = validateBulkSemesterResults(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.data.length, 6);
    });

    it("should reject bulk upload with conflicting educationId", () => {
      const res = validateBulkSemesterResults({
        educationId: EDUCATION_ID,
        results: [{ educationId: "other-edu", semester: 1, sgpa: 8.0, cgpa: 8.0 }]
      });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("Conflicting educationId")));
    });

    it("should reject bulk upload with duplicate semester numbers", () => {
      const res = validateBulkSemesterResults({
        educationId: EDUCATION_ID,
        results: [
          { semester: 2, sgpa: 8.0, cgpa: 8.0 },
          { semesterNumber: 2, sgpa: 8.5, cgpa: 8.2 }
        ]
      });
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("Duplicate semester number 2")));
    });
  });

  describe("HTTP API, Prisma Field Alignment & Authorization Tests", () => {
    it("rejects unauthenticated semester requests with 401", async () => {
      const res = await request(app)
        .post("/api/semester-results")
        .send({ educationId: EDUCATION_ID, semester: 1, sgpa: 8.5, cgpa: 8.5 });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("creates single semester result using semesterNumber and educationId_semesterNumber with default backlogs", async () => {
      const token = mockAuth("STUDENT");
      let upsertArgs = null;
      let parentUpdate = null;

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            upsert: async (args) => {
              upsertArgs = args;
              return { id: SEMESTER_ID, ...args.create, documents: [] };
            },
            findMany: async () => [{ id: SEMESTER_ID, semesterNumber: 1, cgpa: 8.55, sgpa: 8.55 }]
          },
          education: {
            update: async ({ data }) => {
              parentUpdate = data;
              return { id: EDUCATION_ID, ...data };
            }
          }
        });
      });

      const res = await request(app)
        .post("/api/semester-results")
        .set("Authorization", `Bearer ${token}`)
        .send({ educationId: EDUCATION_ID, semester: 1, sgpa: 8.55, cgpa: 8.55 });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.ok(upsertArgs.where.educationId_semesterNumber);
      assert.strictEqual(upsertArgs.where.educationId_semesterNumber.semesterNumber, 1);
      assert.strictEqual(res.body.data.semesterNumber, 1);
      assert.strictEqual(res.body.data.ongoingBacklogs, 0);
      assert.strictEqual(parentUpdate.cgpa, 8.55);
      assert.strictEqual(parentUpdate.percentage, 85.5);
    });

    it("rejects attaching semester results to CLASS_10 or CLASS_12 education records with 400", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "CLASS_10",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .post("/api/semester-results")
        .set("Authorization", `Bearer ${token}`)
        .send({ educationId: EDUCATION_ID, semester: 1, sgpa: 8.5, cgpa: 8.5 });

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.error.code, "INVALID_EDUCATION_TYPE");
    });

    it("allows student to bulk upsert semester results and synchronizes parent CGPA", async () => {
      const token = mockAuth("STUDENT");
      let parentUpdate = null;

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        isLocked: false,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            upsert: async ({ create }) => ({
              id: `sem-${create.semesterNumber}`,
              ...create,
              documents: [],
              createdAt: new Date(),
              updatedAt: new Date()
            }),
            findMany: async () => [
              { semesterNumber: 3, cgpa: 8.84, sgpa: 9.14 },
              { semesterNumber: 2, cgpa: 8.68, sgpa: 8.8 },
              { semesterNumber: 1, cgpa: 8.55, sgpa: 8.55 }
            ]
          },
          education: {
            update: async ({ data }) => {
              parentUpdate = data;
              return { id: EDUCATION_ID, ...data };
            }
          }
        });
      });

      const res = await request(app)
        .post("/api/semester-results/bulk")
        .set("Authorization", `Bearer ${token}`)
        .send({
          educationId: EDUCATION_ID,
          results: [
            { semester: 1, sgpa: 8.55, cgpa: 8.55 },
            { semester: 2, sgpa: 8.8, cgpa: 8.68 },
            { semesterNumber: 3, sgpa: 9.14, cgpa: 8.84 }
          ]
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.length, 3);
      assert.strictEqual(res.body.meta.count, 3);
      assert.strictEqual(parentUpdate.cgpa, 8.84);
      assert.strictEqual(parentUpdate.percentage, 88.4);
    });

    it("updates SGPA without overwriting existing backlogs and recalculates parent CGPA", async () => {
      const token = mockAuth("STUDENT");
      let passedUpdatePayload = null;
      let parentUpdate = null;

      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: SEMESTER_ID,
        educationId: EDUCATION_ID,
        semesterNumber: 1,
        sgpa: 8.0,
        cgpa: 8.0,
        ongoingBacklogs: 2,
        totalBacklogs: 3,
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          isLocked: false,
          verificationStatus: "PENDING",
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            update: async ({ data }) => {
              passedUpdatePayload = data;
              return {
                id: SEMESTER_ID,
                educationId: EDUCATION_ID,
                semesterNumber: 1,
                sgpa: data.sgpa,
                cgpa: data.cgpa ?? 8.0,
                ongoingBacklogs: 2,
                totalBacklogs: 3,
                documents: []
              };
            },
            findMany: async () => [{ id: SEMESTER_ID, semesterNumber: 1, cgpa: 9.0, sgpa: 9.14 }]
          },
          education: {
            update: async ({ data }) => {
              parentUpdate = data;
              return { id: EDUCATION_ID, ...data };
            }
          }
        });
      });

      const res = await request(app)
        .put(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ sgpa: 9.14, cgpa: 9.0 });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(passedUpdatePayload.sgpa, 9.14);
      assert.strictEqual(passedUpdatePayload.ongoingBacklogs, undefined);
      assert.strictEqual(passedUpdatePayload.totalBacklogs, undefined);
      assert.strictEqual(res.body.data.ongoingBacklogs, 2);
      assert.strictEqual(res.body.data.totalBacklogs, 3);
      assert.strictEqual(parentUpdate.cgpa, 9.0);
      assert.strictEqual(parentUpdate.percentage, 90);
    });

    it("resets parent CGPA and percentage to null when all semesters are deleted", async () => {
      const token = mockAuth("STUDENT");
      let parentUpdate = null;

      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: SEMESTER_ID,
        educationId: EDUCATION_ID,
        semesterNumber: 1,
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          isLocked: false,
          verificationStatus: "PENDING",
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            delete: async () => ({ id: SEMESTER_ID }),
            findMany: async () => []
          },
          education: {
            update: async ({ data }) => {
              parentUpdate = data;
              return { id: EDUCATION_ID, ...data };
            }
          }
        });
      });

      const res = await request(app)
        .delete(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.semesterResultId, SEMESTER_ID);
      assert.strictEqual(parentUpdate.cgpa, null);
      assert.strictEqual(parentUpdate.percentage, null);
    });

    it("prevents student from modifying semester results when education is locked (isLocked = true)", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "PENDING",
        isLocked: true,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      const res = await request(app)
        .post("/api/semester-results/bulk")
        .set("Authorization", `Bearer ${token}`)
        .send({
          educationId: EDUCATION_ID,
          results: [{ semester: 1, sgpa: 8.55, cgpa: 8.55 }]
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.error.code, "EDUCATION_LOCKED");
    });

    it("forbids cross-student reads, updates, and deletes (403)", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        type: "UNDERGRADUATE",
        isLocked: false,
        verificationStatus: "PENDING",
        student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: SEMESTER_ID,
        educationId: EDUCATION_ID,
        semesterNumber: 1,
        education: {
          id: EDUCATION_ID,
          studentId: OTHER_STUDENT_ID,
          isLocked: false,
          verificationStatus: "PENDING",
          student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      const listRes = await request(app)
        .get(`/api/semester-results/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(listRes.status, 403);

      const getRes = await request(app)
        .get(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(getRes.status, 403);

      const putRes = await request(app)
        .put(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ sgpa: 9.0 });
      assert.strictEqual(putRes.status, 403);

      const delRes = await request(app)
        .delete(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(delRes.status, 403);
    });

    it("enforces FPC read-only college scoping and ADMIN access", async () => {
      const fpcToken = mockAuth("FPC", COLLEGE_ID);

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        type: "UNDERGRADUATE",
        isLocked: false,
        student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID }
      }));
      stubMethod(prisma.semesterResult, "findMany", async () => [
        { id: SEMESTER_ID, educationId: EDUCATION_ID, semesterNumber: 1, sgpa: 8.5, cgpa: 8.5, ongoingBacklogs: 0, totalBacklogs: 0, documents: [] }
      ]);

      const sameCollegeRead = await request(app)
        .get(`/api/semester-results/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${fpcToken}`);
      assert.strictEqual(sameCollegeRead.status, 200);
      assert.strictEqual(sameCollegeRead.body.data.length, 1);

      const fpcWriteForbidden = await request(app)
        .post("/api/semester-results")
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ educationId: EDUCATION_ID, semester: 1, sgpa: 8.5, cgpa: 8.5 });
      assert.strictEqual(fpcWriteForbidden.status, 403);

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        type: "UNDERGRADUATE",
        isLocked: false,
        student: { id: OTHER_STUDENT_ID, collegeId: OTHER_COLLEGE_ID }
      }));

      const crossCollegeRead = await request(app)
        .get(`/api/semester-results/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${fpcToken}`);
      assert.strictEqual(crossCollegeRead.status, 403);

      const adminToken = mockAuth("ADMIN", COLLEGE_ID);
      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: SEMESTER_ID,
        educationId: EDUCATION_ID,
        semesterNumber: 1,
        education: {
          id: EDUCATION_ID,
          studentId: OTHER_STUDENT_ID,
          isLocked: true,
          verificationStatus: "VERIFIED",
          student: { id: OTHER_STUDENT_ID, collegeId: OTHER_COLLEGE_ID }
        }
      }));
      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            delete: async () => ({ id: SEMESTER_ID }),
            findMany: async () => []
          },
          education: {
            update: async () => ({ id: EDUCATION_ID, cgpa: null, percentage: null })
          }
        });
      });

      const adminDelete = await request(app)
        .delete(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${adminToken}`);
      assert.strictEqual(adminDelete.status, 200);
    });

    it("preserves omitted sgpa/cgpa/backlogs on upsert update while defaulting nullable create fields", async () => {
      const actor = { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID };
      let singleUpsertArgs = null;
      const bulkUpsertArgs = [];

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        isLocked: false,
        verificationStatus: "PENDING",
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            upsert: async (args) => {
              singleUpsertArgs = args;
              bulkUpsertArgs.push(args);
              return {
                id: SEMESTER_ID,
                educationId: EDUCATION_ID,
                semesterNumber: args.create.semesterNumber,
                sgpa: args.update.sgpa ?? 8.9,
                cgpa: args.update.cgpa ?? 8.7,
                ongoingBacklogs: args.update.ongoingBacklogs ?? args.create.ongoingBacklogs,
                totalBacklogs: args.update.totalBacklogs ?? args.create.totalBacklogs,
                documents: []
              };
            },
            findMany: async () => [{ id: SEMESTER_ID, semesterNumber: 1, cgpa: 8.7, sgpa: 8.9 }]
          },
          education: {
            update: async () => ({ id: EDUCATION_ID, cgpa: 8.7, percentage: 87 })
          }
        });
      });

      // Partial single upsert supplying only sgpa
      await semesterService.createSemesterResult(
        { educationId: EDUCATION_ID, semesterNumber: 1, sgpa: 9.1 },
        actor
      );
      assert.strictEqual(singleUpsertArgs.update.sgpa, 9.1);
      assert.strictEqual("cgpa" in singleUpsertArgs.update, false);
      assert.strictEqual("ongoingBacklogs" in singleUpsertArgs.update, false);
      assert.strictEqual("totalBacklogs" in singleUpsertArgs.update, false);
      assert.strictEqual(singleUpsertArgs.create.sgpa, 9.1);
      assert.strictEqual(singleUpsertArgs.create.cgpa, null);
      assert.strictEqual(singleUpsertArgs.create.ongoingBacklogs, 0);
      assert.strictEqual(singleUpsertArgs.create.totalBacklogs, 0);

      // Partial bulk upsert: item 1 omits sgpa, item 2 omits cgpa
      bulkUpsertArgs.length = 0;
      await semesterService.bulkCreateOrUpdateSemesterResults(
        EDUCATION_ID,
        [
          { semesterNumber: 1, cgpa: 8.85 },
          { semesterNumber: 2, sgpa: 9.25 }
        ],
        actor
      );
      assert.strictEqual(bulkUpsertArgs.length, 2);
      assert.strictEqual("sgpa" in bulkUpsertArgs[0].update, false);
      assert.strictEqual(bulkUpsertArgs[0].update.cgpa, 8.85);
      assert.strictEqual(bulkUpsertArgs[0].create.sgpa, null);
      assert.strictEqual(bulkUpsertArgs[1].update.sgpa, 9.25);
      assert.strictEqual("cgpa" in bulkUpsertArgs[1].update, false);
      assert.strictEqual(bulkUpsertArgs[1].create.cgpa, null);
    });

    it("preserves explicit null SGPA/CGPA through PUT /api/semester-results/:id without converting to 0", async () => {
      const token = mockAuth("STUDENT");
      let passedUpdatePayload = null;
      let parentUpdate = null;

      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: SEMESTER_ID,
        educationId: EDUCATION_ID,
        semesterNumber: 1,
        sgpa: 8.5,
        cgpa: 8.5,
        ongoingBacklogs: 0,
        totalBacklogs: 0,
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          isLocked: false,
          verificationStatus: "PENDING",
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        return fn({
          semesterResult: {
            update: async ({ data }) => {
              passedUpdatePayload = data;
              return {
                id: SEMESTER_ID,
                educationId: EDUCATION_ID,
                semesterNumber: 1,
                sgpa: data.sgpa,
                cgpa: data.cgpa,
                ongoingBacklogs: 0,
                totalBacklogs: 0,
                documents: []
              };
            },
            findMany: async () => [{ id: SEMESTER_ID, semesterNumber: 1, sgpa: null, cgpa: null }]
          },
          education: {
            update: async ({ data }) => {
              parentUpdate = data;
              return { id: EDUCATION_ID, ...data };
            }
          }
        });
      });

      const res = await request(app)
        .put(`/api/semester-results/${SEMESTER_ID}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ sgpa: null, cgpa: null });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(passedUpdatePayload.sgpa, null);
      assert.strictEqual(passedUpdatePayload.cgpa, null);
      assert.strictEqual(res.body.data.sgpa, null);
      assert.strictEqual(res.body.data.cgpa, null);
      assert.strictEqual(parentUpdate.cgpa, null);
      assert.strictEqual(parentUpdate.percentage, null);
    });
  });
});
