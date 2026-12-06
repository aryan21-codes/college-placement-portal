process.env.NODE_ENV = "test";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const request = require("supertest");

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { resetAuthRateLimiters } = require("../../src/middleware/rate-limit.middleware");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const NEW_USER_ID = "33333333-3333-4333-8333-333333333333";
const NEW_STUDENT_ID = "44444444-4444-4444-8444-444444444444";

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

describe("Stage 3: Public Student Registration (POST /api/auth/register)", () => {
  afterEach(() => {
    restoreStubs();
    resetAuthRateLimiters();
  });

  const validRegistrationPayload = {
    email: "aarav.sharma@cmrit.ac.in",
    password: "Password@123",
    usn: "1CR22IS001",
    name: "Aarav Sharma",
    branch: "Information Science and Engineering",
    department: "ISE",
    phoneNumber: "+919876543210",
    dateOfBirth: "2004-05-15",
    gender: "MALE"
  };

  it("successfully registers a new student with transactionally created User, Student, and ProfileFieldStatus", async () => {
    let createdUserData = null;
    let createdStudentData = null;
    let createdFieldStatuses = null;

    stubMethod(prisma.college, "findUnique", async ({ where }) => {
      if (where.code === "CITB_0" || where.code === "CMRIT" || where.id === COLLEGE_ID) {
        return { id: COLLEGE_ID, code: "CITB_0", name: "CMR Institute of Technology" };
      }
      return null;
    });

    stubMethod(prisma.user, "findUnique", async () => null);
    stubMethod(prisma.student, "findUnique", async () => null);

    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        user: {
          create: async ({ data }) => {
            createdUserData = data;
            return { id: NEW_USER_ID, ...data };
          }
        },
        student: {
          create: async ({ data }) => {
            createdStudentData = data;
            return { id: NEW_STUDENT_ID, ...data };
          },
          findUnique: async () => ({
            id: NEW_STUDENT_ID,
            userId: NEW_USER_ID,
            usn: "1CR22IS001",
            name: "Aarav Sharma",
            branch: "Information Science and Engineering",
            department: "ISE",
            batch: null,
            cgpa: null,
            collegeId: COLLEGE_ID,
            phoneNumber: "+919876543210",
            profileImageUrl: null,
            dateOfBirth: new Date("2004-05-15T00:00:00.000Z"),
            gender: "MALE",
            admissionYear: null,
            currentSemester: null,
            identityVerified: false,
            user: {
              id: NEW_USER_ID,
              email: "aarav.sharma@cmrit.ac.in",
              role: "STUDENT",
              isActive: true,
              collegeId: COLLEGE_ID
            },
            college: { id: COLLEGE_ID, code: "CITB_0", name: "CMR Institute of Technology" },
            fieldStatuses: [],
            educationRecords: [],
            profileChangeRequests: []
          })
        },
        profileFieldStatus: {
          createMany: async ({ data }) => {
            createdFieldStatuses = data;
            return { count: data.length };
          }
        }
      };
      return callback(tx);
    });

    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegistrationPayload);

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.accessToken);
    assert.equal(res.body.data.user.role, "STUDENT");
    assert.equal(res.body.data.user.email, "aarav.sharma@cmrit.ac.in");
    assert.equal(res.body.data.student.usn, "1CR22IS001");
    assert.equal(res.body.data.student.batch, null);
    assert.equal(res.body.data.student.cgpa, null);

    // Verify User record assertions
    assert.ok(createdUserData);
    assert.equal(createdUserData.role, "STUDENT");
    assert.equal(createdUserData.email, "aarav.sharma@cmrit.ac.in");
    assert.ok(createdUserData.passwordHash);

    // Verify Student record assertions (batch and cgpa are strictly null)
    assert.ok(createdStudentData);
    assert.equal(createdStudentData.batch, null);
    assert.equal(createdStudentData.cgpa, null);
    assert.equal(createdStudentData.usn, "1CR22IS001");

    // Verify ProfileFieldStatus records were created
    assert.ok(createdFieldStatuses && createdFieldStatuses.length > 0);
    const phoneStatus = createdFieldStatuses.find((f) => f.fieldName === "PHONE_NUMBER");
    assert.ok(phoneStatus);
    assert.equal(phoneStatus.isVerified, false, "Submitted phone must NOT be marked verified");
  });

  it("strictly assigns STUDENT role server-side even if client passes role: 'ADMIN'", async () => {
    let assignedRole = null;

    stubMethod(prisma.college, "findUnique", async () => ({
      id: COLLEGE_ID,
      code: "CITB_0",
      name: "CMR Institute of Technology"
    }));
    stubMethod(prisma.user, "findUnique", async () => null);
    stubMethod(prisma.student, "findUnique", async () => null);

    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        user: {
          create: async ({ data }) => {
            assignedRole = data.role;
            return { id: NEW_USER_ID, ...data };
          }
        },
        student: {
          create: async ({ data }) => ({ id: NEW_STUDENT_ID, ...data }),
          findUnique: async () => ({
            id: NEW_STUDENT_ID,
            userId: NEW_USER_ID,
            usn: "1CR22IS002",
            name: "Sneha Rao",
            branch: "ISE",
            batch: null,
            cgpa: null,
            collegeId: COLLEGE_ID,
            user: { id: NEW_USER_ID, email: "sneha@cmrit.ac.in", role: "STUDENT" },
            fieldStatuses: []
          })
        },
        profileFieldStatus: {
          createMany: async () => ({ count: 5 })
        }
      };
      return callback(tx);
    });

    const res = await request(app)
      .post("/api/auth/register")
      .send({
        ...validRegistrationPayload,
        usn: "1CR22IS002",
        email: "sneha@cmrit.ac.in",
        role: "ADMIN" // Attempt to elevate role
      });

    assert.equal(res.status, 201);
    assert.equal(assignedRole, "STUDENT");
    assert.equal(res.body.data.user.role, "STUDENT");
  });

  it("rejects duplicate email with 409 EMAIL_ALREADY_EXISTS", async () => {
    stubMethod(prisma.college, "findUnique", async () => ({
      id: COLLEGE_ID,
      code: "CITB_0",
      name: "CMR Institute of Technology"
    }));

    stubMethod(prisma.user, "findUnique", async ({ where }) => {
      if (where.email === "aarav.sharma@cmrit.ac.in") {
        return { id: "existing-user", email: where.email };
      }
      return null;
    });

    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegistrationPayload);

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "EMAIL_ALREADY_EXISTS");
  });

  it("rejects duplicate USN with 409 USN_ALREADY_EXISTS", async () => {
    stubMethod(prisma.college, "findUnique", async () => ({
      id: COLLEGE_ID,
      code: "CITB_0",
      name: "CMR Institute of Technology"
    }));

    stubMethod(prisma.user, "findUnique", async () => null);
    stubMethod(prisma.student, "findUnique", async ({ where }) => {
      if (where.usn === "1CR22IS001") {
        return { id: "existing-student", usn: where.usn };
      }
      return null;
    });

    const res = await request(app)
      .post("/api/auth/register")
      .send(validRegistrationPayload);

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "USN_ALREADY_EXISTS");
  });

  it("rejects non-existent collegeId with 404 COLLEGE_NOT_FOUND", async () => {
    const bogusCollegeId = "00000000-0000-4000-8000-000000000099";
    stubMethod(prisma.college, "findUnique", async () => null);

    const res = await request(app)
      .post("/api/auth/register")
      .send({
        ...validRegistrationPayload,
        collegeId: bogusCollegeId
      });

    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, "COLLEGE_NOT_FOUND");
  });

  it("rejects missing required fields with 400 VALIDATION_ERROR", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({
        email: "incomplete@example.com"
        // missing password, usn, name, branch
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  });

  it("allows newly registered student to log in via /api/auth/login", async () => {
    const password = "Password@123";
    const passwordHash = await bcrypt.hash(password, 4);

    stubMethod(prisma.user, "findUnique", async ({ where }) => {
      if (where.email === "aarav.sharma@cmrit.ac.in") {
        return {
          id: NEW_USER_ID,
          email: "aarav.sharma@cmrit.ac.in",
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: COLLEGE_ID,
          student: {
            id: NEW_STUDENT_ID,
            usn: "1CR22IS001",
            name: "Aarav Sharma",
            branch: "ISE",
            batch: null,
            cgpa: null,
            collegeId: COLLEGE_ID
          }
        };
      }
      return null;
    });

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "aarav.sharma@cmrit.ac.in", password });

    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.success, true);
    assert.ok(loginRes.body.data.accessToken);
    assert.equal(loginRes.body.data.user.role, "STUDENT");
  });

  it("ensures administrative student creation route (POST /api/students) remains protected with 401", async () => {
    const res = await request(app)
      .post("/api/students")
      .send(validRegistrationPayload);

    assert.equal(res.status, 401);
  });

  it("enforces registerIpRateLimiter on /api/auth/register with headers and 429 without blocking /api/auth/login", async () => {
    const env = require("../../src/config/env");
    const password = "Password@123";
    const passwordHash = await bcrypt.hash(password, 4);

    stubMethod(prisma.user, "findUnique", async ({ where }) => {
      if (where.email === "aarav.sharma@cmrit.ac.in") {
        return {
          id: NEW_USER_ID,
          email: "aarav.sharma@cmrit.ac.in",
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: COLLEGE_ID,
          student: {
            id: NEW_STUDENT_ID,
            usn: "1CR22IS001",
            name: "Aarav Sharma",
            branch: "ISE",
            batch: null,
            cgpa: null,
            collegeId: COLLEGE_ID
          }
        };
      }
      return null;
    });

    for (let i = 0; i < env.authRegisterIpRateLimitMax; i += 1) {
      const attempt = await request(app)
        .post("/api/auth/register")
        .send({ email: "incomplete@example.com" });
      assert.equal(attempt.status, 400);
      assert.equal(attempt.headers["x-ratelimit-limit"], String(env.authRegisterIpRateLimitMax));
      assert.equal(
        attempt.headers["x-ratelimit-remaining"],
        String(env.authRegisterIpRateLimitMax - (i + 1))
      );
    }

    const blockedRegister = await request(app)
      .post("/api/auth/register")
      .send({ email: "incomplete@example.com" });
    assert.equal(blockedRegister.status, 429);
    assert.equal(blockedRegister.body.error.code, "RATE_LIMIT_EXCEEDED");
    assert.ok(Number(blockedRegister.headers["retry-after"]) >= 1);

    // Exhausting registerIpRateLimiter must not block login from the same IP
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "aarav.sharma@cmrit.ac.in", password });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.data.accessToken);
  });

  it("allows /api/auth/register to succeed even when loginIpRateLimiter is exhausted", async () => {
    const env = require("../../src/config/env");

    stubMethod(prisma.user, "findUnique", async () => null);

    for (let i = 0; i < env.authLoginIpRateLimitMax; i += 1) {
      const attempt = await request(app)
        .post("/api/auth/login")
        .send({ email: `user${i}@cmrit.ac.in`, password: "WrongPassword" });
      assert.equal(attempt.status, 401);
    }

    const blockedLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "another@cmrit.ac.in", password: "WrongPassword" });
    assert.equal(blockedLogin.status, 429);

    // Exhausting loginIpRateLimiter must not block registration from the same IP
    const regAttempt = await request(app)
      .post("/api/auth/register")
      .send({ email: "incomplete@example.com" });
    assert.equal(regAttempt.status, 400);
    assert.equal(regAttempt.body.error.code, "VALIDATION_ERROR");
  });
});
