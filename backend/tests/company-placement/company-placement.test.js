const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const app = require("../../src/app");
const prisma = require("../../src/config/prisma");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const COMPANY_ID = "99999999-9999-4999-8999-999999999999";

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

function mockAuth(role = "STUDENT") {
  stubMethod(prisma.user, "findUnique", async () => ({
    id: STUDENT_USER_ID,
    email: "student@cmrit.ac.in",
    role,
    isActive: true,
    collegeId: COLLEGE_ID,
    student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
  }));

  return signAccessToken({
    id: STUDENT_USER_ID,
    role,
    collegeId: COLLEGE_ID,
    studentId: STUDENT_ID
  });
}

describe("Companies, Placements & Health Modules", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Companies API", () => {
    it("rejects unauthenticated requests to /api/companies with 401", async () => {
      const res = await request(app).get("/api/companies");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("returns list of companies with standardized envelope for authenticated user", async () => {
      const token = mockAuth();

      stubMethod(prisma.company, "findMany", async () => [
        {
          id: COMPANY_ID,
          name: "Acme Corp",
          website: "https://acme.example.com",
          location: "Bengaluru",
          drives: []
        }
      ]);

      const res = await request(app)
        .get("/api/companies")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(Array.isArray(res.body.data), true);
      assert.strictEqual(res.body.data.length, 1);
      assert.strictEqual(res.body.data[0].name, "Acme Corp");
    });

    it("returns company by ID for authenticated user", async () => {
      const token = mockAuth();

      stubMethod(prisma.company, "findUnique", async () => ({
        id: COMPANY_ID,
        name: "Acme Corp",
        website: "https://acme.example.com",
        location: "Bengaluru",
        drives: []
      }));

      const res = await request(app)
        .get(`/api/companies/${COMPANY_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.id, COMPANY_ID);
    });

    it("returns 404 when company does not exist", async () => {
      const token = mockAuth();

      stubMethod(prisma.company, "findUnique", async () => null);

      const res = await request(app)
        .get(`/api/companies/${COMPANY_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "COMPANY_NOT_FOUND");
    });
  });

  describe("Placements API", () => {
    it("rejects unauthenticated requests to /api/placements/stats with 401", async () => {
      const res = await request(app).get("/api/placements/stats");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("returns calculated placement statistics for authenticated user", async () => {
      const token = mockAuth();

      stubMethod(prisma.student, "count", async () => 100);
      stubMethod(prisma.application, "findMany", async (args) => {
        if (args.distinct) {
          return [{ studentId: "s1" }, { studentId: "s2" }];
        }
        return [
          { drive: { packageLPA: 12.5 } },
          { drive: { packageLPA: 8.5 } }
        ];
      });
      stubMethod(prisma.company, "count", async () => 10);

      const res = await request(app)
        .get("/api/placements/stats")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.totalStudents, 100);
      assert.strictEqual(res.body.data.placedStudents, 2);
      assert.strictEqual(res.body.data.placementPercentage, 2);
      assert.strictEqual(res.body.data.totalCompanies, 10);
      assert.strictEqual(res.body.data.highestPackage, 12.5);
      assert.strictEqual(res.body.data.averagePackage, 10.5);
    });
  });

  describe("Health API", () => {
    it("returns healthy status on /health without authentication", async () => {
      stubMethod(prisma, "$queryRaw", async () => [{ "?column?": 1 }]);

      const res = await request(app).get("/health");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.database, "connected");
    });

    it("returns healthy status on /api/health", async () => {
      const res = await request(app).get("/api/health");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.status, "OK");
    });
  });
});
