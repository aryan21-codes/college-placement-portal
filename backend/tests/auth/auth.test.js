process.env.NODE_ENV = "test";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const request = require("supertest");

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");
const { resetAuthRateLimiters } = require("../../src/middleware/rate-limit.middleware");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";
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

describe("Module 1: Unified Authentication (Student & FPC)", () => {
  afterEach(() => {
    restoreStubs();
    resetAuthRateLimiters();
  });

  it("allows STUDENT login with primary email and excludes password fields", async () => {
    const hash = await bcrypt.hash("StrongPass123", 4);

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "rahul@cmrit.ac.in",
      password: hash,
      passwordHash: hash,
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
      student: {
        id: STUDENT_ID,
        usn: "1CM24IS001",
        name: "Rahul Sharma",
        branch: "ISE",
        department: "ISE",
        batch: 2028,
        cgpa: 8.5,
        collegeId: COLLEGE_ID,
        personalEmail: "rahul@gmail.com",
        phoneNumber: "+919876543210",
        profileImageUrl: null,
        college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
        fieldStatuses: []
      },
      createdAt: new Date(),
      updatedAt: new Date()
    }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "Rahul@CMRIT.ac.in", password: "StrongPass123" });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.accessToken);
    assert.equal(res.body.data.user.role, "STUDENT");
    assert.equal(res.body.data.user.studentId, STUDENT_ID);
    assert.equal(res.body.data.user.password, undefined);
    assert.equal(res.body.data.user.passwordHash, undefined);
  });

  it("allows STUDENT login with verified personal email", async () => {
    const hash = await bcrypt.hash("StrongPass123", 4);

    stubMethod(prisma.user, "findUnique", async () => null);
    stubMethod(prisma.student, "findUnique", async () => ({
      id: STUDENT_ID,
      usn: "1CM24IS001",
      name: "Rahul Sharma",
      branch: "ISE",
      department: "ISE",
      batch: 2028,
      cgpa: 8.5,
      collegeId: COLLEGE_ID,
      personalEmail: "rahul@gmail.com",
      phoneNumber: "+919876543210",
      profileImageUrl: null,
      college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
      fieldStatuses: [{ fieldName: "PERSONAL_EMAIL", isVerified: true }],
      user: {
        id: USER_ID,
        email: "rahul@cmrit.ac.in",
        password: hash,
        passwordHash: hash,
        role: "STUDENT",
        isActive: true,
        collegeId: COLLEGE_ID,
        college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
        createdAt: new Date(),
        updatedAt: new Date()
      }
    }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "rahul@gmail.com", password: "StrongPass123" });

    assert.equal(res.status, 200);
    assert.ok(res.body.data.accessToken);
    assert.equal(res.body.data.user.email, "rahul@cmrit.ac.in");
  });

  it("blocks STUDENT login with unverified personal email when password matches", async () => {
    const hash = await bcrypt.hash("StrongPass123", 4);

    stubMethod(prisma.user, "findUnique", async () => null);
    stubMethod(prisma.student, "findUnique", async () => ({
      id: STUDENT_ID,
      personalEmail: "unverified@gmail.com",
      fieldStatuses: [{ fieldName: "PERSONAL_EMAIL", isVerified: false }],
      user: {
        id: USER_ID,
        email: "rahul@cmrit.ac.in",
        password: hash,
        passwordHash: hash,
        role: "STUDENT",
        isActive: true,
        collegeId: COLLEGE_ID
      }
    }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "unverified@gmail.com", password: "StrongPass123" });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "PERSONAL_EMAIL_UNVERIFIED");
  });

  it("allows FPC login through the same authentication endpoint", async () => {
    const hash = await bcrypt.hash("FpcSecret123", 4);

    stubMethod(prisma.user, "findUnique", async () => ({
      id: FPC_USER_ID,
      email: "fpc@cmrit.ac.in",
      password: hash,
      passwordHash: hash,
      role: "FPC",
      isActive: true,
      collegeId: COLLEGE_ID,
      college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
      student: null,
      createdAt: new Date(),
      updatedAt: new Date()
    }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "fpc@cmrit.ac.in", password: "FpcSecret123" });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, "FPC");
    assert.equal(res.body.data.user.collegeId, COLLEGE_ID);
    assert.equal(res.body.data.user.studentId, null);
  });

  it("returns 401 for wrong password", async () => {
    const hash = await bcrypt.hash("CorrectPass123", 4);

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "rahul@cmrit.ac.in",
      password: hash,
      passwordHash: hash,
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: null
    }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "rahul@cmrit.ac.in", password: "WrongPassword" });

    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "INVALID_CREDENTIALS");
  });

  it("allows authenticated user to fetch /api/auth/me and change password", async () => {
    const hash = await bcrypt.hash("OldPassword123", 4);
    const token = signAccessToken({
      id: USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "rahul@cmrit.ac.in",
      password: hash,
      passwordHash: hash,
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID, usn: "1CM24IS001", name: "Rahul" }
    }));

    let updatedData = null;
    stubMethod(prisma.user, "update", async ({ data }) => {
      updatedData = data;
      return { id: USER_ID };
    });

    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.email, "rahul@cmrit.ac.in");

    const changeRes = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "OldPassword123", newPassword: "NewPassword456" });

    assert.equal(changeRes.status, 200);
    assert.ok(updatedData.passwordHash);
    assert.equal(updatedData.password, updatedData.passwordHash);
    assert.equal(await bcrypt.compare("NewPassword456", updatedData.passwordHash), true);
  });

  it("blocks inactive accounts at /api/auth/login with 403 ACCOUNT_INACTIVE", async () => {
    const hash = await bcrypt.hash("ValidPass123", 4);
    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "inactive@cmrit.ac.in",
      password: hash,
      passwordHash: hash,
      role: "STUDENT",
      isActive: false,
      collegeId: COLLEGE_ID,
      student: null
    }));

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "inactive@cmrit.ac.in", password: "ValidPass123" });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "ACCOUNT_INACTIVE");
  });

  it("enforces rate limiting on /api/auth/login and /api/auth/change-password with Retry-After", async () => {
    const env = require("../../src/config/env");
    const hash = await bcrypt.hash("OldPassword123", 4);

    stubMethod(prisma.user, "findUnique", async () => ({
      id: USER_ID,
      email: "ratelimit@cmrit.ac.in",
      password: hash,
      passwordHash: hash,
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    for (let i = 0; i < env.authLoginRateLimitMax; i += 1) {
      const attempt = await request(app)
        .post("/api/auth/login")
        .send({ email: "ratelimit@cmrit.ac.in", password: "WrongPassword" });
      assert.equal(attempt.status, 401);
      assert.ok(attempt.headers["x-ratelimit-limit"]);
    }

    const blockedLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "ratelimit@cmrit.ac.in", password: "WrongPassword" });
    assert.equal(blockedLogin.status, 429);
    assert.equal(blockedLogin.body.error.code, "RATE_LIMIT_EXCEEDED");
    assert.ok(Number(blockedLogin.headers["retry-after"]) >= 1);

    const token = signAccessToken({
      id: USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    for (let i = 0; i < env.authPasswordChangeRateLimitMax; i += 1) {
      const attempt = await request(app)
        .post("/api/auth/change-password")
        .set("Authorization", `Bearer ${token}`)
        .send({ currentPassword: "WrongCurrentPassword", newPassword: "NewPassword456" });
      assert.equal(attempt.status, 401);
    }

    const blockedPwChange = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: "WrongCurrentPassword", newPassword: "NewPassword456" });
    assert.equal(blockedPwChange.status, 429);
    assert.equal(blockedPwChange.body.error.code, "RATE_LIMIT_EXCEEDED");
    assert.ok(Number(blockedPwChange.headers["retry-after"]) >= 1);
  });
});
