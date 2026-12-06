process.env.NODE_ENV = "test";

const crypto = require("crypto");
const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_STUDENT_USER_ID = "88888888-8888-4888-8888-888888888888";
const OTHER_STUDENT_ID = "99999999-9999-4999-8999-999999999999";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";

// In-memory store for live testing simulations
let inMemoryStore = [];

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

function getStudentAuthToken(userId = STUDENT_USER_ID, studentId = STUDENT_ID) {
  return signAccessToken({
    id: userId,
    sub: userId,
    role: "STUDENT",
    collegeId: COLLEGE_ID,
    studentId
  });
}

function getFpcAuthToken() {
  return signAccessToken({
    id: FPC_USER_ID,
    sub: FPC_USER_ID,
    role: "FPC",
    collegeId: COLLEGE_ID,
    studentId: null
  });
}

function setupMockDatabase() {
  inMemoryStore = [];

  // Stub prisma.user.findUnique for auth middleware
  stubMethod(prisma.user, "findUnique", async ({ where }) => {
    if (where.id === STUDENT_USER_ID) {
      return {
        id: STUDENT_USER_ID,
        email: "student@cmrit.ac.in",
        role: "STUDENT",
        isActive: true,
        collegeId: COLLEGE_ID,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      };
    }
    if (where.id === OTHER_STUDENT_USER_ID) {
      return {
        id: OTHER_STUDENT_USER_ID,
        email: "other@cmrit.ac.in",
        role: "STUDENT",
        isActive: true,
        collegeId: COLLEGE_ID,
        student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID }
      };
    }
    if (where.id === FPC_USER_ID) {
      return {
        id: FPC_USER_ID,
        email: "fpc@cmrit.ac.in",
        role: "FPC",
        isActive: true,
        collegeId: COLLEGE_ID,
        student: null
      };
    }
    return null;
  });

  // Stub prisma.student.findUnique
  stubMethod(prisma.student, "findUnique", async ({ where }) => {
    if (where.id === STUDENT_ID) {
      return { id: STUDENT_ID, name: "Rahul Sharma", collegeId: COLLEGE_ID };
    }
    if (where.id === OTHER_STUDENT_ID) {
      return { id: OTHER_STUDENT_ID, name: "Other Student", collegeId: COLLEGE_ID };
    }
    return null;
  });

  // Stub prisma.workExperience.findMany with order sorting
  stubMethod(prisma.workExperience, "findMany", async ({ where, orderBy }) => {
    let items = inMemoryStore.filter((item) => item.studentId === where.studentId);
    if (orderBy && Array.isArray(orderBy)) {
      items.sort((a, b) => {
        for (const order of orderBy) {
          if (order.isCurrent) {
            const valA = a.isCurrent ? 1 : 0;
            const valB = b.isCurrent ? 1 : 0;
            if (valA !== valB) {
              return order.isCurrent === "desc" ? valB - valA : valA - valB;
            }
          }
          if (order.startDate) {
            const dateA = new Date(a.startDate).getTime();
            const dateB = new Date(b.startDate).getTime();
            if (dateA !== dateB) {
              return order.startDate === "desc" ? dateB - dateA : dateA - dateB;
            }
          }
        }
        return 0;
      });
    }
    return items;
  });

  // Stub prisma.workExperience.findUnique
  stubMethod(prisma.workExperience, "findUnique", async ({ where }) => {
    return inMemoryStore.find((item) => item.id === where.id) || null;
  });

  // Stub prisma.workExperience.create
  stubMethod(prisma.workExperience, "create", async ({ data }) => {
    const record = {
      id: crypto.randomUUID(),
      ...data,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    inMemoryStore.push(record);
    return record;
  });

  // Stub prisma.workExperience.update
  stubMethod(prisma.workExperience, "update", async ({ where, data }) => {
    const index = inMemoryStore.findIndex((item) => item.id === where.id);
    if (index === -1) {
      throw new Error("Record to update not found");
    }
    const updated = {
      ...inMemoryStore[index],
      ...data,
      updatedAt: new Date()
    };
    inMemoryStore[index] = updated;
    return updated;
  });

  // Stub prisma.workExperience.delete
  stubMethod(prisma.workExperience, "delete", async ({ where }) => {
    const index = inMemoryStore.findIndex((item) => item.id === where.id);
    if (index === -1) {
      throw new Error("Record to delete not found");
    }
    const [deleted] = inMemoryStore.splice(index, 1);
    return deleted;
  });
}

