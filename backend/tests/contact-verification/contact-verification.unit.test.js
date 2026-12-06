process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "DISABLED";
process.env.SMS_PROVIDER = "DISABLED";

const { spawnSync } = require("child_process");
const path = require("path");
const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const env = require("../../src/config/env");
const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");
const {
  generateNumericOtp,
  normalizeOtpTarget,
  hashOtp,
  verifyOtpHash,
  hashRateLimitKey,
  maskContactTarget
} = require("../../src/utils/otp");
const {
  HttpEmailDeliveryProvider,
  MockEmailDeliveryProvider,
  createConfiguredEmailDeliveryProvider,
  buildOtpEmailContent,
  getLastDeliveredEmailOtpForTest,
  clearDeliveredEmailOtpsForTest
} = require("../../src/providers/notifications/email-delivery.provider");
const {
  HttpSmsDeliveryProvider,
  MockSmsDeliveryProvider,
  createConfiguredSmsDeliveryProvider,
  buildOtpSmsContent,
  getLastDeliveredSmsOtpForTest,
  clearDeliveredSmsOtpsForTest
} = require("../../src/providers/notifications/sms-delivery.provider");
const {
  createContactVerificationService
} = require("../../src/modules/contact-verification/contact-verification.service");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const OTHER_STUDENT_ID = "88888888-8888-4888-8888-888888888888";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const SECRET_A = "unit-test-otp-hmac-secret-at-least-32-chars!";
const SECRET_B = "different-otp-hmac-secret-at-least-32-chars!";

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

function createMemoryRateLimiter() {
  const buckets = new Map();
  return {
    async consume(_tx, { scope, identifier, windowSeconds, now = new Date() }) {
      const key = `${scope}:${identifier}`;
      const existing = buckets.get(key);
      if (!existing || existing.expiresAt <= now) {
        const entry = {
          count: 1,
          windowStart: now,
          expiresAt: new Date(now.getTime() + windowSeconds * 1000)
        };
        buckets.set(key, entry);
        return entry;
      }
      existing.count += 1;
      return { ...existing };
    },
    async peek(_tx, { scope, identifier, now = new Date() }) {
      const entry = buckets.get(`${scope}:${identifier}`);
      if (!entry || entry.expiresAt <= now) {
        return { count: 0, expiresAt: null };
      }
      return { ...entry };
    }
  };
}

function createInMemoryOtpPrisma(overrides = {}) {
  const state = {
    student: {
      id: STUDENT_ID,
      userId: STUDENT_USER_ID,
      phoneNumber: "+919876543210",
      user: {
        id: STUDENT_USER_ID,
        email: "rahul@example.com",
        role: "STUDENT",
        isActive: true,
        collegeId: COLLEGE_ID
      },
      fieldStatuses: [],
      ...overrides.student
    },
    challenges: [...(overrides.challenges || [])],
    fieldStatuses: [...(overrides.fieldStatuses || [])],
    audits: []
  };

  const applyFilter = (items, where = {}) =>
    items.filter((item) => {
      if (where.id && item.id !== where.id) return false;
      if (where.userId && item.userId !== where.userId) return false;
      if (where.purpose && item.purpose !== where.purpose) return false;
      if (where.target && item.target !== where.target) return false;
      if (typeof where.status === "string" && item.status !== where.status) return false;
      if (where.status?.not && item.status === where.status.not) return false;
      if (where.lastSentAt?.not === null && item.lastSentAt === null) return false;
      if (where.providerAcceptedAt?.not === null && item.providerAcceptedAt === null) return false;
      if (where.deliveredAt?.not === null && item.deliveredAt === null) return false;
      if (where.expiresAt?.lte && !(new Date(item.expiresAt) <= where.expiresAt.lte)) return false;
      if (where.expiresAt?.gt && !(new Date(item.expiresAt) > where.expiresAt.gt)) return false;
      if (typeof where.attempts === "number" && item.attempts !== where.attempts) return false;
      if (where.attempts?.lt !== undefined && !(item.attempts < where.attempts.lt)) return false;
      if (Array.isArray(where.OR) && !where.OR.some((branch) => applyFilter([item], branch).length > 0)) {
        return false;
      }
      return true;
    });

  const challengeOps = {
    findFirst: async ({ where, orderBy } = {}) => {
      let matched = applyFilter(state.challenges, where);
      if (orderBy?.createdAt === "desc") {
        matched = matched
          .map((item, idx) => ({ item, idx }))
          .sort((a, b) => {
            const timeDiff = new Date(b.item.createdAt) - new Date(a.item.createdAt);
            return timeDiff !== 0 ? timeDiff : b.idx - a.idx;
          })
          .map(({ item }) => item);
      }
      return matched[0] ? { ...matched[0] } : null;
    },
    findUnique: async ({ where }) => {
      const found = state.challenges.find((c) => c.id === where.id);
      return found ? { ...found } : null;
    },
    create: async ({ data }) => {
      const now = new Date();
      const row = {
        createdAt: now,
        updatedAt: now,
        attempts: 0,
        resendCount: 0,
        lastSentAt: null,
        providerAcceptedAt: null,
        providerAcceptanceStatus: null,
        providerMessageId: null,
        deliveredAt: null,
        verifiedAt: null,
        consumedAt: null,
        revokedReason: null,
        ...data
      };
      state.challenges.push(row);
      return { ...row };
    },
    updateMany: async ({ where, data }) => {
      const matched = applyFilter(state.challenges, where);
      for (const row of matched) {
        Object.assign(row, data, { updatedAt: new Date() });
      }
      return { count: matched.length };
    }
  };

  const client = {
    state,
    student: {
      findUnique: async ({ where }) => (where?.id === state.student.id ? state.student : null)
    },
    contactVerificationChallenge: challengeOps,
    profileFieldStatus: {
      upsert: async ({ where, update, create }) => {
        const idx = state.fieldStatuses.findIndex(
          (s) =>
            s.studentId === where.studentId_fieldName.studentId &&
            s.fieldName === where.studentId_fieldName.fieldName
        );
        if (idx >= 0) {
          state.fieldStatuses[idx] = { ...state.fieldStatuses[idx], ...update };
          return state.fieldStatuses[idx];
        }
        state.fieldStatuses.push({ ...create });
        return state.fieldStatuses[state.fieldStatuses.length - 1];
      }
    },
    auditLog: {
      create: async ({ data }) => {
        state.audits.push(data);
        return data;
      }
    },
    $transaction: async (callback) => callback(client)
  };

  return client;
}

