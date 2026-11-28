const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");

const prisma = require("../../src/config/prisma");
const experienceService = require("../../src/modules/work-experience/work-experience.service");
const experienceController = require("../../src/modules/work-experience/work-experience.controller");
const {
  normalizeWorkExperienceInput,
  validateCreateWorkExperience,
  validateUpdateWorkExperience,
  formatWorkExperienceResponse
} = require("../../src/modules/work-experience/work-experience.validation");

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

describe("Internship & Work Experience Module Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Normalization Tests", () => {
    it("should normalize both camelCase and snake_case properties", () => {
      const input = {
        company_name: "Google India",
        company_sector: "Technology",
        job_title: "Software Engineering Intern",
        job_location: "Bangalore",
        position_type: "Internship",
        job_function: "Engineering",
        tags: ["Node.js", "React"],
        start_date: "2025-01-10",
        end_date: "2025-07-10",
        is_current: false,
        salary_stipend_range: "50k - 100k / month",
        description: "<p>Developed core backend APIs</p>"
      };

      const normalized = normalizeWorkExperienceInput(input);
      assert.strictEqual(normalized.companyName, "Google India");
      assert.strictEqual(normalized.companySector, "Technology");
      assert.strictEqual(normalized.jobTitle, "Software Engineering Intern");
      assert.strictEqual(normalized.jobLocation, "Bangalore");
      assert.strictEqual(normalized.positionType, "Internship");
      assert.strictEqual(normalized.jobFunction, "Engineering");
      assert.deepStrictEqual(normalized.tags, ["Node.js", "React"]);
      assert.strictEqual(normalized.startDate, "2025-01-10");
      assert.strictEqual(normalized.endDate, "2025-07-10");
      assert.strictEqual(normalized.isCurrent, false);
      assert.strictEqual(normalized.salaryStipendRange, "50k - 100k / month");
      assert.strictEqual(normalized.description, "<p>Developed core backend APIs</p>");
    });

    it("should parse comma-separated string tags into an array", () => {
      const input = { tags: "Fullstack, Cloud, Python" };
      const normalized = normalizeWorkExperienceInput(input);
      assert.deepStrictEqual(normalized.tags, ["Fullstack", "Cloud", "Python"]);
    });

    it("should normalize is_current from string or truthy values", () => {
      assert.strictEqual(normalizeWorkExperienceInput({ is_current: "true" }).isCurrent, true);
      assert.strictEqual(normalizeWorkExperienceInput({ isCurrent: true }).isCurrent, true);
      assert.strictEqual(normalizeWorkExperienceInput({ is_current: false }).isCurrent, false);
      assert.strictEqual(normalizeWorkExperienceInput({ is_current: "false" }).isCurrent, false);
    });
  });

  describe("Validation Tests (Create)", () => {
    it("should pass validation for a valid completed internship (is_current = false)", () => {
      const payload = {
        company_name: "Microsoft",
        company_sector: "Software Products",
        job_title: "SWE Intern",
        job_location: "Hyderabad",
        position_type: "Internship",
        job_function: "Software Development",
        tags: ["C#", "Azure"],
        start_date: "2024-05-01",
        end_date: "2024-07-31",
        is_current: false,
        salary_stipend_range: "80,000 / month",
        description: "Built cloud telemetry pipelines"
      };

      const res = validateCreateWorkExperience(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
      assert.strictEqual(res.data.isCurrent, false);
      assert.strictEqual(res.data.endDate, "2024-07-31");
    });

    it("should pass validation for an active current job (is_current = true) and nullify end_date", () => {
      const payload = {
        company_name: "Amazon",
        company_sector: "E-Commerce",
        job_title: "SDE Intern",
        job_location: "Bangalore",
        position_type: "Internship",
        job_function: "Backend",
        start_date: "2025-01-01",
        end_date: "2025-06-01", // should be ignored/nulled when is_current is true
        is_current: true,
        salary_stipend_range: "1,00,000 / month"
      };

      const res = validateCreateWorkExperience(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
      assert.strictEqual(res.data.isCurrent, true);
      assert.strictEqual(res.data.endDate, null);
    });

    it("should fail validation if required fields are missing", () => {
      const payload = {};
      const res = validateCreateWorkExperience(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.field === "company_name"));
      assert.ok(res.errors.some((e) => e.field === "company_sector"));
      assert.ok(res.errors.some((e) => e.field === "job_title"));
      assert.ok(res.errors.some((e) => e.field === "job_location"));
      assert.ok(res.errors.some((e) => e.field === "position_type"));
      assert.ok(res.errors.some((e) => e.field === "job_function"));
      assert.ok(res.errors.some((e) => e.field === "start_date"));
      assert.ok(res.errors.some((e) => e.field === "salary_stipend_range"));
    });

    it("should fail validation when is_current is false and end_date is missing", () => {
      const payload = {
        company_name: "TCS",
        company_sector: "IT Services",
        job_title: "Trainee",
        job_location: "Pune",
        position_type: "Internship",
        job_function: "Quality Assurance",
        start_date: "2024-01-01",
        is_current: false,
        salary_stipend_range: "25,000 / month"
      };

      const res = validateCreateWorkExperience(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.field === "end_date" && e.message.includes("End date is required")));
    });

    it("should fail validation when end_date is earlier than start_date", () => {
      const payload = {
        company_name: "Infosys",
        company_sector: "IT",
        job_title: "Developer Intern",
        job_location: "Mysore",
        position_type: "Internship",
        job_function: "Engineering",
        start_date: "2024-08-01",
        end_date: "2024-05-01", // earlier than start date
        is_current: false,
        salary_stipend_range: "20,000 / month"
      };

      const res = validateCreateWorkExperience(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.field === "end_date" && e.message.includes("greater than or equal to start date")));
    });
  });

  describe("Validation Tests (Update)", () => {
    it("should allow partial updates without requiring all fields", () => {
      const existing = {
        companyName: "Infosys",
        startDate: new Date("2024-01-01"),
        endDate: new Date("2024-06-30"),
        isCurrent: false
      };

      const res = validateUpdateWorkExperience({ job_title: "Senior Intern" }, existing);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.data.jobTitle, "Senior Intern");
    });

    it("should nullify end_date when updating is_current to true", () => {
      const existing = {
        startDate: new Date("2024-01-01"),
        endDate: new Date("2024-06-30"),
        isCurrent: false
      };

      const res = validateUpdateWorkExperience({ is_current: true }, existing);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.data.isCurrent, true);
      assert.strictEqual(res.data.endDate, null);
    });

    it("should require end_date when toggling is_current from true to false", () => {
      const existing = {
        startDate: new Date("2024-01-01"),
        endDate: null,
        isCurrent: true
      };

      const res = validateUpdateWorkExperience({ is_current: false }, existing);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.field === "end_date"));
    });
  });

  describe("Response Formatting", () => {
    it("should format database records with both camelCase and snake_case properties", () => {
      const mockRecord = {
        id: "exp-123",
        studentId: "student-456",
        companyName: "Atlassian",
        companySector: "Enterprise Software",
        jobTitle: "Product Engineering Intern",
        jobLocation: "Remote",
        positionType: "Internship",
        jobFunction: "Engineering",
        tags: ["React", "TypeScript", "Node.js"],
        startDate: new Date("2024-02-01T00:00:00.000Z"),
        endDate: new Date("2024-08-01T00:00:00.000Z"),
        isCurrent: false,
        salaryStipendRange: "80,000 / month",
        description: "Contributed to Jira Cloud frontend",
        createdAt: new Date("2024-01-15T10:00:00.000Z"),
        updatedAt: new Date("2024-01-15T10:00:00.000Z")
      };

      const formatted = formatWorkExperienceResponse(mockRecord);
      assert.strictEqual(formatted.id, "exp-123");
      assert.strictEqual(formatted.student_id, "student-456");
      assert.strictEqual(formatted.studentId, "student-456");
      assert.strictEqual(formatted.company_name, "Atlassian");
      assert.strictEqual(formatted.companyName, "Atlassian");
      assert.strictEqual(formatted.job_title, "Product Engineering Intern");
      assert.strictEqual(formatted.jobTitle, "Product Engineering Intern");
      assert.strictEqual(formatted.start_date, "2024-02-01");
      assert.strictEqual(formatted.end_date, "2024-08-01");
      assert.strictEqual(formatted.is_current, false);
      assert.strictEqual(formatted.isCurrent, false);
      assert.strictEqual(formatted.salary_stipend_range, "80,000 / month");
      assert.strictEqual(formatted.salaryStipendRange, "80,000 / month");
      assert.deepStrictEqual(formatted.tags, ["React", "TypeScript", "Node.js"]);
    });
  });

  describe("Service & Controller CRUD Operations", () => {
    const STUDENT_ID = "student-uuid-111";
    const OTHER_STUDENT_ID = "student-uuid-222";

    it("POST / — should create a work experience record and return 201 Created", async () => {
      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        name: "Rahul Sharma"
      }));

      stubMethod(prisma.workExperience, "create", async ({ data }) => ({
        id: "exp-uuid-1",
        ...data,
        createdAt: new Date(),
        updatedAt: new Date()
      }));

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        body: {
          company_name: "Razorpay",
          company_sector: "Fintech",
          job_title: "Backend Engineer Intern",
          job_location: "Bangalore",
          position_type: "Internship",
          job_function: "Backend Engineering",
          tags: ["Go", "Kafka"],
          start_date: "2025-01-15",
          end_date: "2025-07-15",
          is_current: false,
          salary_stipend_range: "60,000 / month"
        }
      });

      await experienceController.createExperience(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.company_name, "Razorpay");
      assert.strictEqual(res.body.data.companyName, "Razorpay");
      assert.strictEqual(res.body.data.student_id, STUDENT_ID);
    });

    it("GET / — should fetch all records for student sorted with is_current first and return empty array when none exist", async () => {
      // Test when empty
      stubMethod(prisma.workExperience, "findMany", async () => []);

      const { req: reqEmpty, res: resEmpty } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID }
      });

      await experienceController.getExperiences(reqEmpty, resEmpty);
      assert.strictEqual(resEmpty.statusCode, 200);
      assert.strictEqual(resEmpty.body.success, true);
      assert.deepStrictEqual(resEmpty.body.data, []);

      // Test with multiple records ordered by isCurrent desc, startDate desc
      stubMethod(prisma.workExperience, "findMany", async () => [
        {
          id: "exp-2",
          studentId: STUDENT_ID,
          companyName: "Current Corp",
          companySector: "Tech",
          jobTitle: "Lead Intern",
          jobLocation: "Bangalore",
          positionType: "Full-Time",
          jobFunction: "Engineering",
          tags: [],
          startDate: new Date("2025-02-01"),
          endDate: null,
          isCurrent: true,
          salaryStipendRange: "80k",
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: "exp-1",
          studentId: STUDENT_ID,
          companyName: "Past Startup",
          companySector: "EdTech",
          jobTitle: "Intern",
          jobLocation: "Remote",
          positionType: "Internship",
          jobFunction: "Engineering",
          tags: [],
          startDate: new Date("2024-06-01"),
          endDate: new Date("2024-08-31"),
          isCurrent: false,
          salaryStipendRange: "40k",
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ]);

      const { req: reqFilled, res: resFilled } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID }
      });

      await experienceController.getExperiences(reqFilled, resFilled);
      assert.strictEqual(resFilled.statusCode, 200);
      assert.strictEqual(resFilled.body.data.length, 2);
      assert.strictEqual(resFilled.body.data[0].is_current, true);
      assert.strictEqual(resFilled.body.data[1].is_current, false);
    });

    it("GET /:id — should fetch a single record by ID when student owns it", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => ({
        id: "exp-1",
        studentId: STUDENT_ID,
        companyName: "Google",
        companySector: "Technology",
        jobTitle: "STEP Intern",
        jobLocation: "Hyderabad",
        positionType: "Internship",
        jobFunction: "Software",
        tags: [],
        startDate: new Date("2024-05-01"),
        endDate: new Date("2024-07-31"),
        isCurrent: false,
        salaryStipendRange: "75k",
        createdAt: new Date(),
        updatedAt: new Date()
      }));

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-1" }
      });

      await experienceController.getExperienceById(req, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.data.company_name, "Google");
      assert.strictEqual(res.body.data.id, "exp-1");
    });

    it("GET /:id — should return 404 when record does not exist", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => null);

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-nonexistent" }
      });

      let caughtError = null;
      try {
        await experienceController.getExperienceById(req, res);
      } catch (err) {
        caughtError = err;
      }

      assert.ok(caughtError);
      assert.strictEqual(caughtError.statusCode, 404);
      assert.strictEqual(caughtError.code, "EXPERIENCE_NOT_FOUND");
    });

    it("GET /:id — should return 403 when record belongs to a different student", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => ({
        id: "exp-other",
        studentId: OTHER_STUDENT_ID,
        companyName: "Secret Corp"
      }));

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-other" }
      });

      let caughtError = null;
      try {
        await experienceController.getExperienceById(req, res);
      } catch (err) {
        caughtError = err;
      }

      assert.ok(caughtError);
      assert.strictEqual(caughtError.statusCode, 403);
      assert.strictEqual(caughtError.code, "FORBIDDEN");
    });

    it("PUT /:id — should update experience and return 200 OK", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => ({
        id: "exp-1",
        studentId: STUDENT_ID,
        companyName: "Swiggy",
        companySector: "Food Tech",
        jobTitle: "Intern",
        jobLocation: "Bangalore",
        positionType: "Internship",
        jobFunction: "Engineering",
        tags: ["Java"],
        startDate: new Date("2024-01-01"),
        endDate: new Date("2024-06-30"),
        isCurrent: false,
        salaryStipendRange: "40k",
        createdAt: new Date(),
        updatedAt: new Date()
      }));

      stubMethod(prisma.workExperience, "update", async ({ data }) => ({
        id: "exp-1",
        studentId: STUDENT_ID,
        companyName: "Swiggy Limited",
        companySector: "Food Tech",
        jobTitle: "Senior Intern",
        jobLocation: "Bangalore",
        positionType: "Internship",
        jobFunction: "Engineering",
        tags: ["Java", "Spring Boot"],
        startDate: new Date("2024-01-01"),
        endDate: new Date("2024-06-30"),
        isCurrent: false,
        salaryStipendRange: "45k",
        createdAt: new Date(),
        updatedAt: new Date()
      }));

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-1" },
        body: {
          company_name: "Swiggy Limited",
          job_title: "Senior Intern",
          tags: ["Java", "Spring Boot"],
          salary_stipend_range: "45k"
        }
      });

      await experienceController.updateExperience(req, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.company_name, "Swiggy Limited");
      assert.strictEqual(res.body.data.job_title, "Senior Intern");
    });

    it("PUT /:id — should return 403 when updating another student's record", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => ({
        id: "exp-other",
        studentId: OTHER_STUDENT_ID,
        companyName: "Other Corp"
      }));

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-other" },
        body: { company_name: "Hacked" }
      });

      let caughtError = null;
      try {
        await experienceController.updateExperience(req, res);
      } catch (err) {
        caughtError = err;
      }

      assert.ok(caughtError);
      assert.strictEqual(caughtError.statusCode, 403);
    });

    it("DELETE /:id — should delete experience and return 200 OK", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => ({
        id: "exp-1",
        studentId: STUDENT_ID
      }));

      let deleted = false;
      stubMethod(prisma.workExperience, "delete", async () => {
        deleted = true;
        return { id: "exp-1" };
      });

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-1" }
      });

      await experienceController.deleteExperience(req, res);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(deleted, true);
      assert.strictEqual(res.body.data.id, "exp-1");
    });

    it("DELETE /:id — should return 403 when deleting another student's record", async () => {
      stubMethod(prisma.workExperience, "findUnique", async () => ({
        id: "exp-other",
        studentId: OTHER_STUDENT_ID
      }));

      const { req, res } = mockReqRes({
        user: { role: "STUDENT", studentId: STUDENT_ID },
        params: { id: "exp-other" }
      });

      let caughtError = null;
      try {
        await experienceController.deleteExperience(req, res);
      } catch (err) {
        caughtError = err;
      }

      assert.ok(caughtError);
      assert.strictEqual(caughtError.statusCode, 403);
    });
  });
});