describe("E2E Live API Tests: Internship & Work Experience Module", () => {
  beforeEach(() => {
    setupMockDatabase();
  });

  afterEach(() => {
    restoreStubs();
  });

  // Scenario 1: GET all (Empty State)
  it("Scenario 1: GET all (Empty State) — returns 200 OK with empty array []", async () => {
    const token = getStudentAuthToken();
    const res = await request(app)
      .get("/api/work-experience")
      .set("Authorization", `Bearer ${token}`);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.message, "Work experience records fetched");
    assert.deepStrictEqual(res.body.data, []);
  });

  // Scenario 2: POST (Create - Completed role)
  let completedRecordId = null;
  it("Scenario 2: POST (Create - Completed role) — returns 201 Created with both snake_case and camelCase", async () => {
    const token = getStudentAuthToken();
    const payload = {
      company_name: "Google",
      company_sector: "Information Technology",
      job_title: "Software Engineering Intern",
      job_location: "Bangalore",
      position_type: "Internship",
      job_function: "Backend Development",
      tags: ["Node.js", "PostgreSQL", "Docker"],
      start_date: "2024-01-15",
      end_date: "2024-07-15",
      is_current: false,
      salary_stipend_range: "75,000 / month",
      description: "<p>Built scalable microservices and database queries</p>"
    };

    const res = await request(app)
      .post("/api/work-experience")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);
    assert.strictEqual(res.body.message, "Work experience record created");

    const data = res.body.data;
    assert.ok(data.id);
    completedRecordId = data.id;

    // Verify dual casing and fields
    assert.strictEqual(data.company_name, "Google");
    assert.strictEqual(data.companyName, "Google");
    assert.strictEqual(data.company_sector, "Information Technology");
    assert.strictEqual(data.companySector, "Information Technology");
    assert.strictEqual(data.job_title, "Software Engineering Intern");
    assert.strictEqual(data.jobTitle, "Software Engineering Intern");
    assert.strictEqual(data.position_type, "Internship");
    assert.strictEqual(data.positionType, "Internship");
    assert.strictEqual(data.job_function, "Backend Development");
    assert.strictEqual(data.jobFunction, "Backend Development");
    assert.strictEqual(data.start_date, "2024-01-15");
    assert.strictEqual(data.startDate, "2024-01-15");
    assert.strictEqual(data.end_date, "2024-07-15");
    assert.strictEqual(data.endDate, "2024-07-15");
    assert.strictEqual(data.is_current, false);
    assert.strictEqual(data.isCurrent, false);
    assert.strictEqual(data.salary_stipend_range, "75,000 / month");
    assert.strictEqual(data.salaryStipendRange, "75,000 / month");
    assert.deepStrictEqual(data.tags, ["Node.js", "PostgreSQL", "Docker"]);
    assert.strictEqual(data.description, "<p>Built scalable microservices and database queries</p>");
    assert.strictEqual(data.student_id, STUDENT_ID);
    assert.strictEqual(data.studentId, STUDENT_ID);
  });

  // Scenario 3: POST (Create - Current role)
  let currentRecordId = null;
  it("Scenario 3: POST (Create - Current role) — returns 201 Created and end_date: null", async () => {
    const token = getStudentAuthToken();
    const payload = {
      companyName: "Microsoft",
      companySector: "Cloud Computing",
      jobTitle: "Research Intern",
      jobLocation: "Hyderabad",
      positionType: "Internship",
      jobFunction: "AI & Systems",
      tags: ["Python", "PyTorch"],
      startDate: "2025-01-01",
      endDate: "2025-06-30", // should be ignored/nulled because is_current: true
      isCurrent: true,
      salaryStipendRange: "1,00,000 / month",
      description: "<p>Working on LLM optimization</p>"
    };

    const res = await request(app)
      .post("/api/work-experience")
      .set("Authorization", `Bearer ${token}`)
      .send(payload);

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.success, true);

    const data = res.body.data;
    assert.ok(data.id);
    currentRecordId = data.id;

    assert.strictEqual(data.company_name, "Microsoft");
    assert.strictEqual(data.companyName, "Microsoft");
    assert.strictEqual(data.is_current, true);
    assert.strictEqual(data.isCurrent, true);
    assert.strictEqual(data.end_date, null);
    assert.strictEqual(data.endDate, null);
  });

  // Scenario 4: Validation Failures (Expect 400 Bad Request)
  describe("Scenario 4: Validation Failures (Expect 400 Bad Request)", () => {
    it("4a: rejects creation when required fields are missing", async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send({});

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "VALIDATION_ERROR");

      const errors = res.body.error.details || res.body.errors || [];
      const fields = errors.map((e) => e.field);
      assert.ok(fields.includes("company_name"));
      assert.ok(fields.includes("company_sector"));
      assert.ok(fields.includes("job_title"));
      assert.ok(fields.includes("job_location"));
      assert.ok(fields.includes("position_type"));
      assert.ok(fields.includes("job_function"));
      assert.ok(fields.includes("start_date"));
      assert.ok(fields.includes("salary_stipend_range"));
    });

    it("4b: rejects creation when is_current is false and end_date is missing", async () => {
      const token = getStudentAuthToken();
      const payload = {
        company_name: "Amazon",
        company_sector: "E-Commerce",
        job_title: "SDE Intern",
        job_location: "Bangalore",
        position_type: "Internship",
        job_function: "Backend",
        start_date: "2024-01-01",
        is_current: false,
        salary_stipend_range: "80,000 / month"
      };

      const res = await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send(payload);

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "VALIDATION_ERROR");
      const errors = res.body.error.details || res.body.errors || [];
      assert.ok(errors.some((e) => e.field === "end_date" && e.message.includes("End date is required")));
    });

    it("4c: rejects creation when end_date < start_date", async () => {
      const token = getStudentAuthToken();
      const payload = {
        company_name: "Oracle",
        company_sector: "Database",
        job_title: "Server Intern",
        job_location: "Bangalore",
        position_type: "Internship",
        job_function: "Database",
        start_date: "2024-08-01",
        end_date: "2024-05-01", // earlier than start date
        is_current: false,
        salary_stipend_range: "50,000 / month"
      };

      const res = await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send(payload);

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "VALIDATION_ERROR");
      const errors = res.body.error.details || res.body.errors || [];
      assert.ok(errors.some((e) => e.field === "end_date" && e.message.includes("greater than or equal to start date")));
    });
  });

  // Scenario 5: GET all & GET by ID (Ordering & Ownership)
  describe("Scenario 5: GET all & GET by ID (Ordering & Ownership)", () => {
    beforeEach(async () => {
      // Seed two records: one past role and one current role
      const token = getStudentAuthToken();
      await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send({
          company_name: "Past Corp",
          company_sector: "IT",
          job_title: "Junior Intern",
          job_location: "Chennai",
          position_type: "Internship",
          job_function: "QA",
          start_date: "2024-01-01",
          end_date: "2024-06-01",
          is_current: false,
          salary_stipend_range: "30k"
        });

      await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send({
          company_name: "Active Corp",
          company_sector: "Cloud",
          job_title: "Current Lead Intern",
          job_location: "Bangalore",
          position_type: "Internship",
          job_function: "DevOps",
          start_date: "2025-01-01",
          is_current: true,
          salary_stipend_range: "90k"
        });
    });

    it("5a: GET all orders is_current: true first, then latest start_date", async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .get("/api/work-experience")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.length, 2);
      assert.strictEqual(res.body.data[0].company_name, "Active Corp");
      assert.strictEqual(res.body.data[0].is_current, true);
      assert.strictEqual(res.body.data[1].company_name, "Past Corp");
      assert.strictEqual(res.body.data[1].is_current, false);
    });

    it("5b: GET /:id returns single experience when owned by student", async () => {
      const token = getStudentAuthToken();
      const listRes = await request(app)
        .get("/api/work-experience")
        .set("Authorization", `Bearer ${token}`);

      const recordId = listRes.body.data[0].id;
      const res = await request(app)
        .get(`/api/work-experience/${recordId}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.id, recordId);
      assert.strictEqual(res.body.data.company_name, "Active Corp");
    });

    it("5c: GET /:id returns 403 FORBIDDEN when record belongs to another student", async () => {
      // Seed a record belonging to OTHER_STUDENT
      const otherToken = getStudentAuthToken(OTHER_STUDENT_USER_ID, OTHER_STUDENT_ID);
      const createRes = await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${otherToken}`)
        .send({
          company_name: "Secret Org",
          company_sector: "Security",
          job_title: "Security Analyst",
          job_location: "Remote",
          position_type: "Internship",
          job_function: "Cybersecurity",
          start_date: "2024-01-01",
          end_date: "2024-05-01",
          is_current: false,
          salary_stipend_range: "40k"
        });

      const otherRecordId = createRes.body.data.id;

      // Primary student attempts to access other student's record
      const primaryToken = getStudentAuthToken(STUDENT_USER_ID, STUDENT_ID);
      const res = await request(app)
        .get(`/api/work-experience/${otherRecordId}`)
        .set("Authorization", `Bearer ${primaryToken}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });

    it("5d: GET /:id returns 404 NOT_FOUND for non-existent record", async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .get("/api/work-experience/00000000-0000-4000-8000-000000000000")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "EXPERIENCE_NOT_FOUND");
    });

    it("5e: rejects malformed non-UUID :id params with 400 VALIDATION_ERROR before querying DB", async () => {
      let dbCalled = false;
      stubMethod(prisma.workExperience, "findUnique", async () => {
        dbCalled = true;
        return null;
      });

      const token = getStudentAuthToken();
      for (const method of ["get", "put", "patch", "delete"]) {
        const res = await request(app)[method]("/api/work-experience/not-a-valid-uuid")
          .set("Authorization", `Bearer ${token}`)
          .send(method === "put" || method === "patch" ? { companyName: "Test" } : undefined);
        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.body.success, false);
        assert.strictEqual(res.body.error.code, "VALIDATION_ERROR");
      }
      assert.strictEqual(dbCalled, false);
    });
  });

  // Scenario 6: PUT / PATCH (Update)
  describe("Scenario 6: PUT / PATCH (Update)", () => {
    let testRecordId = null;

    beforeEach(async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send({
          company_name: "Razorpay",
          company_sector: "Fintech",
          job_title: "Software Engineer Intern",
          job_location: "Bangalore",
          position_type: "Internship",
          job_function: "Backend",
          tags: ["Go"],
          start_date: "2024-06-01",
          is_current: true,
          salary_stipend_range: "50,000 / month"
        });
      testRecordId = res.body.data.id;
    });

    it("6a: PUT updates experience, toggles is_current to false, and requires/saves end_date", async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .put(`/api/work-experience/${testRecordId}`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          company_name: "Razorpay Software Ltd",
          job_title: "Senior SDE Intern",
          is_current: false,
          end_date: "2024-12-31",
          salary_stipend_range: "65,000 / month",
          tags: ["Go", "Kafka", "PostgreSQL"]
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.company_name, "Razorpay Software Ltd");
      assert.strictEqual(res.body.data.job_title, "Senior SDE Intern");
      assert.strictEqual(res.body.data.is_current, false);
      assert.strictEqual(res.body.data.end_date, "2024-12-31");
      assert.strictEqual(res.body.data.salary_stipend_range, "65,000 / month");
      assert.deepStrictEqual(res.body.data.tags, ["Go", "Kafka", "PostgreSQL"]);
    });

    it("6b: PATCH allows partial update of fields without overwriting unmodified fields", async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .patch(`/api/work-experience/${testRecordId}`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          salary_stipend_range: "70,000 / month"
        });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.salary_stipend_range, "70,000 / month");
      // Unmodified fields preserved
      assert.strictEqual(res.body.data.company_name, "Razorpay");
      assert.strictEqual(res.body.data.is_current, true);
    });

    it("6c: PUT /:id returns 403 FORBIDDEN when attempting to update another student's record", async () => {
      const otherToken = getStudentAuthToken(OTHER_STUDENT_USER_ID, OTHER_STUDENT_ID);
      const res = await request(app)
        .put(`/api/work-experience/${testRecordId}`)
        .set("Authorization", `Bearer ${otherToken}`)
        .send({
          company_name: "Hijacked Corp"
        });

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });
  });

  // Scenario 7: DELETE (Cleanup)
  describe("Scenario 7: DELETE (Cleanup)", () => {
    let deleteRecordId = null;

    beforeEach(async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .post("/api/work-experience")
        .set("Authorization", `Bearer ${token}`)
        .send({
          company_name: "Cleanup Test Corp",
          company_sector: "Testing",
          job_title: "Test Intern",
          job_location: "Remote",
          position_type: "Internship",
          job_function: "QA",
          start_date: "2024-01-01",
          end_date: "2024-05-01",
          is_current: false,
          salary_stipend_range: "20k"
        });
      deleteRecordId = res.body.data.id;
    });

    it("7a: DELETE /:id deletes the record and returns 200 OK", async () => {
      const token = getStudentAuthToken();
      const res = await request(app)
        .delete(`/api/work-experience/${deleteRecordId}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.id, deleteRecordId);

      // Verify record is gone
      const getRes = await request(app)
        .get(`/api/work-experience/${deleteRecordId}`)
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(getRes.status, 404);
    });

    it("7b: DELETE /:id returns 403 FORBIDDEN when attempting to delete another student's record", async () => {
      const otherToken = getStudentAuthToken(OTHER_STUDENT_USER_ID, OTHER_STUDENT_ID);
      const res = await request(app)
        .delete(`/api/work-experience/${deleteRecordId}`)
        .set("Authorization", `Bearer ${otherToken}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.error.code, "FORBIDDEN");
    });
  });

  // Scenario 8: Auth Guard & Route Aliases
  describe("Scenario 8: Auth Guard & Route Aliases", () => {
    it("8a: rejects unauthenticated GET /api/work-experience with 401 MISSING_TOKEN", async () => {
      const res = await request(app).get("/api/work-experience");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "MISSING_TOKEN");
    });

    it("8b: rejects unauthenticated POST /api/work-experience with 401 MISSING_TOKEN", async () => {
      const res = await request(app)
        .post("/api/work-experience")
        .send({ company_name: "Test" });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "MISSING_TOKEN");
    });

    it("8c: rejects unauthenticated PUT /api/work-experience/:id with 401 MISSING_TOKEN", async () => {
      const res = await request(app)
        .put("/api/work-experience/some-id")
        .send({ company_name: "Test" });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "MISSING_TOKEN");
    });

    it("8d: rejects unauthenticated DELETE /api/work-experience/:id with 401 MISSING_TOKEN", async () => {
      const res = await request(app).delete("/api/work-experience/some-id");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "MISSING_TOKEN");
    });

    it("8e: rejects non-student callers (e.g. FPC) with 403 FORBIDDEN / INSUFFICIENT_ROLE", async () => {
      const fpcToken = getFpcAuthToken();
      const res = await request(app)
        .get("/api/work-experience")
        .set("Authorization", `Bearer ${fpcToken}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "INSUFFICIENT_ROLE");
    });

    it("8f: route aliases /api/internships, /api/experience, and /api/students/me/experience respond correctly", async () => {
      const token = getStudentAuthToken();

      const resInternships = await request(app)
        .get("/api/internships")
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(resInternships.status, 200);

      const resExperience = await request(app)
        .get("/api/experience")
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(resExperience.status, 200);

      const resMeExperience = await request(app)
        .get("/api/students/me/experience")
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(resMeExperience.status, 200);

      const resMeWorkExp = await request(app)
        .get("/api/students/me/work-experience")
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(resMeWorkExp.status, 200);
    });
  });
});
