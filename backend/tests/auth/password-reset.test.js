process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "MOCK_EMAIL_PROVIDER";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const defaultPrisma = require("../../src/config/prisma");
const env = require("../../src/config/env");
const app = require("../../src/app");
const { comparePassword } = require("../../src/utils/password");
const {
  MockEmailDeliveryProvider,
  getLastDeliveredEmailOtpForTest,
  clearDeliveredEmailOtpsForTest
} = require("../../src/providers/notifications/email-delivery.provider");
const { requestPasswordReset, resetPassword } = require("../../src/modules/auth/auth.service");

const USER_ID = "11111111-1111-4111-8111-111111111111";

function createInMemoryPrisma({
  users = [],
  challenges = []
} = {}) {
  const userMap = new Map(users.map((u) => [u.email.toLowerCase(), { ...u }]));
  const challengeRows = challenges.map((c) => ({ ...c }));
  const buckets = new Map();
  let lockChain = Promise.resolve();
  let challengeSeq = 1;

  const makeTx = () => ({
    $queryRaw: async (strings, ...values) => {
      const sql = strings.join("?");
      if (sql.includes('FROM "User"') && sql.includes("FOR UPDATE")) {
        const userId = values[0];
        const found = [...userMap.values()].find((u) => u.id === userId);
        return found ? [{ id: found.id }] : [];
      }
      if (sql.includes('FROM "PasswordResetChallenge"') && sql.includes("FOR UPDATE")) {
        const userId = values[0];
        return challengeRows
          .filter((c) => c.userId === userId && c.consumedAt === null && c.revokedAt === null)
          .map((c) => ({ ...c }));
      }
      return [];
    },
    passwordResetChallenge: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const row of challengeRows) {
          const matchId = where.id === undefined || row.id === where.id;
          const matchUser = where.userId === undefined || row.userId === where.userId;
          const matchConsumed = where.consumedAt === undefined || row.consumedAt === where.consumedAt;
          const matchRevoked = where.revokedAt === undefined || row.revokedAt === where.revokedAt;
          if (matchId && matchUser && matchConsumed && matchRevoked) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
      create: async ({ data }) => {
        // Enforce partial unique index in-memory
        const existingActive = challengeRows.find(
          (c) => c.userId === data.userId && c.consumedAt === null && c.revokedAt === null
        );
        if (existingActive) {
          const err = new Error("Unique constraint failed");
          err.code = "P2002";
          throw err;
        }
        const created = {
          id: `challenge-${challengeSeq++}`,
          attempts: 0,
          maxAttempts: data.maxAttempts ?? 5,
          consumedAt: null,
          revokedAt: null,
          createdAt: new Date(),
          ...data
        };
        challengeRows.push(created);
        return { ...created };
      }
    },
    user: {
      update: async ({ where, data }) => {
        const found = [...userMap.values()].find((u) => u.id === where.id);
        if (!found) throw new Error("User not found");
        Object.assign(found, data);
        return { ...found };
      }
    }
  });

  const prisma = {
    user: {
      findUnique: async ({ where }) => {
        const u = userMap.get(String(where.email || "").toLowerCase());
        return u ? { ...u } : null;
      }
    },
    passwordResetChallenge: {
      updateMany: makeTx().passwordResetChallenge.updateMany
    },
    $transaction: async (fn) => {
      // Serialize transactions like PostgreSQL FOR UPDATE row locks
      const run = lockChain.then(() => fn(makeTx()));
      lockChain = run.catch(() => {});
      return run;
    },
    _state: { userMap, challengeRows, buckets }
  };

  const rateLimiter = {
    consume: async (_p, { scope, identifier, windowSeconds, now = new Date() }) => {
      const key = `${scope}:${identifier}`;
      const existing = buckets.get(key);
      if (!existing || existing.expiresAt <= now) {
        const next = {
          count: 1,
          expiresAt: new Date(now.getTime() + windowSeconds * 1000)
        };
        buckets.set(key, next);
        return { ...next };
      }
      existing.count += 1;
      return { ...existing };
    }
  };

  return { prisma, rateLimiter };
}