describe("Phase 2: Contact OTP & Notification Delivery Unit Tests", () => {
  afterEach(() => {
    restoreStubs();
    clearDeliveredEmailOtpsForTest();
    clearDeliveredSmsOtpsForTest();
  });

  it("generates cryptographically uniform 6-digit OTPs preserving leading zeroes and enforces fixed 6-digit boundary", () => {
    const samples = Array.from({ length: 200 }, () => generateNumericOtp(6));
    for (const otp of samples) {
      assert.match(otp, /^\d{6}$/);
    }

    // Explicitly verify crypto.randomInt values < 100000 retain leading zeroes (never truncated)
    const crypto = require("crypto");
    const realRandomInt = crypto.randomInt;
    stubMethod(crypto, "randomInt", () => 42);
    assert.equal(generateNumericOtp(6), "000042");
    stubMethod(crypto, "randomInt", () => 0);
    assert.equal(generateNumericOtp(6), "000000");
    stubMethod(crypto, "randomInt", realRandomInt);

    // Every length other than 6 is rejected so generated OTPs never mismatch confirmation validation
    for (const invalidLen of [0, 3, 4, 5, 7, 8, 10, 11, 6.5, "6"]) {
      assert.throws(() => generateNumericOtp(invalidLen), /Invalid OTP length/);
    }
  });

  it("computes domain-separated HMAC OTP hashes and compares strictly in constant time", () => {
    const hash = hashOtp({
      otp: "004819",
      userId: STUDENT_USER_ID,
      purpose: "PHONE_VERIFICATION",
      target: "  +919876543210 ",
      secret: SECRET_A
    });

    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.notEqual(hash, "004819");

    // Matches with canonicalized target phone
    assert.equal(
      verifyOtpHash({
        otp: "004819",
        storedHash: hash,
        userId: STUDENT_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876543210",
        secret: SECRET_A
      }),
      true
    );

    // Rejects wrong OTP, wrong user, wrong purpose, wrong target, wrong secret, and malformed hashes
    assert.equal(
      verifyOtpHash({
        otp: "004818",
        storedHash: hash,
        userId: STUDENT_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876543210",
        secret: SECRET_A
      }),
      false
    );
    assert.equal(
      verifyOtpHash({
        otp: "004819",
        storedHash: hash,
        userId: OTHER_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876543210",
        secret: SECRET_A
      }),
      false
    );
    assert.equal(
      verifyOtpHash({
        otp: "004819",
        storedHash: hash,
        userId: STUDENT_USER_ID,
        purpose: "UNKNOWN_PURPOSE",
        target: "+919876543210",
        secret: SECRET_A
      }),
      false
    );
    assert.equal(
      verifyOtpHash({
        otp: "004819",
        storedHash: hash,
        userId: STUDENT_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876500000",
        secret: SECRET_A
      }),
      false
    );
    assert.equal(
      verifyOtpHash({
        otp: "004819",
        storedHash: hash,
        userId: STUDENT_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876543210",
        secret: SECRET_B
      }),
      false
    );
    assert.equal(
      verifyOtpHash({
        otp: "004819",
        storedHash: "not-hex",
        userId: STUDENT_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876543210",
        secret: SECRET_A
      }),
      false
    );

    // Rate-limit key hashing & target masking never reveal raw contact values
    const rlDigest = hashRateLimitKey("user:123:+919876543210", SECRET_A);
    assert.match(rlDigest, /^[a-f0-9]{64}$/);
    assert.equal(maskContactTarget("PHONE_VERIFICATION", "+919876543210"), "*********3210");
    assert.equal(normalizeOtpTarget("PHONE_VERIFICATION", " +919876543210 "), "+919876543210");
  });

  it("enforces OTP_HASH_SECRET, EMAIL_PROVIDER, and SMS_PROVIDER fail-closed configuration and dev/test mock restrictions", () => {
    // Missing, short, or JWT-identical OTP_HASH_SECRET rejected in non-test environments
    assert.throws(
      () => env.validateOtpHashSecret("production", undefined, "jwt-secret-long-enough-32-chars-ok"),
      /Missing required environment variable: OTP_HASH_SECRET/
    );
    assert.throws(
      () => env.validateOtpHashSecret("development", undefined, "jwt-secret-long-enough-32-chars-ok"),
      /Missing required environment variable: OTP_HASH_SECRET/
    );
    assert.throws(
      () => env.validateOtpHashSecret("production", "too-short-secret", "jwt-secret-long-enough-32-chars-ok"),
      /SECURITY_ERROR.*32 characters/
    );
    assert.throws(
      () =>
        env.validateOtpHashSecret(
          "production",
          "same-secret-value-at-least-32-chars!",
          "same-secret-value-at-least-32-chars!"
        ),
      /SECURITY_ERROR.*JWT_SECRET/
    );
    assert.equal(env.validateOtpHashSecret("test", undefined, "test-jwt"), "test-only-otp-hash-secret-key-do-not-use-in-prod");

    // EMAIL_PROVIDER & SMS_PROVIDER default strictly to DISABLED (never mock implicitly!)
    for (const targetEnv of [undefined, "", "development", "test", "staging", "qa", "production"]) {
      assert.equal(env.validateEmailProviderConfig(targetEnv, undefined, {}), "DISABLED");
      assert.equal(env.validateSmsProviderConfig(targetEnv, undefined, {}), "DISABLED");
    }

    // Mock delivery allowed ONLY when explicitly set in development or test
    for (const allowedEnv of ["development", "test"]) {
      assert.equal(
        env.validateEmailProviderConfig(allowedEnv, "MOCK_EMAIL_PROVIDER", {}),
        "MOCK_EMAIL_PROVIDER"
      );
      assert.equal(
        env.validateSmsProviderConfig(allowedEnv, "MOCK_SMS_PROVIDER", {}),
        "MOCK_SMS_PROVIDER"
      );
      assert.ok(
        createConfiguredEmailDeliveryProvider({
          providerName: "MOCK_EMAIL_PROVIDER",
          nodeEnv: allowedEnv
        }) instanceof MockEmailDeliveryProvider
      );
      assert.ok(
        createConfiguredSmsDeliveryProvider({
          providerName: "MOCK_SMS_PROVIDER",
          nodeEnv: allowedEnv
        }) instanceof MockSmsDeliveryProvider
      );
    }

    // Mock delivery strictly forbidden in unset, empty, staging, qa, production, or unknown envs
    for (const forbiddenEnv of [undefined, "", "   ", "staging", "QA", "production", "sandbox"]) {
      assert.throws(
        () => env.validateEmailProviderConfig(forbiddenEnv, "MOCK_EMAIL_PROVIDER", {}),
        /SECURITY_ERROR/
      );
      assert.throws(
        () => env.validateSmsProviderConfig(forbiddenEnv, "MOCK_SMS_PROVIDER", {}),
        /SECURITY_ERROR/
      );
      assert.throws(
        () => new MockEmailDeliveryProvider({ nodeEnv: forbiddenEnv }),
        /SECURITY_ERROR/
      );
      assert.throws(
        () => new MockSmsDeliveryProvider({ nodeEnv: forbiddenEnv }),
        /SECURITY_ERROR/
      );
    }

    // HTTP delivery providers fail closed when credentials/URLs are invalid or missing
    assert.throws(
      () => env.validateEmailProviderConfig("production", "HTTP_EMAIL_PROVIDER", {}),
      /Missing required environment variable: EMAIL_API_URL/
    );
    assert.throws(
      () =>
        env.validateEmailProviderConfig("production", "HTTP_EMAIL_PROVIDER", {
          EMAIL_API_URL: "ftp://bad.example.com",
          EMAIL_API_KEY: "k",
          EMAIL_FROM: "no-reply@example.edu"
        }),
      /Invalid URL protocol/
    );
    assert.throws(
      () => env.validateSmsProviderConfig("production", "HTTP_SMS_PROVIDER", {}),
      /Missing required environment variable: SMS_API_URL/
    );
    assert.throws(
      () => env.validateEmailProviderConfig("production", "UNKNOWN_PROVIDER", {}),
      /Invalid EMAIL_PROVIDER/
    );
    assert.throws(
      () => env.validateSmsProviderConfig("production", "UNKNOWN_PROVIDER", {}),
      /Invalid SMS_PROVIDER/
    );

    // Subprocess verification that unset NODE_ENV defaults EMAIL_PROVIDER and SMS_PROVIDER to DISABLED and fails without OTP_HASH_SECRET
    const backendRoot = path.resolve(__dirname, "../..");
    const baseEnv = { ...process.env };
    delete baseEnv.NODE_ENV;
    delete baseEnv.EMAIL_PROVIDER;
    delete baseEnv.SMS_PROVIDER;
    delete baseEnv.IDENTITY_VERIFICATION_PROVIDER;
    baseEnv.DATABASE_URL = "postgresql://postgres@127.0.0.1:5432/sub";
    baseEnv.JWT_SECRET = "sub-jwt-secret-at-least-32-characters!";
    baseEnv.OTP_HASH_SECRET = "sub-otp-hmac-secret-at-least-32-chars!";

    const defaultRun = spawnSync(
      process.execPath,
      [
        "-e",
        "const e=require('./src/config/env'); console.log(JSON.stringify({email:e.emailProvider,sms:e.smsProvider}));"
      ],
      { cwd: backendRoot, env: baseEnv, encoding: "utf8" }
    );
    assert.equal(defaultRun.status, 0, defaultRun.stderr);
    const parsedDefault = JSON.parse(defaultRun.stdout.trim().split(/\r?\n/).pop());
    assert.deepEqual(parsedDefault, { email: "DISABLED", sms: "DISABLED" });

    const devMockRejected = spawnSync(
      process.execPath,
      ["-e", "require('./src/config/env');"],
      {
        cwd: backendRoot,
        env: { ...baseEnv, EMAIL_PROVIDER: "MOCK_EMAIL_PROVIDER" },
        encoding: "utf8"
      }
    );
    assert.notEqual(devMockRejected.status, 0);
    assert.match(devMockRejected.stderr, /SECURITY_ERROR/);

    // OTP_LENGTH must strictly equal 6 (4..10 variation rejected at startup & boundary helper)
    assert.equal(env.validateOtpLength(undefined), 6);
    assert.equal(env.validateOtpLength(""), 6);
    assert.equal(env.validateOtpLength("6"), 6);
    for (const badOtpLen of ["4", "5", "7", "8", "0", "-6", "abc"]) {
      assert.throws(() => env.validateOtpLength(badOtpLen), /Invalid OTP_LENGTH/);
    }
    const invalidOtpLenProc = spawnSync(
      process.execPath,
      ["-e", "require('./src/config/env');"],
      {
        cwd: backendRoot,
        env: { ...baseEnv, OTP_LENGTH: "8" },
        encoding: "utf8"
      }
    );
    assert.notEqual(invalidOtpLenProc.status, 0);
    assert.match(invalidOtpLenProc.stderr, /Invalid OTP_LENGTH/);

    // HTTPS required for HTTP_EMAIL_PROVIDER / HTTP_SMS_PROVIDER outside development & test
    assert.throws(
      () =>
        env.validateEmailProviderConfig("production", "HTTP_EMAIL_PROVIDER", {
          EMAIL_API_URL: "http://insecure.example.com/send",
          EMAIL_API_KEY: "k",
          EMAIL_FROM: "no-reply@example.edu"
        }),
      /https is required outside development and test/
    );
    assert.throws(
      () =>
        env.validateSmsProviderConfig("production", "HTTP_SMS_PROVIDER", {
          SMS_API_URL: "https://sms.example.com/send",
          SMS_API_KEY: "k",
          SMS_SENDER_ID: "PLCMNT",
          SMS_TIMEOUT_MS: "90000"
        }),
      /Invalid integer for SMS_TIMEOUT_MS/
    );

    // TRUST_PROXY validation rejects blanket "true" / wildcard and allows safe defaults & hop counts
    assert.equal(env.validateTrustProxyConfig(undefined), false);
    assert.equal(env.validateTrustProxyConfig(""), false);
    assert.equal(env.validateTrustProxyConfig("false"), false);
    assert.equal(env.validateTrustProxyConfig("0"), false);
    assert.equal(env.validateTrustProxyConfig("1"), 1);
    assert.equal(env.validateTrustProxyConfig("loopback"), "loopback");
    assert.deepEqual(env.validateTrustProxyConfig("10.0.0.0/8, 172.16.0.0/12"), [
      "10.0.0.0/8",
      "172.16.0.0/12"
    ]);
    for (const unsafeTrust of ["true", "TRUE", "*", "0.0.0.0/0", "::/0", "yes", "on"]) {
      assert.throws(() => env.validateTrustProxyConfig(unsafeTrust), /SECURITY_ERROR/);
    }
    for (const badTrust of ["-1", "6", "not-an-ip", "10.0.0.0/0"]) {
      assert.throws(() => env.validateTrustProxyConfig(badTrust), /Invalid TRUST_PROXY/);
    }
  });

  it("HTTP Email and SMS adapters format compliant OTP payloads and surface delivery failures safely without exposing secrets", async () => {
    const capturedRequests = [];
    const okFetch = async (url, init) => {
      capturedRequests.push({ url, init: { ...init, body: JSON.parse(init.body) } });
      return {
        ok: true,
        status: 202,
        json: async () => ({ id: "msg_12345" })
      };
    };

    const emailAdapter = new HttpEmailDeliveryProvider({
      apiUrl: "https://mail.gateway.test/send",
      apiKey: "super-secret-mail-key",
      from: "portal@cmrit.ac.in",
      timeoutMs: 2000,
      fetchImpl: okFetch
    });
    const emailRes = await emailAdapter.sendOtpEmail({
      to: "rahul@gmail.com",
      otp: "009182",
      purposeLabel: "Personal Email Verification",
      expiryMinutes: 5,
      challengeId: "chal-1"
    });
    assert.equal(emailRes.accepted, true);
    assert.equal(emailRes.delivered, undefined);
    assert.equal(emailRes.acceptanceStatus, "GATEWAY_ACCEPTED");
    assert.equal(emailRes.provider, "HTTP_EMAIL_PROVIDER");
    assert.equal(emailRes.messageId, "msg_12345");
    assert.equal(capturedRequests[0].init.headers.authorization, "Bearer super-secret-mail-key");
    assert.match(capturedRequests[0].init.body.text, /College Placement Portal/);
    assert.match(capturedRequests[0].init.body.text, /009182/);
    assert.match(capturedRequests[0].init.body.text, /5 minute/);
    assert.match(capturedRequests[0].init.body.text, /Do not share/i);

    const smsAdapter = new HttpSmsDeliveryProvider({
      apiUrl: "https://sms.gateway.test/send",
      apiKey: "super-secret-sms-key",
      senderId: "PLCMNT",
      timeoutMs: 2000,
      fetchImpl: okFetch
    });
    const smsRes = await smsAdapter.sendOtpSms({
      to: "+919876543210",
      otp: "004321",
      purposeLabel: "Phone Number Verification",
      expiryMinutes: 5,
      challengeId: "chal-2"
    });
    assert.equal(smsRes.accepted, true);
    assert.equal(smsRes.delivered, undefined);
    assert.equal(smsRes.acceptanceStatus, "GATEWAY_ACCEPTED");
    assert.equal(smsRes.provider, "HTTP_SMS_PROVIDER");
    assert.equal(smsRes.messageId, "msg_12345");
    assert.match(capturedRequests[1].init.body.message, /004321/);
    assert.match(capturedRequests[1].init.body.message, /Do not share/i);

    // Bounded timeout enforcement in HTTP adapter constructors
    for (const invalidTimeout of [50, 30001, 1.5, NaN]) {
      assert.throws(
        () =>
          new HttpEmailDeliveryProvider({
            apiUrl: "https://mail.gateway.test/send",
            apiKey: "k",
            from: "portal@cmrit.ac.in",
            timeoutMs: invalidTimeout,
            fetchImpl: okFetch
          }),
        /Gateway timeoutMs must be an integer/
      );
      assert.throws(
        () =>
          new HttpSmsDeliveryProvider({
            apiUrl: "https://sms.gateway.test/send",
            apiKey: "k",
            senderId: "PLCMNT",
            timeoutMs: invalidTimeout,
            fetchImpl: okFetch
          }),
        /Gateway timeoutMs must be an integer/
      );
    }

    // 200 OK with malformed JSON, missing acceptance ID, or gateway rejection flag MUST fail
    const badPayloads = [
      { ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token <"); } },
      { ok: true, status: 200, json: async () => null },
      { ok: true, status: 200, json: async () => [] },
      { ok: true, status: 200, json: async () => ({ status: "accepted" }) },
      { ok: true, status: 200, json: async () => ({ id: "msg_rej", accepted: false }) },
      { ok: true, status: 200, json: async () => ({ id: "msg_fail", status: "failed" }) },
      { ok: true, status: 200, json: async () => ({ id: "msg_err", error: "invalid_recipient" }) }
    ];
    for (const badRes of badPayloads) {
      const badEmail = new HttpEmailDeliveryProvider({
        apiUrl: "https://mail.gateway.test/send",
        apiKey: "super-secret-mail-key",
        from: "portal@cmrit.ac.in",
        fetchImpl: async () => badRes
      });
      await assert.rejects(
        () =>
          badEmail.sendOtpEmail({
            to: "rahul@gmail.com",
            otp: "112233",
            purposeLabel: "Personal Email Verification",
            expiryMinutes: 5,
            challengeId: "chal-bad"
          }),
        (err) => err.statusCode === 503 && err.code === "EMAIL_DELIVERY_FAILED"
      );

      const badSms = new HttpSmsDeliveryProvider({
        apiUrl: "https://sms.gateway.test/send",
        apiKey: "super-secret-sms-key",
        senderId: "PLCMNT",
        fetchImpl: async () => badRes
      });
      await assert.rejects(
        () =>
          badSms.sendOtpSms({
            to: "+919876543210",
            otp: "112233",
            purposeLabel: "Phone Number Verification",
            expiryMinutes: 5,
            challengeId: "chal-bad-sms"
          }),
        (err) => err.statusCode === 503 && err.code === "SMS_DELIVERY_FAILED"
      );
    }

    // TimeoutError handled cleanly without leaking secret/OTP
    const timeoutSms = new HttpSmsDeliveryProvider({
      apiUrl: "https://sms.gateway.test/send",
      apiKey: "super-secret-sms-key",
      senderId: "PLCMNT",
      timeoutMs: 250,
      fetchImpl: async () => {
        const timeoutErr = new Error("The operation was aborted due to timeout");
        timeoutErr.name = "TimeoutError";
        throw timeoutErr;
      }
    });
    await assert.rejects(
      () =>
        timeoutSms.sendOtpSms({
          to: "+919876543210",
          otp: "777444",
          purposeLabel: "Phone Number Verification",
          expiryMinutes: 5,
          challengeId: "chal-timeout"
        }),
      (err) =>
        err.statusCode === 503 &&
        err.code === "SMS_DELIVERY_FAILED" &&
        err.details?.reason === "GATEWAY_TIMEOUT" &&
        !err.message.includes("777444") &&
        !err.message.includes("super-secret-sms-key")
    );

    // Non-2xx or network failures raise safe 503 ApiError without secrets or OTP
    const failingEmail = new HttpEmailDeliveryProvider({
      apiUrl: "https://mail.gateway.test/send",
      apiKey: "super-secret-mail-key",
      from: "portal@cmrit.ac.in",
      fetchImpl: async () => ({ ok: false, status: 502, json: async () => ({}) })
    });
    await assert.rejects(
      () =>
        failingEmail.sendOtpEmail({
          to: "rahul@gmail.com",
          otp: "999111",
          purposeLabel: "Personal Email Verification",
          expiryMinutes: 5,
          challengeId: "chal-3"
        }),
      (err) =>
        err.statusCode === 503 &&
        err.code === "EMAIL_DELIVERY_FAILED" &&
        !err.message.includes("super-secret-mail-key") &&
        !err.message.includes("999111")
    );

    const failingSms = new HttpSmsDeliveryProvider({
      apiUrl: "https://sms.gateway.test/send",
      apiKey: "super-secret-sms-key",
      senderId: "PLCMNT",
      fetchImpl: async () => {
        throw new Error("ECONNREFUSED https://user:pass@internal");
      }
    });
    await assert.rejects(
      () =>
        failingSms.sendOtpSms({
          to: "+919876543210",
          otp: "888222",
          purposeLabel: "Phone Number Verification",
          expiryMinutes: 5,
          challengeId: "chal-4"
        }),
      (err) =>
        err.statusCode === 503 &&
        err.code === "SMS_DELIVERY_FAILED" &&
        !err.message.includes("super-secret-sms-key") &&
        !err.message.includes("888222")
    );

    // Pure content formatters check
    const rawEmail = buildOtpEmailContent({
      appName: "Portal",
      purposeLabel: "Email Verification",
      otp: "012345",
      expiryMinutes: 5
    });
    assert.match(rawEmail.text, /012345/);
    assert.match(
      buildOtpSmsContent({ appName: "Portal", purposeLabel: "Phone", otp: "012345", expiryMinutes: 5 }),
      /012345/
    );
  });

  it("enforces expiry, attempt limits, resend cooldown, hourly resend limits, and delivery failure compensation in contact service", async () => {
    const db = createInMemoryOtpPrisma();
    const rateLimiter = createMemoryRateLimiter();
    const actor = { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID };
    const service = createContactVerificationService({
      prisma: db,
      emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
      smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
      rateLimiter,
      nodeEnv: "test",
      otpHashSecret: SECRET_A,
      otpExpirySeconds: 300,
      otpMaxAttempts: 3,
      otpResendCooldownSeconds: 60,
      otpMaxResends: 2,
      otpResendWindowSeconds: 3600,
      logger: { error: () => { } }
    });

    // 1. Issue SMS OTP -> plaintext stored nowhere in DB or API response
    const issued1 = await service.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.0.0.1" });
    assert.equal(issued1.otp, undefined);
    assert.equal(issued1.devOtp, undefined);
    assert.equal(issued1.remainingAttempts, 3);
    assert.equal(issued1.resendsRemaining, 1);
    assert.notEqual(db.state.challenges[0].otpHash, getLastDeliveredSmsOtpForTest("+919876543210").otp);

    // 2. Cooldown blocks immediate resend and writes OTP_RESEND_REJECTED audit
    await assert.rejects(
      () => service.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.0.0.1" }),
      (err) => err.statusCode === 429 && err.code === "OTP_RESEND_COOLDOWN"
    );
    assert.ok(db.state.audits.some((a) => a.action === "OTP_RESEND_REJECTED"));

    // 3. After cooldown elapses, resend supersedes challenge #1 & allows #2; #3 exceeds otpMaxResends=2
    db.state.challenges[0].lastSentAt = new Date(Date.now() - 65000);
    db.state.challenges[0].createdAt = new Date(Date.now() - 65000);
    const issued2 = await service.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.0.0.1" });
    assert.notEqual(issued2.challengeId, issued1.challengeId);
    assert.equal(db.state.challenges[0].status, "SUPERSEDED");
    assert.equal(issued2.resendsRemaining, 0);

    db.state.challenges[1].lastSentAt = new Date(Date.now() - 65000);
    await assert.rejects(
      () => service.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.0.0.1" }),
      (err) => err.statusCode === 429 && err.code === "OTP_RESEND_LIMIT_EXCEEDED"
    );

    // 4. Attempting wrong OTP up to maxAttempts=3 locks out challenge #2
    const wrongOtp = "999999";
    await assert.rejects(
      () => service.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: wrongOtp }),
      (err) => err.statusCode === 400 && err.code === "INVALID_OTP" && err.details.remainingAttempts === 2
    );
    await assert.rejects(
      () => service.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: wrongOtp }),
      (err) => err.statusCode === 400 && err.code === "INVALID_OTP" && err.details.remainingAttempts === 1
    );
    await assert.rejects(
      () => service.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: wrongOtp }),
      (err) => err.statusCode === 429 && err.code === "OTP_MAX_ATTEMPTS_EXCEEDED"
    );
    assert.equal(db.state.challenges[1].status, "MAX_ATTEMPTS_EXCEEDED");

    // 5. Obsolete PERSONAL_EMAIL field rejected
    await assert.rejects(
      () => service.issueContactOtp(actor, "PERSONAL_EMAIL", { ipAddress: "10.0.0.2" }),
      (err) => err.statusCode === 400 && err.code === "INVALID_CONTACT_FIELD"
    );

    // 6. Expired OTP rejected even if correct code submitted (using second phone actor)
    const actorB = { id: OTHER_USER_ID, role: "STUDENT", studentId: OTHER_STUDENT_ID };
    db.state.student = { ...db.state.student, id: OTHER_STUDENT_ID, userId: OTHER_USER_ID, phoneNumber: "+919876599999" };
    await service.issueContactOtp(actorB, "PHONE_NUMBER", { ipAddress: "10.0.0.2" });
    const phoneChallenge = db.state.challenges[2];
    const validPhoneOtp = getLastDeliveredSmsOtpForTest("+919876599999").otp;
    phoneChallenge.expiresAt = new Date(Date.now() - 1000);
    await assert.rejects(
      () => service.confirmContactOtp(actorB, { fieldName: "PHONE_NUMBER", otp: validPhoneOtp }),
      (err) => err.statusCode === 400 && err.code === "OTP_EXPIRED"
    );
    assert.equal(phoneChallenge.status, "EXPIRED");

    // 7. Delivery provider failure marks challenge DELIVERY_FAILED (never left PENDING/usable)
    phoneChallenge.lastSentAt = new Date(Date.now() - 65000);
    const failingService = createContactVerificationService({
      prisma: db,
      emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test", shouldFail: true }),
      smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test", shouldFail: true }),
      rateLimiter: createMemoryRateLimiter(),
      nodeEnv: "test",
      otpHashSecret: SECRET_A,
      logger: { error: () => { } }
    });
    await assert.rejects(
      () => failingService.issueContactOtp(actorB, "PHONE_NUMBER", { ipAddress: "10.0.0.3" }),
      (err) => err.statusCode === 503 && err.code === "SMS_DELIVERY_FAILED"
    );
    const failedChallenge = db.state.challenges[db.state.challenges.length - 1];
    assert.equal(failedChallenge.status, "DELIVERY_FAILED");
    assert.equal(failedChallenge.deliveredAt, null);
    assert.ok(db.state.audits.some((a) => a.action === "OTP_DELIVERY_FAILED"));

    // Verify zero plaintext OTPs or otpHashes were ever recorded in AuditLog!
    const allAuditsJson = JSON.stringify(db.state.audits);
    assert.ok(!allAuditsJson.includes(validPhoneOtp));
    assert.ok(!allAuditsJson.includes(phoneChallenge.otpHash));
  });

  it("blocks runtime mock delivery in non-dev/non-test environments and rejects invalid targets/ownership over HTTP", async () => {
    const db = createInMemoryOtpPrisma();
    const actor = { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID };
    const prodMockEmail = new MockEmailDeliveryProvider({ nodeEnv: "test" });
    const prodMockSms = new MockSmsDeliveryProvider({ nodeEnv: "test" });

    for (const blockedEnv of ["staging", "QA", "production", ""]) {
      const blockedService = createContactVerificationService({
        prisma: db,
        emailProvider: prodMockEmail,
        smsProvider: prodMockSms,
        rateLimiter: createMemoryRateLimiter(),
        nodeEnv: blockedEnv,
        otpHashSecret: SECRET_A
      });
      await assert.rejects(
        () => blockedService.issueContactOtp(actor, "PHONE_NUMBER"),
        (err) => err.statusCode === 503 && /MOCK_DELIVERY_FORBIDDEN/.test(err.code)
      );
    }

    // Cross-user ownership check
    const normalService = createContactVerificationService({
      prisma: db,
      emailProvider: prodMockEmail,
      smsProvider: prodMockSms,
      rateLimiter: createMemoryRateLimiter(),
      nodeEnv: "test",
      otpHashSecret: SECRET_A
    });
    await assert.rejects(
      () =>
        normalService.issueContactOtp(
          { id: OTHER_USER_ID, role: "STUDENT", studentId: STUDENT_ID },
          "PHONE_NUMBER"
        ),
      (err) => err.statusCode === 403 && err.code === "CONTACT_OWNERSHIP_VIOLATION"
    );

    // Unsupported field PRIMARY_EMAIL rejected by HTTP validation schema
    stubMethod(prisma.user, "findUnique", async () => ({
      id: STUDENT_USER_ID,
      email: "rahul@cmrit.ac.in",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    const studentToken = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const primaryEmailReq = await request(app)
      .post("/api/students/me/verification/request")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ fieldName: "PRIMARY_EMAIL" });
    assert.equal(primaryEmailReq.status, 400);
    assert.equal(primaryEmailReq.body.error.code, "VALIDATION_ERROR");

    const disabledReq = await request(app)
      .post("/api/students/me/verification/request")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ fieldName: "PHONE_NUMBER" });
    assert.equal(disabledReq.status, 503);
    assert.equal(disabledReq.body.error.code, "OTP_DELIVERY_PROVIDER_DISABLED");

    // Confirmation schema validation rejects non-6-digit OTPs (5-digit, 7-digit, non-numeric)
    for (const invalidOtp of ["12345", "1234567", "12ab56", 123456, ""]) {
      const badConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: invalidOtp });
      assert.equal(badConfirm.status, 400);
      assert.equal(badConfirm.body.error.code, "VALIDATION_ERROR");
    }

    // Service rejects unsupported otpLength override and programmatic invalid-length confirm calls
    assert.throws(
      () =>
        createContactVerificationService({
          prisma: db,
          emailProvider: prodMockEmail,
          smsProvider: prodMockSms,
          rateLimiter: createMemoryRateLimiter(),
          nodeEnv: "test",
          otpHashSecret: SECRET_A,
          otpLength: 8
        }),
      /CONFIGURATION_ERROR/
    );
    await assert.rejects(
      () => normalService.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: "12345" }),
      (err) => err.statusCode === 400 && err.code === "INVALID_OTP_FORMAT"
    );

    // Cleanup parameter bounds fail closed
    await assert.rejects(
      () => normalService.cleanupExpiredVerificationRecords({ batchSize: 0 }),
      /CONFIGURATION_ERROR/
    );
    await assert.rejects(
      () => normalService.cleanupExpiredVerificationRecords({ batchSize: 5001 }),
      /CONFIGURATION_ERROR/
    );
    await assert.rejects(
      () => normalService.cleanupExpiredVerificationRecords({ challengeRetentionHours: 0 }),
      /CONFIGURATION_ERROR/
    );
  });

  it("enforces safe TRUST_PROXY Express handling against X-Forwarded-For spoofing and accurate Retry-After headers", async () => {
    const db = createInMemoryOtpPrisma({
      challenges: [
        {
          id: "old-chal-1",
          userId: STUDENT_USER_ID,
          studentId: STUDENT_ID,
          purpose: "PHONE_VERIFICATION",
          channel: "SMS",
          target: "+919876543210",
          otpHash: "deadbeef",
          status: "PENDING",
          expiresAt: new Date(Date.now() + 300000),
          attempts: 0,
          maxAttempts: 5,
          lastSentAt: new Date(Date.now() - 120000),
          deliveredAt: new Date(Date.now() - 120000),
          createdAt: new Date(Date.now() - 120000)
        }
      ]
    });

    // Accurate retryAfter: if user bucket expires in 240s, blocking user quota returns ~240s (not 3600s)
    const now = new Date();
    const rateLimiter = {
      calls: [],
      async consume(_tx, opts) {
        this.calls.push(opts);
        if (opts.scope === "otp_send_user") {
          return {
            count: 6,
            windowStart: new Date(now.getTime() - 3360 * 1000),
            expiresAt: new Date(now.getTime() + 240 * 1000)
          };
        }
        return {
          count: 1,
          windowStart: now,
          expiresAt: new Date(now.getTime() + opts.windowSeconds * 1000)
        };
      },
      async peek() {
        return { count: 0, expiresAt: null };
      }
    };

    const userLimitService = createContactVerificationService({
      prisma: db,
      emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
      smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
      rateLimiter,
      nodeEnv: "test",
      otpHashSecret: SECRET_A,
      otpMaxResends: 5,
      otpResendCooldownSeconds: 60
    });

    const actor = { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID };
    await assert.rejects(
      () => userLimitService.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "::ffff:203.0.113.50" }),
      (err) =>
        err.statusCode === 429 &&
        err.code === "OTP_RESEND_LIMIT_EXCEEDED" &&
        err.details.retryAfterSeconds <= 241 &&
        err.details.retryAfterSeconds >= 238
    );
    // Notice target bucket was NOT incremented when user quota blocked first, and IPv4-mapped prefix was normalized
    assert.ok(!rateLimiter.calls.some((c) => c.scope === "otp_send_target"));
    assert.equal(rateLimiter.calls.find((c) => c.scope === "otp_send_ip").identifier, "otp_send_ip:203.0.113.50");

    // Express trust proxy test:
    // 1. trustProxy=false ignores spoofed X-Forwarded-For and preserves real socket IP across spoofs
    // 2. trustProxy=1 parses rightmost proxy hop and rejects spoofed leftmost X-Forwarded-For + sets Retry-After
    const studentServiceModule = require("../../src/modules/students/student.service");
    const observedIps = [];
    stubMethod(prisma.user, "findUnique", async () => ({
      id: STUDENT_USER_ID,
      email: "rahul@cmrit.ac.in",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));
    stubMethod(studentServiceModule, "requestContactVerification", async (_actor, _field, opts) => {
      observedIps.push(opts.ipAddress);
      const err = new (require("../../src/utils/ApiError"))(429, "Rate limit hit", {
        code: "RATE_LIMIT_EXCEEDED",
        details: { retryAfterSeconds: 42 }
      });
      throw err;
    });

    const studentToken = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const directApp = app.createApp({ trustProxy: false });
    const directRes = await request(directApp)
      .post("/api/students/me/verification/request")
      .set("Authorization", `Bearer ${studentToken}`)
      .set("X-Forwarded-For", "9.9.9.9, 1.2.3.4")
      .send({ fieldName: "PHONE_NUMBER" });
    assert.equal(directRes.status, 429);
    assert.equal(directRes.headers["retry-after"], "42");
    assert.ok(["127.0.0.1", "::1"].includes(observedIps[0]));
    assert.notEqual(observedIps[0], "9.9.9.9");
    assert.notEqual(observedIps[0], "1.2.3.4");

    const proxyApp = app.createApp({ trustProxy: 1 });
    const proxyRes = await request(proxyApp)
      .post("/api/students/me/verification/request")
      .set("Authorization", `Bearer ${studentToken}`)
      .set("X-Forwarded-For", "9.9.9.9, 203.0.113.88")
      .send({ fieldName: "PHONE_NUMBER" });
    assert.equal(proxyRes.status, 429);
    assert.equal(proxyRes.headers["retry-after"], "42");
    assert.equal(observedIps[1], "203.0.113.88");
  });

  it("distinguishes gateway acceptance from recipient delivery, enforces acceptance eligibility, and runs cleanup CLI safely", async () => {
    const db = createInMemoryOtpPrisma();
    const rateLimiter = createMemoryRateLimiter();
    const actor = { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID };
    const capturedOtps = [];

    // 1 & 4. Generic HTTP gateway acceptance with valid ID does NOT claim recipient delivery
    const httpEmail = new HttpEmailDeliveryProvider({
      apiUrl: "https://mail.gateway.test/send",
      apiKey: "secret-mail-token",
      from: "portal@cmrit.ac.in",
      timeoutMs: 2000,
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(init.body);
        const match = parsed.text.match(/\b\d{6}\b/);
        capturedOtps.push(match[0]);
        return {
          ok: true,
          status: 202,
          json: async () => ({ messageId: "gw-accept-1001" })
        };
      }
    });
    const httpSms = new HttpSmsDeliveryProvider({
      apiUrl: "https://sms.gateway.test/send",
      apiKey: "secret-sms-token",
      senderId: "PLCMNT",
      timeoutMs: 2000,
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(init.body);
        const match = (parsed.message || parsed.text || "").match(/\b\d{6}\b/);
        if (match) capturedOtps.push(match[0]);
        return {
          ok: true,
          status: 202,
          json: async () => ({ messageId: "gw-accept-1001" })
        };
      }
    });

    const httpService = createContactVerificationService({
      prisma: db,
      emailProvider: httpEmail,
      smsProvider: httpSms,
      rateLimiter,
      nodeEnv: "production",
      otpHashSecret: SECRET_A,
      otpResendCooldownSeconds: 1,
      logger: { error: () => { } }
    });

    const accepted = await httpService.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.0.0.10" });
    assert.equal(accepted.providerAccepted, true);
    assert.equal(accepted.acceptanceStatus, "GATEWAY_ACCEPTED");
    assert.equal(accepted.recipientDeliveryConfirmed, false);

    const dbAcceptedChallenge = db.state.challenges[0];
    assert.ok(dbAcceptedChallenge.providerAcceptedAt);
    assert.equal(dbAcceptedChallenge.providerAcceptanceStatus, "GATEWAY_ACCEPTED");
    assert.equal(dbAcceptedChallenge.providerMessageId, "gw-accept-1001");
    assert.equal(dbAcceptedChallenge.deliveredAt, null);
    assert.ok(db.state.audits.some((a) => a.action === "OTP_PROVIDER_ACCEPTED" && a.metadata.recipientDeliveryConfirmed === false));
    assert.ok(!db.state.audits.some((a) => a.action === "OTP_DELIVERY_SUCCEEDED"));

    // 5. Accepted challenge is eligible for OTP verification even when deliveredAt is null
    const confirmAccepted = await httpService.confirmContactOtp(actor, {
      fieldName: "PHONE_NUMBER",
      otp: capturedOtps[0]
    });
    assert.equal(confirmAccepted.challengeId, accepted.challengeId);
    assert.equal(db.state.fieldStatuses[0].isVerified, true);

    // 2 & 3. Gateway rejection or invalid 200 response triggers DELIVERY_FAILED & rejects confirmation
    const rejectingSms = new HttpSmsDeliveryProvider({
      apiUrl: "https://sms.gateway.test/send",
      apiKey: "secret-sms-token",
      senderId: "PLCMNT",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ accepted: false, id: "rejected-1" })
      })
    });
    const invalidJsonEmail = new HttpEmailDeliveryProvider({
      apiUrl: "https://mail.gateway.test/send",
      apiKey: "secret-mail-token",
      from: "portal@cmrit.ac.in",
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true })
      })
    });

    const failingHttpService = createContactVerificationService({
      prisma: db,
      emailProvider: invalidJsonEmail,
      smsProvider: rejectingSms,
      rateLimiter,
      nodeEnv: "production",
      otpHashSecret: SECRET_A,
      logger: { error: () => { } }
    });

    db.state.challenges[0].lastSentAt = new Date(Date.now() - 65000);
    db.state.challenges[0].createdAt = new Date(Date.now() - 65000);

    await assert.rejects(
      () => failingHttpService.issueContactOtp(actor, "PHONE_NUMBER"),
      (err) => err.statusCode === 503 && err.code === "SMS_DELIVERY_FAILED"
    );
    const failedSmsChallenge = db.state.challenges[1];
    assert.equal(failedSmsChallenge.status, "DELIVERY_FAILED");
    assert.equal(failedSmsChallenge.providerAcceptedAt, null);
    assert.equal(failedSmsChallenge.deliveredAt, null);

    // 6a. Confirming challenge that failed acceptance is rejected
    await assert.rejects(
      () => failingHttpService.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: "123456" }),
      (err) => err.statusCode === 400 && err.code === "OTP_NOT_FOUND"
    );

    // 6b. Confirming PENDING challenge prior to provider acceptance (both providerAcceptedAt & deliveredAt null) is rejected
    const { hashOtp } = require("../../src/utils/otp");
    const preAcceptOtp = "004422";
    db.state.challenges.push({
      id: "pre-accept-chal",
      userId: STUDENT_USER_ID,
      studentId: STUDENT_ID,
      purpose: "PHONE_VERIFICATION",
      channel: "SMS",
      target: "+919876543210",
      otpHash: hashOtp({
        otp: preAcceptOtp,
        userId: STUDENT_USER_ID,
        purpose: "PHONE_VERIFICATION",
        target: "+919876543210",
        secret: SECRET_A
      }),
      status: "PENDING",
      expiresAt: new Date(Date.now() + 300000),
      attempts: 0,
      maxAttempts: 5,
      providerAcceptedAt: null,
      deliveredAt: null,
      createdAt: new Date(Date.now() + 5000)
    });
    await assert.rejects(
      () => failingHttpService.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: preAcceptOtp }),
      (err) => err.statusCode === 400 && err.code === "OTP_NOT_FOUND"
    );

    // Cleanup script entry point prints expected stats cleanly, disconnects Prisma on success/failure, redacts DB URLs
    const { runOtpCleanup, sanitizeErrorMessage } = require("../../scripts/cleanup-otp");
    let disconnectedCount = 0;
    const stdoutLines = [];
    const mockPrismaCli = {
      $disconnect: async () => {
        disconnectedCount += 1;
      }
    };
    const cleanupResult = await runOtpCleanup({
      cleanupFn: async ({ batchSize, challengeRetentionHours }) => ({
        deletedRateLimitBuckets: 4,
        deletedExpiredChallenges: 2,
        hasMoreRateLimitBuckets: true,
        hasMoreChallenges: false,
        batchSize,
        challengeRetentionHours
      }),
      prismaClient: mockPrismaCli,
      batchSize: 250,
      challengeRetentionHours: 168,
      stdout: (line) => stdoutLines.push(line)
    });
    assert.equal(cleanupResult.deletedRateLimitBuckets, 4);
    assert.equal(cleanupResult.deletedExpiredChallenges, 2);
    assert.equal(cleanupResult.hasMoreRateLimitBuckets, true);
    assert.equal(cleanupResult.hasMoreChallenges, false);
    assert.ok(cleanupResult.executedAt);
    assert.equal(stdoutLines.length, 1);

    await assert.rejects(
      () =>
        runOtpCleanup({
          cleanupFn: async () => {
            throw new Error("connect ECONNREFUSED postgresql://user:secretpass@db.internal:5432/app");
          },
          prismaClient: mockPrismaCli
        }),
      /ECONNREFUSED/
    );
    assert.equal(disconnectedCount, 2);
    assert.equal(
      sanitizeErrorMessage(new Error("failed postgresql://admin:topsecret@neon.tech:5432/db")),
      "failed [REDACTED_DATABASE_URL]"
    );
  });
});
