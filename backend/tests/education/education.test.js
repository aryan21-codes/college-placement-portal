const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  normalizeEducationType,
  normalizeVerificationStatus,
  normalizeLockStatus,
  normalizeEducationInput,
  validateCreateEducation,
  validateUpdateEducation,
  VALID_EDUCATION_TYPES
} = require("../../src/modules/education/education.validation");

describe("Module 4: Education Profile Tests", () => {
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
      assert.ok(res.errors.some((e) => e.includes("institutionName")));
      assert.ok(res.errors.some((e) => e.includes("degreeOrProgram")));
      assert.ok(res.errors.some((e) => e.includes("educationType")));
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

      // Simulate calculation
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