describe("Forgot Password Service (requestPasswordReset & resetPassword)", () => {
  afterEach(() => {
    clearDeliveredEmailOtpsForTest();
  });

  it("generates a 6-digit OTP, stores only its HMAC hash, and delivers via MockEmailDeliveryProvider", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }]
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    const res = await requestPasswordReset(
      { email: "  Student@CMRIT.ac.in ", ip: "127.0.0.1" },
      { prisma, rateLimiter, emailProvider, now: new Date("2026-12-01T10:00:00Z") }
    );

    assert.equal(res.requested, true);
    assert.equal(prisma._state.challengeRows.length, 1);
    const stored = prisma._state.challengeRows[0];
    const delivered = getLastDeliveredEmailOtpForTest("student@cmrit.ac.in");
    assert.ok(delivered);
    assert.match(delivered.otp, /^\d{6}$/);
    assert.notEqual(stored.otpHash, delivered.otp);
    assert.match(stored.otpHash, /^[a-f0-9]{64}$/);
  });

  it("returns identical generic responses for missing and inactive accounts without creating challenges", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "inactive@cmrit.ac.in", role: "STUDENT", isActive: false, password: "old", passwordHash: "old" }]
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    const missingRes = await requestPasswordReset(
      { email: "nobody@cmrit.ac.in", ip: "127.0.0.1" },
      { prisma, rateLimiter, emailProvider }
    );
    const inactiveRes = await requestPasswordReset(
      { email: "inactive@cmrit.ac.in", ip: "127.0.0.1" },
      { prisma, rateLimiter, emailProvider }
    );

    assert.deepEqual(missingRes, inactiveRes);
    assert.equal(prisma._state.challengeRows.length, 0);
  });

  it("revokes the newly created challenge if email delivery fails", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }]
    });
    const failingProvider = new MockEmailDeliveryProvider({ nodeEnv: "test", shouldFail: true });

    await assert.rejects(
      () =>
        requestPasswordReset(
          { email: "student@cmrit.ac.in", ip: "127.0.0.1" },
          { prisma, rateLimiter, emailProvider: failingProvider }
        ),
      (err) => err.code === "EMAIL_DELIVERY_FAILED" && err.statusCode === 503
    );

    assert.equal(prisma._state.challengeRows.length, 1);
    assert.ok(prisma._state.challengeRows[0].revokedAt instanceof Date);
  });

  it("revokes previous unconsumed challenges (including expired ones) when issuing a new challenge", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }],
      challenges: [
        {
          id: "old-expired-challenge",
          userId: USER_ID,
          otpHash: "deadbeef".repeat(8),
          expiresAt: new Date("2026-12-01T09:00:00Z"),
          attempts: 0,
          maxAttempts: 5,
          consumedAt: null,
          revokedAt: null
        }
      ]
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    await requestPasswordReset(
      { email: "student@cmrit.ac.in", ip: "127.0.0.1" },
      { prisma, rateLimiter, emailProvider, now: new Date("2026-12-01T10:00:00Z") }
    );

    assert.equal(prisma._state.challengeRows.length, 2);
    assert.ok(prisma._state.challengeRows[0].revokedAt instanceof Date);
    assert.equal(prisma._state.challengeRows[1].revokedAt, null);
  });

  it("rejects expired challenges and commits their revocation", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }]
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    await requestPasswordReset(
      { email: "student@cmrit.ac.in", ip: "127.0.0.1" },
      { prisma, rateLimiter, emailProvider, now: new Date("2026-12-01T10:00:00Z"), otpExpirySeconds: 60 }
    );
    const delivered = getLastDeliveredEmailOtpForTest("student@cmrit.ac.in");

    await assert.rejects(
      () =>
        resetPassword(
          { email: "student@cmrit.ac.in", otp: delivered.otp, newPassword: "NewStrongPassword123" },
          { prisma, now: new Date("2026-12-01T10:05:00Z") }
        ),
      (err) => err.code === "INVALID_OR_EXPIRED_RESET_CODE"
    );

    assert.ok(prisma._state.challengeRows[0].revokedAt instanceof Date);
  });

  it("persists failed attempt increments and revokes challenge after maxAttempts", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }]
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    await requestPasswordReset(
      { email: "student@cmrit.ac.in", ip: "127.0.0.1" },
      { prisma, rateLimiter, emailProvider, maxAttempts: 2, now: new Date("2026-12-01T10:00:00Z") }
    );

    await assert.rejects(
      () =>
        resetPassword(
          { email: "student@cmrit.ac.in", otp: "000000", newPassword: "NewStrongPassword123" },
          { prisma, now: new Date("2026-12-01T10:01:00Z") }
        ),
      (err) => err.code === "INVALID_OR_EXPIRED_RESET_CODE"
    );
    assert.equal(prisma._state.challengeRows[0].attempts, 1);
    assert.equal(prisma._state.challengeRows[0].revokedAt, null);

    await assert.rejects(
      () =>
        resetPassword(
          { email: "student@cmrit.ac.in", otp: "000000", newPassword: "NewStrongPassword123" },
          { prisma, now: new Date("2026-12-01T10:01:30Z") }
        ),
      (err) => err.code === "MAX_ATTEMPTS_EXCEEDED" && err.statusCode === 429
    );
    assert.equal(prisma._state.challengeRows[0].attempts, 2);
    assert.ok(prisma._state.challengeRows[0].revokedAt instanceof Date);
  });

  it("resets password for STUDENT, FPC, and ADMIN, updates both password fields, and enforces one-time use", async () => {
    for (const [idx, role] of ["STUDENT", "FPC", "ADMIN"].entries()) {
      const email = `${role.toLowerCase()}@cmrit.ac.in`;
      const { prisma, rateLimiter } = createInMemoryPrisma({
        users: [{ id: `user-${idx}`, email, role, isActive: true, password: "old", passwordHash: "old" }]
      });
      const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

      await requestPasswordReset(
        { email, ip: "127.0.0.1" },
        { prisma, rateLimiter, emailProvider, now: new Date("2026-12-01T10:00:00Z") }
      );
      const delivered = getLastDeliveredEmailOtpForTest(email);

      const resetRes = await resetPassword(
        { email, otp: delivered.otp, newPassword: "BrandNewPassword!23" },
        { prisma, now: new Date("2026-12-01T10:02:00Z") }
      );
      assert.deepEqual(resetRes, { passwordReset: true });

      const updatedUser = prisma._state.userMap.get(email);
      assert.equal(updatedUser.password, updatedUser.passwordHash);
      assert.equal(await comparePassword("BrandNewPassword!23", updatedUser.passwordHash), true);
      assert.ok(prisma._state.challengeRows[0].consumedAt instanceof Date);

      // Replay must fail
      await assert.rejects(
        () =>
          resetPassword(
            { email, otp: delivered.otp, newPassword: "AnotherPassword!23" },
            { prisma, now: new Date("2026-12-01T10:03:00Z") }
          ),
        (err) => err.code === "INVALID_OR_EXPIRED_RESET_CODE"
      );
    }
  });

  it("enforces separate IP and email rate limits", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: []
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    // Exhaust email limit (max 2) using different IPs
    await requestPasswordReset(
      { email: "target@cmrit.ac.in", ip: "10.0.0.1" },
      { prisma, rateLimiter, emailProvider, emailRateLimitMax: 2, ipRateLimitMax: 10 }
    );
    await requestPasswordReset(
      { email: "target@cmrit.ac.in", ip: "10.0.0.2" },
      { prisma, rateLimiter, emailProvider, emailRateLimitMax: 2, ipRateLimitMax: 10 }
    );
    await assert.rejects(
      () =>
        requestPasswordReset(
          { email: "target@cmrit.ac.in", ip: "10.0.0.3" },
          { prisma, rateLimiter, emailProvider, emailRateLimitMax: 2, ipRateLimitMax: 10 }
        ),
      (err) => err.code === "RATE_LIMIT_EXCEEDED" && err.statusCode === 429
    );

    // Exhaust IP limit (max 2) using different emails
    await requestPasswordReset(
      { email: "a@cmrit.ac.in", ip: "192.168.1.50" },
      { prisma, rateLimiter, emailProvider, ipRateLimitMax: 2, emailRateLimitMax: 10 }
    );
    await requestPasswordReset(
      { email: "b@cmrit.ac.in", ip: "192.168.1.50" },
      { prisma, rateLimiter, emailProvider, ipRateLimitMax: 2, emailRateLimitMax: 10 }
    );
    await assert.rejects(
      () =>
        requestPasswordReset(
          { email: "c@cmrit.ac.in", ip: "192.168.1.50" },
          { prisma, rateLimiter, emailProvider, ipRateLimitMax: 2, emailRateLimitMax: 10 }
        ),
      (err) => err.code === "RATE_LIMIT_EXCEEDED" && err.statusCode === 429
    );
  });

  it("prevents double-consumption and multiple active challenges under concurrent requests", async () => {
    const { prisma, rateLimiter } = createInMemoryPrisma({
      users: [{ id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }]
    });
    const emailProvider = new MockEmailDeliveryProvider({ nodeEnv: "test" });

    // Concurrent challenge creation
    await Promise.all([
      requestPasswordReset(
        { email: "student@cmrit.ac.in", ip: "127.0.0.1" },
        { prisma, rateLimiter, emailProvider, now: new Date("2026-12-01T10:00:00Z") }
      ),
      requestPasswordReset(
        { email: "student@cmrit.ac.in", ip: "127.0.0.1" },
        { prisma, rateLimiter, emailProvider, now: new Date("2026-12-01T10:00:01Z") }
      )
    ]);

    const activeChallenges = prisma._state.challengeRows.filter(
      (c) => c.consumedAt === null && c.revokedAt === null
    );
    assert.equal(activeChallenges.length, 1);

    const delivered = getLastDeliveredEmailOtpForTest("student@cmrit.ac.in");

    // Concurrent resetPassword attempts with the same OTP: only one can succeed
    const results = await Promise.allSettled([
      resetPassword(
        { email: "student@cmrit.ac.in", otp: delivered.otp, newPassword: "ConcurrentPass123" },
        { prisma, now: new Date("2026-12-01T10:02:00Z") }
      ),
      resetPassword(
        { email: "student@cmrit.ac.in", otp: delivered.otp, newPassword: "ConcurrentPass456" },
        { prisma, now: new Date("2026-12-01T10:02:00Z") }
      )
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
  });
});

