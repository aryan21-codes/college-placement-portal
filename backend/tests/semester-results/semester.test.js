const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");

const prisma = require("../../src/config/prisma");
const semesterService = require("../../src/modules/semester-results/semester.service");
const semesterController = require("../../src/modules/semester-results/semester.controller");
const {
  normalizeSemesterCreateInput,
  normalizeSemesterUpdateInput,
  normalizeSemesterInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
} = require("../../src/modules/semester-results/semester.validation");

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

describe("Module 5: Semester Results Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Normalization Tests", () => {
    it("should normalize snake_case semester inputs and assign defaults on create", () => {
      const input = {
        education_id: "edu-123",
        semester: "3",
        sgpa: "9.14",
        cgpa: "8.84",
        ongoing_backlogs: "0",
        total_backlogs: "0"
      };

      const normalized = normalizeSemesterCreateInput(input);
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

  describe("Scenario 8: Create semester result with default backlogs (0)", () => {
    it("should automatically default backlogs to 0 in normalizeSemesterCreateInput when omitted", () => {
      const payload = {
        educationId: "edu-123",
        semester: 1,
        sgpa: 8.55,
        cgpa: 8.55
      };

      const normalized = normalizeSemesterCreateInput(payload);
      assert.strictEqual(normalized.ongoingBacklogs, 0);
      assert.strictEqual(normalized.totalBacklogs, 0);
    });

    it("should create semester result and return 201 with default backlogs of 0", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-123",
        lockStatus: "UNLOCKED"
      }));

      stubMethod(prisma.semesterResult, "upsert", async ({ create }) => ({
        id: "sem-1",
        ...create,
        documents: []
      }));

      stubMethod(prisma.semesterResult, "findMany", async () => [
        { id: "sem-1", semester: 1, cgpa: 8.55, sgpa: 8.55 }
      ]);

      stubMethod(prisma.education, "update", async () => ({
        id: "edu-123",
        cgpa: 8.55,
        percentage: 85.5
      }));

      const { req, res } = mockReqRes({
        body: {
          educationId: "edu-123",
          semester: 1,
          sgpa: 8.55,
          cgpa: 8.55
        }
      });

      await semesterController.createSemesterResult(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.ongoingBacklogs, 0);
      assert.strictEqual(res.body.totalBacklogs, 0);
    });
  });

  describe("Scenario 9: Update semester result SGPA without overwriting backlogs to 0", () => {
    it("should not assign default 0 to omitted backlogs in normalizeSemesterUpdateInput", () => {
      const updatePayload = {
        sgpa: 9.14
      };

      const normalized = normalizeSemesterUpdateInput(updatePayload);
      assert.strictEqual(normalized.sgpa, 9.14);
      assert.strictEqual(normalized.ongoingBacklogs, undefined);
      assert.strictEqual(normalized.totalBacklogs, undefined);
    });

    it("should update SGPA and preserve existing backlogs in database", async () => {
      let passedUpdatePayload = null;

      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: "sem-1",
        educationId: "edu-123",
        semester: 1,
        sgpa: 8.0,
        cgpa: 8.0,
        ongoingBacklogs: 2,
        totalBacklogs: 3,
        education: { id: "edu-123", lockStatus: "UNLOCKED" }
      }));

      stubMethod(prisma.semesterResult, "update", async ({ data }) => {
        passedUpdatePayload = data;
        return {
          id: "sem-1",
          educationId: "edu-123",
          semester: 1,
          sgpa: data.sgpa,
          cgpa: 8.0,
          ongoingBacklogs: 2, // preserved
          totalBacklogs: 3,   // preserved
          documents: []
        };
      });

      stubMethod(prisma.semesterResult, "findMany", async () => [
        { id: "sem-1", semester: 1, cgpa: 8.0, sgpa: 9.14 }
      ]);

      stubMethod(prisma.education, "update", async () => ({
        id: "edu-123",
        cgpa: 8.0,
        percentage: 80.0
      }));

      const { req, res } = mockReqRes({
        params: { id: "sem-1" },
        body: { sgpa: 9.14 }
      });

      await semesterController.updateSemesterResult(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(passedUpdatePayload.sgpa, 9.14);
      assert.strictEqual(passedUpdatePayload.ongoingBacklogs, undefined);
      assert.strictEqual(passedUpdatePayload.totalBacklogs, undefined);
      assert.strictEqual(res.body.ongoingBacklogs, 2);
      assert.strictEqual(res.body.totalBacklogs, 3);
    });
  });

  describe("Scenario 10: Bulk upload semester results successfully", () => {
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

    it("should process bulk semester upload in transaction and return 201 Created", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-123",
        lockStatus: "UNLOCKED"
      }));

      stubMethod(prisma, "$transaction", async (fn) => {
        const fakeTx = {
          semesterResult: {
            upsert: async ({ create }) => ({ id: `sem-${create.semester}`, ...create }),
            findMany: async () => [
              { semester: 6, cgpa: 8.83, sgpa: 8.83 },
              { semester: 5, cgpa: 8.83, sgpa: 8.82 },
              { semester: 1, cgpa: 8.55, sgpa: 8.55 }
            ]
          },
          education: {
            update: async () => ({ id: "edu-123", cgpa: 8.83, percentage: 88.3 })
          }
        };
        return await fn(fakeTx);
      });

      const { req, res } = mockReqRes({
        body: {
          educationId: "edu-123",
          results: [
            { semester: 1, cgpa: 8.55, sgpa: 8.55, ongoingBacklogs: 0, totalBacklogs: 0 },
            { semester: 5, cgpa: 8.83, sgpa: 8.82, ongoingBacklogs: 0, totalBacklogs: 0 },
            { semester: 6, cgpa: 8.83, sgpa: 8.83, ongoingBacklogs: 0, totalBacklogs: 0 }
          ]
        }
      });

      await semesterController.bulkUpsertSemesterResults(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.count, 3);
      assert.strictEqual(res.body.educationId, "edu-123");
    });
  });

  describe("Scenario 11: Reject bulk upload with conflicting educationId (400)", () => {
    it("should reject bulk upload when a row contains a mismatched educationId", () => {
      const payload = {
        educationId: "edu-123",
        results: [
          { semester: 1, cgpa: 8.55, sgpa: 8.55, educationId: "edu-123" },
          { semester: 2, cgpa: 8.68, sgpa: 8.80, educationId: "edu-999-DIFFERENT" }
        ]
      };

      const res = validateBulkSemesterResults(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("Conflicting educationId 'edu-999-DIFFERENT', expected 'edu-123'")));
    });

    it("should return 400 from bulkUpsertSemesterResults controller on conflicting educationId", async () => {
      const { req, res } = mockReqRes({
        body: {
          educationId: "edu-123",
          results: [
            { semester: 1, cgpa: 8.55, sgpa: 8.55 },
            { semester: 2, cgpa: 8.68, sgpa: 8.80, educationId: "edu-CONFLICT" }
          ]
        }
      });

      await semesterController.bulkUpsertSemesterResults(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.ok(res.body.errors.some((e) => e.includes("Conflicting educationId")));
    });
  });

  describe("Scenario 12: Reject bulk upload with duplicate semester numbers (400)", () => {
    it("should reject bulk upload when duplicate semester numbers are present", () => {
      const payload = {
        educationId: "edu-123",
        results: [
          { semester: 1, cgpa: 8.55, sgpa: 8.55 },
          { semester: 2, cgpa: 8.68, sgpa: 8.80 },
          { semester: 2, cgpa: 8.70, sgpa: 8.90 } // duplicate semester 2
        ]
      };

      const res = validateBulkSemesterResults(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("Duplicate semester number 2 in bulk request")));
    });

    it("should return 400 from bulkUpsertSemesterResults controller on duplicate semesters", async () => {
      const { req, res } = mockReqRes({
        body: {
          educationId: "edu-123",
          results: [
            { semester: 3, cgpa: 8.84, sgpa: 9.14 },
            { semester: 3, cgpa: 8.84, sgpa: 9.14 }
          ]
        }
      });

      await semesterController.bulkUpsertSemesterResults(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.ok(res.body.errors.some((e) => e.includes("Duplicate semester number 3")));
    });
  });

  describe("Scenario 13: Recalculate parent education CGPA on single semester update", () => {
    it("should recalculate parent education CGPA and percentage (cgpa * 10) on semester update", async () => {
      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: "sem-2",
        educationId: "edu-123",
        semester: 2,
        cgpa: 8.68,
        sgpa: 8.80,
        education: { id: "edu-123", lockStatus: "UNLOCKED" }
      }));

      stubMethod(prisma.semesterResult, "update", async () => ({
        id: "sem-2",
        educationId: "edu-123",
        semester: 2,
        cgpa: 9.0,
        sgpa: 9.20
      }));

      // List ordered by semester desc (semester 2 is latest)
      stubMethod(prisma.semesterResult, "findMany", async () => [
        { id: "sem-2", semester: 2, cgpa: 9.0, sgpa: 9.20 },
        { id: "sem-1", semester: 1, cgpa: 8.55, sgpa: 8.55 }
      ]);

      let capturedEducationUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        capturedEducationUpdate = data;
        return { id: "edu-123", ...data };
      });

      await semesterService.updateSemesterResult("sem-2", { cgpa: 9.0 });

      assert.strictEqual(capturedEducationUpdate.cgpa, 9.0);
      assert.strictEqual(capturedEducationUpdate.percentage, 90.0);
    });
  });

  describe("Scenario 14: Recalculate parent education CGPA on bulk semester upsert", () => {
    it("should synchronize parent education CGPA to latest semester in bulk upsert transaction", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-123",
        lockStatus: "UNLOCKED"
      }));

      let capturedTxUpdate = null;
      stubMethod(prisma, "$transaction", async (fn) => {
        const fakeTx = {
          semesterResult: {
            upsert: async ({ create }) => ({ id: `sem-${create.semester}`, ...create }),
            findMany: async () => [
              { semester: 6, cgpa: 8.83, sgpa: 8.83 },
              { semester: 5, cgpa: 8.83, sgpa: 8.82 },
              { semester: 4, cgpa: 8.83, sgpa: 8.84 }
            ]
          },
          education: {
            update: async ({ data }) => {
              capturedTxUpdate = data;
              return { id: "edu-123", ...data };
            }
          }
        };
        return await fn(fakeTx);
      });

      const items = [
        { semester: 4, cgpa: 8.83, sgpa: 8.84 },
        { semester: 5, cgpa: 8.83, sgpa: 8.82 },
        { semester: 6, cgpa: 8.83, sgpa: 8.83 }
      ];

      await semesterService.bulkCreateOrUpdateSemesterResults("edu-123", items);

      assert.strictEqual(capturedTxUpdate.cgpa, 8.83);
      assert.strictEqual(capturedTxUpdate.percentage, 88.3);
    });
  });

  describe("Scenario 15: Recalculate parent education CGPA on semester delete (reset to null when empty)", () => {
    it("should update parent CGPA to remaining latest semester when one semester is deleted", async () => {
      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: "sem-2",
        educationId: "edu-123",
        semester: 2,
        education: { id: "edu-123", lockStatus: "UNLOCKED" }
      }));

      stubMethod(prisma.semesterResult, "delete", async () => ({
        id: "sem-2"
      }));

      // Only semester 1 remains after deletion
      stubMethod(prisma.semesterResult, "findMany", async () => [
        { id: "sem-1", semester: 1, cgpa: 8.55, sgpa: 8.55 }
      ]);

      let capturedEducationUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        capturedEducationUpdate = data;
        return { id: "edu-123", ...data };
      });

      await semesterService.deleteSemesterResult("sem-2");

      assert.strictEqual(capturedEducationUpdate.cgpa, 8.55);
      assert.strictEqual(capturedEducationUpdate.percentage, 85.5);
    });

    it("should reset parent CGPA and percentage to null when all semesters are deleted", async () => {
      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: "sem-1",
        educationId: "edu-123",
        semester: 1,
        education: { id: "edu-123", lockStatus: "UNLOCKED" }
      }));

      stubMethod(prisma.semesterResult, "delete", async () => ({
        id: "sem-1"
      }));

      // Zero semesters remain
      stubMethod(prisma.semesterResult, "findMany", async () => []);

      let capturedEducationUpdate = null;
      stubMethod(prisma.education, "update", async ({ data }) => {
        capturedEducationUpdate = data;
        return { id: "edu-123", ...data };
      });

      await semesterService.deleteSemesterResult("sem-1");

      assert.strictEqual(capturedEducationUpdate.cgpa, null);
      assert.strictEqual(capturedEducationUpdate.percentage, null);
    });
  });
});
