process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "MOCK_EMAIL_PROVIDER";
process.env.AUTH_PASSWORD_RESET_IP_RATE_LIMIT_MAX = "100";
process.env.AUTH_PASSWORD_RESET_EMAIL_RATE_LIMIT_MAX = "100";

const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const RUN_DB_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === "1";

if (RUN_DB_TESTS && process.env.DATABASE_URL?.includes("neon.tech")) {
  throw new Error(
    "SAFETY_ERROR: Refusing to run destructive integration tests against a shared Neon database."
  );
}

const prisma = require("../../src/config/prisma");
const env = require("../../src/config/env");
const app = require("../../src/app");
const { hashPassword, comparePassword } = require("../../src/utils/password");
const { hashRateLimitKey } = require("../../src/utils/otp");
const { resetAuthRateLimiters } = require("../../src/middleware/rate-limit.middleware");
const {
  getLastDeliveredEmailOtpForTest,
  clearDeliveredEmailOtpsForTest
} = require("../../src/providers/notifications/email-delivery.provider");

describe(
  "Forgot Password PostgreSQL Integration Tests",
  { skip: !RUN_DB_TESTS ? "Set RUN_DB_INTEGRATION_TESTS=1 against local PostgreSQL" : false },
  () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const initialPassword = "InitialPass@123";
    let baselineCounts;
    let college;
    let studentUser;
    let studentProfile;
    let fpcUser;
    let adminUser;
    const testEmails = [];

    before(async () => {
      baselineCounts = {
        users: await prisma.user.count(),
        students: await prisma.student.count(),
        applications: await prisma.application.count(),
        colleges: await prisma.college.count()
      };

      const passwordHash = await hashPassword(initialPassword);

      college = await prisma.college.create({
        data: {
          name: `Test College PW Reset ${suffix}`,
          code: `TCPR_${suffix}`,
          city: "Bengaluru",
          state: "Karnataka"
        }
      });

      const studentEmail = `pw.student.${suffix}@test-pwr.edu`;
      const fpcEmail = `pw.fpc.${suffix}@test-pwr.edu`;
      const adminEmail = `pw.admin.${suffix}@test-pwr.edu`;
      testEmails.push(studentEmail, fpcEmail, adminEmail);

      studentUser = await prisma.user.create({
        data: {
          email: studentEmail,
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: college.id
        }
      });

      studentProfile = await prisma.student.create({
        data: {
          userId: studentUser.id,
          usn: `1CMPR${suffix.slice(-5)}`,
          name: "PW Reset Student",
          branch: "ISE",
          department: "ISE",
          collegeId: college.id
        }
      });

      fpcUser = await prisma.user.create({
        data: {
          email: fpcEmail,
          password: passwordHash,
          passwordHash,
          role: "FPC",
          isActive: true,
          collegeId: college.id
        }
      });

      adminUser = await prisma.user.create({
        data: {
          email: adminEmail,
          password: passwordHash,
          passwordHash,
          role: "ADMIN",
          isActive: true,
          collegeId: null
        }
      });
    });

    afterEach(() => {
      clearDeliveredEmailOtpsForTest();
      resetAuthRateLimiters();
    });

    after(async () => {
      const userIds = [studentUser?.id, fpcUser?.id, adminUser?.id].filter(Boolean);
      if (userIds.length > 0) {
        await prisma.passwordResetChallenge.deleteMany({
          where: { userId: { in: userIds } }
        });
      }
      if (studentProfile?.id) {
        await prisma.student.deleteMany({ where: { id: studentProfile.id } });
      }
      if (userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (college?.id) {
        await prisma.college.deleteMany({ where: { id: college.id } });
      }

      // Clean up test rate-limit buckets created for test emails
      const emailBucketKeys = testEmails.map(
        (e) => `pw_reset_email:${hashRateLimitKey(e.toLowerCase(), env.otpHashSecret)}`
      );
      await prisma.otpRateLimitBucket.deleteMany({
        where: { key: { in: emailBucketKeys } }
      });

      const afterCounts = {
        users: await prisma.user.count(),
        students: await prisma.student.count(),
        applications: await prisma.application.count(),
        colleges: await prisma.college.count()
      };
      assert.deepEqual(afterCounts, baselineCounts);
      await prisma.$disconnect();
    });

    it("creates hashed PasswordResetChallenge in PostgreSQL, delivers OTP via mock provider, and revokes previous challenges", async () => {
      const firstRes = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: studentUser.email });
      assert.equal(firstRes.status, 200);
      assert.equal(firstRes.body.data.requested, true);

      const firstDelivered = getLastDeliveredEmailOtpForTest(studentUser.email);
      assert.ok(firstDelivered);
      assert.match(firstDelivered.otp, /^\d{6}$/);

      const rowsAfterFirst = await prisma.passwordResetChallenge.findMany({
        where: { userId: studentUser.id },
        orderBy: { createdAt: "asc" }
      });
      assert.equal(rowsAfterFirst.length, 1);
      assert.notEqual(rowsAfterFirst[0].otpHash, firstDelivered.otp);
      assert.match(rowsAfterFirst[0].otpHash, /^[a-f0-9]{64}$/);
      assert.equal(rowsAfterFirst[0].consumedAt, null);
      assert.equal(rowsAfterFirst[0].revokedAt, null);

      // Request a second challenge -> first must be revoked
      const secondRes = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: studentUser.email });
      assert.equal(secondRes.status, 200);

      const rowsAfterSecond = await prisma.passwordResetChallenge.findMany({
        where: { userId: studentUser.id },
        orderBy: { createdAt: "asc" }
      });
      assert.equal(rowsAfterSecond.length, 2);
      assert.ok(rowsAfterSecond[0].revokedAt instanceof Date);
      assert.equal(rowsAfterSecond[1].revokedAt, null);
      assert.equal(rowsAfterSecond[1].consumedAt, null);
    });

    it("rejects and revokes expired challenges in PostgreSQL", async () => {
      await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: studentUser.email });

      const delivered = getLastDeliveredEmailOtpForTest(studentUser.email);
      const active = await prisma.passwordResetChallenge.findFirst({
        where: { userId: studentUser.id, consumedAt: null, revokedAt: null }
      });
      assert.ok(active);

      await prisma.passwordResetChallenge.update({
        where: { id: active.id },
        data: { expiresAt: new Date(Date.now() - 60_000) }
      });

      const resetRes = await request(app)
        .post("/api/auth/reset-password")
        .send({
          email: studentUser.email,
          otp: delivered.otp,
          newPassword: "ExpiredAttempt@123"
        });
      assert.equal(resetRes.status, 400);
      assert.equal(resetRes.body.error.code, "INVALID_OR_EXPIRED_RESET_CODE");

      const refreshed = await prisma.passwordResetChallenge.findUnique({
        where: { id: active.id }
      });
      assert.ok(refreshed.revokedAt instanceof Date);
    });

    it("persists incorrect OTP attempts and revokes challenge after maxAttempts", async () => {
      await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: studentUser.email });

      const active = await prisma.passwordResetChallenge.findFirst({
        where: { userId: studentUser.id, consumedAt: null, revokedAt: null }
      });
      assert.ok(active);

      for (let i = 1; i < active.maxAttempts; i += 1) {
        const res = await request(app)
          .post("/api/auth/reset-password")
          .send({
            email: studentUser.email,
            otp: "000000",
            newPassword: "WrongOtpAttempt@123"
          });
        assert.equal(res.status, 400);

        const row = await prisma.passwordResetChallenge.findUnique({ where: { id: active.id } });
        assert.equal(row.attempts, i);
        assert.equal(row.revokedAt, null);
      }

      const maxRes = await request(app)
        .post("/api/auth/reset-password")
        .send({
          email: studentUser.email,
          otp: "000000",
          newPassword: "WrongOtpAttempt@123"
        });
      assert.equal(maxRes.status, 429);
      assert.equal(maxRes.body.error.code, "MAX_ATTEMPTS_EXCEEDED");

      const finalRow = await prisma.passwordResetChallenge.findUnique({ where: { id: active.id } });
      assert.equal(finalRow.attempts, active.maxAttempts);
      assert.ok(finalRow.revokedAt instanceof Date);
    });

    it("supports full password recovery for STUDENT, FPC, and ADMIN, updates both password fields, rejects reuse, and verifies login", async () => {
      for (const [idx, user] of [studentUser, fpcUser, adminUser].entries()) {
        const nextPassword = `RecoveredPass${idx}@2026`;

        const forgotRes = await request(app)
          .post("/api/auth/forgot-password")
          .send({ email: user.email });
        assert.equal(forgotRes.status, 200);

        const delivered = getLastDeliveredEmailOtpForTest(user.email);
        assert.ok(delivered);

        const resetRes = await request(app)
          .post("/api/auth/reset-password")
          .send({
            email: user.email,
            otp: delivered.otp,
            newPassword: nextPassword
          });
        assert.equal(resetRes.status, 200);
        assert.equal(resetRes.body.data.passwordReset, true);

        const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
        assert.equal(dbUser.password, dbUser.passwordHash);
        assert.equal(await comparePassword(nextPassword, dbUser.passwordHash), true);

        const consumedRow = await prisma.passwordResetChallenge.findUnique({
          where: { id: delivered.challengeId }
        });
        assert.ok(consumedRow.consumedAt instanceof Date);

        // Old password no longer works
        const oldLogin = await request(app)
          .post("/api/auth/login")
          .send({ email: user.email, password: initialPassword });
        assert.equal(oldLogin.status, 401);

        // New password works
        const newLogin = await request(app)
          .post("/api/auth/login")
          .send({ email: user.email, password: nextPassword });
        assert.equal(newLogin.status, 200);
        assert.equal(newLogin.body.data.user.role, user.role);

        // Reusing same OTP fails
        const replayRes = await request(app)
          .post("/api/auth/reset-password")
          .send({
            email: user.email,
            otp: delivered.otp,
            newPassword: "ReplayPassword@2026"
          });
        assert.equal(replayRes.status, 400);
        assert.equal(replayRes.body.error.code, "INVALID_OR_EXPIRED_RESET_CODE");
      }
    });

    it("enforces concurrency safety on forgot-password creation, reset consumption, and invalid attempts", async () => {
      // 1. Concurrent forgot-password requests -> at most 1 active challenge
      const forgotPair = await Promise.all([
        request(app).post("/api/auth/forgot-password").send({ email: studentUser.email }),
        request(app).post("/api/auth/forgot-password").send({ email: studentUser.email })
      ]);
      assert.equal(forgotPair[0].status, 200);
      assert.equal(forgotPair[1].status, 200);

      const activeRows = await prisma.passwordResetChallenge.findMany({
        where: { userId: studentUser.id, consumedAt: null, revokedAt: null }
      });
      assert.equal(activeRows.length, 1);

      const delivered = getLastDeliveredEmailOtpForTest(studentUser.email);

      // 2. Two simultaneous valid reset requests -> strictly 1 succeeds
      const resetPair = await Promise.all([
        request(app).post("/api/auth/reset-password").send({
          email: studentUser.email,
          otp: delivered.otp,
          newPassword: "ConcurrentWin1@2026"
        }),
        request(app).post("/api/auth/reset-password").send({
          email: studentUser.email,
          otp: delivered.otp,
          newPassword: "ConcurrentWin2@2026"
        })
      ]);
      const statuses = resetPair.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 400]);

      // 3. Concurrent invalid attempts cannot bypass maxAttempts
      await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: fpcUser.email });
      const activeFpc = await prisma.passwordResetChallenge.findFirst({
        where: { userId: fpcUser.id, consumedAt: null, revokedAt: null }
      });
      assert.ok(activeFpc);

      await Promise.all(
        Array.from({ length: 6 }, () =>
          request(app).post("/api/auth/reset-password").send({
            email: fpcUser.email,
            otp: "000000",
            newPassword: "ConcurrentInvalid@2026"
          })
        )
      );

      const fpcAfter = await prisma.passwordResetChallenge.findUnique({
        where: { id: activeFpc.id }
      });
      assert.equal(fpcAfter.attempts, activeFpc.maxAttempts);
      assert.ok(fpcAfter.revokedAt instanceof Date);
    });
  }
);