describe("Forgot Password HTTP API (/api/auth/forgot-password & /api/auth/reset-password)", () => {
  const restoreHttpStubs = [];

  function installHttpPrismaStubs(users = []) {
    const { prisma } = createInMemoryPrisma({ users });
    const buckets = prisma._state.buckets;

    const origFindUnique = defaultPrisma.user.findUnique;
    const origUpdateMany = defaultPrisma.passwordResetChallenge.updateMany;
    const origTransaction = defaultPrisma.$transaction;
    const origQueryRaw = defaultPrisma.$queryRaw;

    defaultPrisma.user.findUnique = prisma.user.findUnique;
    defaultPrisma.passwordResetChallenge.updateMany = prisma.passwordResetChallenge.updateMany;
    defaultPrisma.$transaction = prisma.$transaction;
    defaultPrisma.$queryRaw = async (strings, ...values) => {
      const sql = strings.join("?");
      if (sql.includes('INTO "OtpRateLimitBucket"')) {
        const key = values[0];
        const expiresAt = new Date(values[2]);
        const now = new Date(values[3]);
        const existing = buckets.get(key);
        if (!existing || existing.expiresAt <= now) {
          const next = { count: 1, windowStart: now, expiresAt };
          buckets.set(key, next);
          return [next];
        }
        existing.count += 1;
        return [existing];
      }
      return [];
    };

    restoreHttpStubs.push(() => {
      defaultPrisma.user.findUnique = origFindUnique;
      defaultPrisma.passwordResetChallenge.updateMany = origUpdateMany;
      defaultPrisma.$transaction = origTransaction;
      defaultPrisma.$queryRaw = origQueryRaw;
    });

    return prisma;
  }

  afterEach(() => {
    while (restoreHttpStubs.length > 0) {
      restoreHttpStubs.pop()();
    }
    clearDeliveredEmailOtpsForTest();
  });

  it("returns 200 generic response for both known and unknown emails without auth and without leaking OTP/hashes", async () => {
    const prisma = installHttpPrismaStubs([
      { id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }
    ]);

    const knownRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "  Student@CMRIT.ac.in " });
    assert.equal(knownRes.status, 200);
    assert.equal(knownRes.body.success, true);
    assert.equal(knownRes.body.data.requested, true);

    const unknownRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "unknown@cmrit.ac.in" });
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.body.message, knownRes.body.message);
    assert.deepEqual(unknownRes.body.data, knownRes.body.data);

    const delivered = getLastDeliveredEmailOtpForTest("student@cmrit.ac.in");
    assert.ok(delivered);
    const knownText = JSON.stringify(knownRes.body);
    assert.ok(!knownText.includes(delivered.otp));
    assert.ok(!knownText.includes(prisma._state.challengeRows[0].otpHash));
  });

  it("resets password via HTTP, updates both fields, rejects OTP reuse, and never leaks hashes", async () => {
    const prisma = installHttpPrismaStubs([
      { id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }
    ]);

    const reqRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "student@cmrit.ac.in" });
    assert.equal(reqRes.status, 200);

    const delivered = getLastDeliveredEmailOtpForTest("student@cmrit.ac.in");

    // Incorrect OTP returns 400
    const badOtpRes = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "student@cmrit.ac.in", otp: "000000", newPassword: "NewPassword!23" });
    assert.equal(badOtpRes.status, 400);
    assert.equal(badOtpRes.body.error.code, "INVALID_OR_EXPIRED_RESET_CODE");

    // Correct OTP succeeds
    const resetRes = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "student@cmrit.ac.in", otp: delivered.otp, newPassword: "NewPassword!23" });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.success, true);
    assert.equal(resetRes.body.data.passwordReset, true);

    const updatedUser = prisma._state.userMap.get("student@cmrit.ac.in");
    assert.equal(await comparePassword("NewPassword!23", updatedUser.passwordHash), true);
    assert.equal(updatedUser.password, updatedUser.passwordHash);

    const resetBodyText = JSON.stringify(resetRes.body);
    assert.ok(!resetBodyText.includes(delivered.otp));
    assert.ok(!resetBodyText.includes(updatedUser.passwordHash));

    // Reusing consumed OTP is rejected
    const replayRes = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "student@cmrit.ac.in", otp: delivered.otp, newPassword: "AnotherPassword!23" });
    assert.equal(replayRes.status, 400);
    assert.equal(replayRes.body.error.code, "INVALID_OR_EXPIRED_RESET_CODE");
  });

  it("rejects expired OTP, invalid email/otp/newPassword validation inputs, and enforces rate limiting over HTTP", async () => {
    const prisma = installHttpPrismaStubs([
      { id: USER_ID, email: "student@cmrit.ac.in", role: "STUDENT", isActive: true, password: "old", passwordHash: "old" }
    ]);

    // Validation errors
    const badEmail = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "not-an-email" });
    assert.equal(badEmail.status, 400);
    assert.equal(badEmail.body.error.code, "VALIDATION_ERROR");

    const badReset = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "bad", otp: "12ab", newPassword: "short" });
    assert.equal(badReset.status, 400);
    assert.equal(badReset.body.error.code, "VALIDATION_ERROR");

    // Expired OTP
    await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "student@cmrit.ac.in" });
    const delivered = getLastDeliveredEmailOtpForTest("student@cmrit.ac.in");
    prisma._state.challengeRows[0].expiresAt = new Date(Date.now() - 60_000);

    const expiredRes = await request(app)
      .post("/api/auth/reset-password")
      .send({ email: "student@cmrit.ac.in", otp: delivered.otp, newPassword: "NewPassword!23" });
    assert.equal(expiredRes.status, 400);
    assert.equal(expiredRes.body.error.code, "INVALID_OR_EXPIRED_RESET_CODE");

    // Rate limiting on /api/auth/forgot-password (email limit max = 5)
    for (let i = 1; i < env.authPasswordResetEmailRateLimitMax; i += 1) {
      const okAttempt = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "student@cmrit.ac.in" });
      assert.equal(okAttempt.status, 200);
    }

    const rateLimitedRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "student@cmrit.ac.in" });
    assert.equal(rateLimitedRes.status, 429);
    assert.equal(rateLimitedRes.body.error.code, "RATE_LIMIT_EXCEEDED");
  });
});
