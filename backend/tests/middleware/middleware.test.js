process.env.NODE_ENV = "test";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const jwt = require("jsonwebtoken");

const env = require("../../src/config/env");
const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");
const { requireRoles, assertCollegeAccess } = require("../../src/middleware/role.middleware");
const ApiError = require("../../src/utils/ApiError");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_COLLEGE_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";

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

describe("Middleware: Auth, Role, Validation, Error, NotFound", () => {
  afterEach(() => {
    restoreStubs();
  });

  it("returns 401 when Authorization header is missing", async () => {
    const res = await request(app).get("/api/auth/me");
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, "MISSING_TOKEN");
  });

  it("returns 401 when Bearer token is invalid or expired", async () => {
    const expiredToken = jwt.sign({ sub: USER_ID, role: "STUDENT" }, env.jwtSecret, {
      expiresIn: "-10s",
      issuer: "college-placement-portal"
    });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${expiredToken}`);

    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "TOKEN_EXPIRED");
  });

  it("returns 403 when user account is inactive", async () => {
    const token = signAccessToken({
      id: USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "student@cmrit.ac.in",
      role: "STUDENT",
      isActive: false,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "ACCOUNT_INACTIVE");
  });

  it("returns 403 when a STUDENT attempts to access an FPC route", async () => {
    const token = signAccessToken({
      id: USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "student@cmrit.ac.in",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    const res = await request(app)
      .get("/api/students")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "INSUFFICIENT_ROLE");
  });

  it("rejects FPC without an assigned collegeId", () => {
    const guard = requireRoles("FPC");
    let capturedError = null;
    guard({ user: { id: USER_ID, role: "FPC", collegeId: null } }, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError instanceof ApiError);
    assert.equal(capturedError.statusCode, 403);
    assert.equal(capturedError.code, "COLLEGE_SCOPE_REQUIRED");
  });

  it("enforces cross-college isolation in assertCollegeAccess", () => {
    assert.throws(
      () => assertCollegeAccess({ role: "FPC", collegeId: COLLEGE_ID }, OTHER_COLLEGE_ID),
      (err) => err instanceof ApiError && err.statusCode === 403 && err.code === "CROSS_COLLEGE_ACCESS_DENIED"
    );

    assert.doesNotThrow(() =>
      assertCollegeAccess({ role: "FPC", collegeId: COLLEGE_ID }, COLLEGE_ID)
    );
    assert.doesNotThrow(() =>
      assertCollegeAccess({ role: "ADMIN", collegeId: null }, OTHER_COLLEGE_ID)
    );
  });

  it("returns 400 VALIDATION_ERROR for invalid UUID route param", async () => {
    const token = signAccessToken({
      id: USER_ID,
      role: "FPC",
      collegeId: COLLEGE_ID,
      studentId: null
    });

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "fpc@cmrit.ac.in",
      role: "FPC",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: null
    }));

    const res = await request(app)
      .get("/api/students/not-a-uuid")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  });

  it("returns 404 ROUTE_NOT_FOUND for unknown routes", async () => {
    const res = await request(app).get("/api/non-existent-endpoint");
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, "ROUTE_NOT_FOUND");
  });

  it("returns 400 INVALID_JSON for malformed JSON payloads", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email": "bad"');

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_JSON");
  });
});
