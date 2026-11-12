const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  normalizeSemesterInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
} = require("../../src/modules/semester-results/semester.validation");

describe("Module 5: Semester Results Tests", () => {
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
});

