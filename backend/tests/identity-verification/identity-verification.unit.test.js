process.env.NODE_ENV = "test";

const path = require("path");
const { spawnSync } = require("child_process");
const dotenv = require("dotenv");
const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");

const env = require("../../src/config/env");
const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");
const {
  IdentityVerificationProvider,
  createConfiguredIdentityVerificationProvider
} = require("../../src/providers/identity-verification/identity-verification.provider");
const {
  MockIdentityVerificationProvider
} = require("../../src/providers/identity-verification/mock-identity-verification.provider");
const {
  createIdentityVerificationService,
  sanitizeSession
} = require("../../src/modules/identity-verification/identity-verification.service");
const {
  createIdentityVerificationRouter
} = require("../../src/modules/identity-verification/identity-verification.routes");
const errorMiddleware = require("../../src/middleware/error.middleware");
const notFoundMiddleware = require("../../src/middleware/not-found.middleware");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";
const SESSION_ID = "66666666-6666-4666-8666-666666666666";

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

describe("Identity Verification Unit & Security Guard Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  it("forbids MOCK_PROVIDER configuration and instantiation in production", () => {
    assert.throws(
      () => env.validateIdentityVerificationConfig("production", "MOCK_PROVIDER"),
      /SECURITY_ERROR/
    );

    assert.equal(
      env.validateIdentityVerificationConfig("production", "DISABLED"),
      "DISABLED"
    );

    assert.equal(
      env.validateIdentityVerificationConfig("development", "MOCK_PROVIDER"),
      "MOCK_PROVIDER"
    );

    assert.throws(
      () => new MockIdentityVerificationProvider({ isProduction: true }),
      /SECURITY_ERROR/
    );

    assert.throws(
      () =>
        createConfiguredIdentityVerificationProvider({
          providerName: "MOCK_PROVIDER",
          isProduction: true
        }),
      /SECURITY_ERROR/
    );
  });

  it("omits completion route when router is mounted in production with mock provider", async () => {
    const prodLikeApp = express();
    prodLikeApp.use(express.json());
    prodLikeApp.use(
      "/api/identity-verification",
      createIdentityVerificationRouter({
        service: createIdentityVerificationService({
          provider: null,
          isProduction: true
        }),
        isProduction: true,
        isMockProvider: true
      })
    );
    prodLikeApp.use(notFoundMiddleware);
    prodLikeApp.use(errorMiddleware);

    stubMethod(prisma.user, "findUnique", async () => ({
      id: STUDENT_USER_ID,
      email: "rahul@example.com",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const completeRes = await request(prodLikeApp)
      .post(`/api/identity-verification/${SESSION_ID}/complete`)
      .set("Authorization", `Bearer ${token}`)
      .send({});

    assert.equal(completeRes.status, 404);
    assert.equal(completeRes.body.error.code, "ROUTE_NOT_FOUND");
  });

  it("mock provider creates safe session metadata without storing sensitive secrets", async () => {
    const provider = new MockIdentityVerificationProvider({ sessionTtlMs: 60000 });
    const student = {
      id: STUDENT_ID,
      name: "Rahul Sharma",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE"
    };

    const created = await provider.createVerificationSession({
      sessionId: SESSION_ID,
      student
    });

    assert.equal(created.provider, "MOCK_PROVIDER");
    assert.match(created.providerTransactionId, /^mock_txn_/);
    assert.ok(created.expiresAt instanceof Date);
    assert.equal(created.safeMetadata.demoMode, true);
    assert.equal(created.safeMetadata.aadhaarNumber, undefined);

    const session = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      providerTransactionId: created.providerTransactionId
    };
    const raw = await provider.getVerificationResult({ session, student });
    const verified = provider.verifyProviderResponse({
      session,
      student,
      providerResponse: raw
    });

    assert.equal(verified.verified, true);
    assert.equal(verified.verifiedFields.FULL_NAME, "Rahul Sharma");
  });

  it("detects provider student mismatch and transaction mismatch in verifyProviderResponse", async () => {
    const student = {
      id: STUDENT_ID,
      name: "Rahul Sharma",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE"
    };
    const session = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      providerTransactionId: "mock_txn_expected"
    };

    const studentMismatchProvider = new MockIdentityVerificationProvider({
      scenario: "STUDENT_MISMATCH"
    });
    const badStudentRes = await studentMismatchProvider.getVerificationResult({ session, student });
    assert.throws(
      () =>
        studentMismatchProvider.verifyProviderResponse({
          session,
          student,
          providerResponse: badStudentRes
        }),
      (err) => err.code === "PROVIDER_STUDENT_MISMATCH"
    );

    const txnMismatchProvider = new MockIdentityVerificationProvider({
      scenario: "TRANSACTION_MISMATCH"
    });
    const badTxnRes = await txnMismatchProvider.getVerificationResult({ session, student });
    assert.throws(
      () =>
        txnMismatchProvider.verifyProviderResponse({
          session,
          student,
          providerResponse: badTxnRes
        }),
      (err) => err.code === "PROVIDER_TRANSACTION_MISMATCH"
    );
  });

  it("rejects client body attempts to pass verification fields to complete endpoint", async () => {
    stubMethod(prisma.user, "findUnique", async () => ({
      id: STUDENT_USER_ID,
      email: "rahul@example.com",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .post(`/api/identity-verification/${SESSION_ID}/complete`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        isVerified: true,
        isLocked: true,
        verificationSource: "EXTERNAL_SYNC",
        name: "Spoofed Name"
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  });

  it("enforces authentication and student-only role on verification routes", async () => {
    const unauthRes = await request(app).post("/api/identity-verification/start");
    assert.equal(unauthRes.status, 401);

    stubMethod(prisma.user, "findUnique", async () => ({
      id: FPC_USER_ID,
      email: "fpc@cmrit.ac.in",
      role: "FPC",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: null
    }));

    const fpcToken = signAccessToken({
      id: FPC_USER_ID,
      role: "FPC",
      collegeId: COLLEGE_ID,
      studentId: null
    });

    const fpcStartRes = await request(app)
      .post("/api/identity-verification/start")
      .set("Authorization", `Bearer ${fpcToken}`);
    assert.equal(fpcStartRes.status, 403);
    assert.equal(fpcStartRes.body.error.code, "INSUFFICIENT_ROLE");
  });

  it("permits MOCK_PROVIDER only in development and test while rejecting staging, QA, production, and unknown environments", () => {
    for (const allowedEnv of ["development", "test"]) {
      assert.equal(
        env.validateIdentityVerificationConfig(allowedEnv, "MOCK_PROVIDER"),
        "MOCK_PROVIDER"
      );
      assert.equal(env.validateIdentityVerificationConfig(allowedEnv, "DISABLED"), "DISABLED");
      assert.equal(env.validateIdentityVerificationConfig(allowedEnv, undefined), "MOCK_PROVIDER");

      const instance = new MockIdentityVerificationProvider({ nodeEnv: allowedEnv });
      assert.equal(instance.getProviderName(), "MOCK_PROVIDER");
      assert.equal(instance.isMock(), true);

      const configured = createConfiguredIdentityVerificationProvider({
        providerName: "MOCK_PROVIDER",
        nodeEnv: allowedEnv
      });
      assert.ok(configured instanceof MockIdentityVerificationProvider);
      assert.equal(
        createConfiguredIdentityVerificationProvider({
          providerName: "DISABLED",
          nodeEnv: allowedEnv
        }),
        null
      );
    }

    for (const forbiddenEnv of ["production", "staging", "qa", "QA", "sandbox", ""]) {
      assert.throws(
        () => env.validateIdentityVerificationConfig(forbiddenEnv, "MOCK_PROVIDER"),
        /SECURITY_ERROR/
      );
      assert.equal(env.validateIdentityVerificationConfig(forbiddenEnv, "DISABLED"), "DISABLED");
      assert.equal(env.validateIdentityVerificationConfig(forbiddenEnv, undefined), "DISABLED");

      assert.throws(
        () => new MockIdentityVerificationProvider({ nodeEnv: forbiddenEnv }),
        /SECURITY_ERROR/
      );
      assert.throws(
        () =>
          createConfiguredIdentityVerificationProvider({
            providerName: "MOCK_PROVIDER",
            nodeEnv: forbiddenEnv
          }),
        /SECURITY_ERROR/
      );
      assert.equal(
        createConfiguredIdentityVerificationProvider({
          providerName: "DISABLED",
          nodeEnv: forbiddenEnv
        }),
        null
      );
    }
  });

  it("enforces staging, QA, and production restrictions at both service and router layers", async () => {
    const devMockProvider = new MockIdentityVerificationProvider({ nodeEnv: "development" });
    const studentActor = {
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    };

    stubMethod(prisma.user, "findUnique", async () => ({
      id: STUDENT_USER_ID,
      email: "rahul@example.com",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID,
      student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
    }));

    const token = signAccessToken(studentActor);

    for (const blockedEnv of ["staging", "QA", "production"]) {
      const restrictedService = createIdentityVerificationService({
        prisma,
        provider: devMockProvider,
        nodeEnv: blockedEnv
      });

      // Service layer must block even when invoked directly (not relying only on hidden routes)
      await assert.rejects(
        () => restrictedService.startVerification(studentActor),
        (err) => err.statusCode === 503 && /MOCK_PROVIDER_FORBIDDEN/.test(err.code)
      );
      await assert.rejects(
        () => restrictedService.completeVerification(studentActor, SESSION_ID),
        (err) => err.statusCode === 503 && /MOCK_PROVIDER_FORBIDDEN/.test(err.code)
      );

      // Router layer also omits mock completion endpoint outside development/test
      const restrictedApp = express();
      restrictedApp.use(express.json());
      restrictedApp.use(
        "/api/identity-verification",
        createIdentityVerificationRouter({
          service: restrictedService,
          nodeEnv: blockedEnv,
          isMockProvider: true
        })
      );
      restrictedApp.use(notFoundMiddleware);
      restrictedApp.use(errorMiddleware);

      const completeRes = await request(restrictedApp)
        .post(`/api/identity-verification/${SESSION_ID}/complete`)
        .set("Authorization", `Bearer ${token}`)
        .send({});
      assert.equal(completeRes.status, 404);
      assert.equal(completeRes.body.error.code, "ROUTE_NOT_FOUND");
    }
  });

  it("rejects invalid provider-returned FULL_NAME, DATE_OF_BIRTH, and GENDER and records FAILED state", async () => {
    const baseStudent = {
      id: STUDENT_ID,
      userId: STUDENT_USER_ID,
      usn: "1CM24IS001",
      name: "Rahul Sharma",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE",
      collegeId: COLLEGE_ID,
      user: { id: STUDENT_USER_ID, email: "rahul@example.com", role: "STUDENT", isActive: true },
      fieldStatuses: []
    };
    const pendingSession = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      provider: "EXTERNAL_SYNC",
      status: "PENDING",
      providerTransactionId: "ext_txn_123",
      expiresAt: new Date(Date.now() + 60000),
      student: baseStudent
    };
    const actor = {
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    };

    const invalidCases = [
      {
        label: "invalid short name",
        fields: { FULL_NAME: "A", DATE_OF_BIRTH: "2004-05-12", GENDER: "MALE" },
        expectedCode: "INVALID_FULL_NAME"
      },
      {
        label: "non-string name",
        fields: { FULL_NAME: 12345, DATE_OF_BIRTH: "2004-05-12", GENDER: "MALE" },
        expectedCode: "INVALID_FULL_NAME"
      },
      {
        label: "invalid calendar DOB",
        fields: { FULL_NAME: "Rahul Sharma", DATE_OF_BIRTH: "2004-02-30", GENDER: "MALE" },
        expectedCode: "INVALID_DATE_OF_BIRTH"
      },
      {
        label: "invalid formatted DOB",
        fields: { FULL_NAME: "Rahul Sharma", DATE_OF_BIRTH: "12/05/2004", GENDER: "MALE" },
        expectedCode: "INVALID_DATE_OF_BIRTH"
      },
      {
        label: "future DOB",
        fields: { FULL_NAME: "Rahul Sharma", DATE_OF_BIRTH: "2099-01-01", GENDER: "MALE" },
        expectedCode: "INVALID_DATE_OF_BIRTH"
      },
      {
        label: "invalid gender",
        fields: { FULL_NAME: "Rahul Sharma", DATE_OF_BIRTH: "2004-05-12", GENDER: "UNKNOWN_X" },
        expectedCode: "INVALID_GENDER"
      }
    ];

    for (const testCase of invalidCases) {
      let studentUpdated = false;
      let persistedFailureCode = null;
      const loggedAudits = [];

      const customProvider = new (class extends IdentityVerificationProvider {
        getProviderName() {
          return "EXTERNAL_SYNC";
        }
        async getVerificationResult() {
          return { ok: true };
        }
        verifyProviderResponse() {
          return {
            verified: true,
            provider: "EXTERNAL_SYNC",
            sessionId: SESSION_ID,
            studentId: STUDENT_ID,
            providerTransactionId: "ext_txn_123",
            verifiedFields: testCase.fields,
            safeMetadata: { trace: "internal" }
          };
        }
      })();

      const mockPrisma = {
        identityVerificationSession: {
          findUnique: async () => pendingSession
        },
        $transaction: async (callback) =>
          callback({
            identityVerificationSession: {
              updateMany: async ({ data }) => {
                persistedFailureCode = data.failureCode;
                return { count: 1 };
              },
              findUnique: async () => ({
                ...pendingSession,
                status: "FAILED",
                failureCode: persistedFailureCode
              })
            },
            student: {
              update: async () => {
                studentUpdated = true;
                return {};
              }
            },
            auditLog: {
              create: async ({ data }) => {
                loggedAudits.push(data);
                return data;
              }
            }
          })
      };

      const service = createIdentityVerificationService({
        prisma: mockPrisma,
        provider: customProvider,
        nodeEnv: "test",
        logger: { error: () => {} }
      });

      await assert.rejects(
        () => service.completeVerification(actor, SESSION_ID),
        (err) => err.statusCode === 422 && err.code === testCase.expectedCode,
        `Expected ${testCase.expectedCode} for ${testCase.label}`
      );
      assert.equal(studentUpdated, false);
      assert.equal(persistedFailureCode, testCase.expectedCode);
      assert.equal(loggedAudits[0]?.action, "IDENTITY_VERIFICATION_FAILED");
    }
  });

  it("detects mismatched studentId, sessionId, and providerTransactionId from provider responses", async () => {
    const baseStudent = {
      id: STUDENT_ID,
      userId: STUDENT_USER_ID,
      name: "Rahul Sharma",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE",
      fieldStatuses: []
    };
    const baseSession = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      provider: "EXTERNAL_SYNC",
      status: "PENDING",
      providerTransactionId: "ext_txn_expected",
      expiresAt: new Date(Date.now() + 60000),
      student: baseStudent
    };
    const actor = {
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    };

    // Mock provider unit scenario check for session mismatch too
    const sessionMismatchMock = new MockIdentityVerificationProvider({
      scenario: "SESSION_MISMATCH"
    });
    const badSessionRaw = await sessionMismatchMock.getVerificationResult({
      session: { id: SESSION_ID, studentId: STUDENT_ID, providerTransactionId: "mock_txn_1" },
      student: baseStudent
    });
    assert.throws(
      () =>
        sessionMismatchMock.verifyProviderResponse({
          session: { id: SESSION_ID, studentId: STUDENT_ID, providerTransactionId: "mock_txn_1" },
          student: baseStudent,
          providerResponse: badSessionRaw
        }),
      (err) => err.code === "PROVIDER_SESSION_MISMATCH"
    );

    // Service-level defense-in-depth checks even if a custom adapter returns wrong IDs in verifyProviderResponse
    for (const mismatch of [
      { field: "studentId", override: { studentId: "99999999-9999-4999-8999-999999999999" }, code: "PROVIDER_STUDENT_MISMATCH" },
      { field: "sessionId", override: { sessionId: "99999999-9999-4999-8999-999999999998" }, code: "PROVIDER_SESSION_MISMATCH" },
      { field: "providerTransactionId", override: { providerTransactionId: "wrong_txn" }, code: "PROVIDER_TRANSACTION_MISMATCH" }
    ]) {
      const customProvider = new (class extends IdentityVerificationProvider {
        getProviderName() {
          return "EXTERNAL_SYNC";
        }
        async getVerificationResult() {
          return { ok: true };
        }
        verifyProviderResponse() {
          return {
            verified: true,
            provider: "EXTERNAL_SYNC",
            sessionId: SESSION_ID,
            studentId: STUDENT_ID,
            providerTransactionId: "ext_txn_expected",
            verifiedFields: {
              FULL_NAME: "Rahul Sharma",
              DATE_OF_BIRTH: "2004-05-12",
              GENDER: "MALE"
            },
            ...mismatch.override
          };
        }
      })();

      const mockPrisma = {
        identityVerificationSession: { findUnique: async () => baseSession },
        $transaction: async (callback) =>
          callback({
            identityVerificationSession: {
              updateMany: async () => ({ count: 1 }),
              findUnique: async () => ({ ...baseSession, status: "FAILED" })
            },
            auditLog: { create: async ({ data }) => data }
          })
      };

      const service = createIdentityVerificationService({
        prisma: mockPrisma,
        provider: customProvider,
        nodeEnv: "test",
        logger: { error: () => {} }
      });

      await assert.rejects(
        () => service.completeVerification(actor, SESSION_ID),
        (err) => err.statusCode === 422 && err.code === mismatch.code
      );
    }
  });

  it("rejects mock verification if provider-returned values mismatch existing student profile", async () => {
    const baseStudent = {
      id: STUDENT_ID,
      userId: STUDENT_USER_ID,
      name: "Rahul Sharma",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE",
      fieldStatuses: []
    };
    const pendingSession = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      provider: "MOCK_PROVIDER",
      status: "PENDING",
      providerTransactionId: "mock_txn_123",
      expiresAt: new Date(Date.now() + 60000),
      student: baseStudent
    };
    const actor = {
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    };

    const divergingMock = new MockIdentityVerificationProvider({ nodeEnv: "test" });
    divergingMock.verifyProviderResponse = () => ({
      verified: true,
      providerTransactionId: "mock_txn_123",
      verifiedFields: {
        FULL_NAME: "Different Person",
        DATE_OF_BIRTH: "2004-05-12",
        GENDER: "MALE"
      },
      safeMetadata: { demoMode: true }
    });

    const service = createIdentityVerificationService({
      prisma: {
        identityVerificationSession: { findUnique: async () => pendingSession },
        $transaction: async (callback) =>
          callback({
            identityVerificationSession: {
              updateMany: async () => ({ count: 1 }),
              findUnique: async () => ({ ...pendingSession, status: "FAILED" })
            },
            auditLog: { create: async ({ data }) => data }
          })
      },
      provider: divergingMock,
      nodeEnv: "test",
      logger: { error: () => {} }
    });

    await assert.rejects(
      () => service.completeVerification(actor, SESSION_ID),
      (err) => err.statusCode === 422 && err.code === "MOCK_IDENTITY_MISMATCH"
    );
  });

  it("applies validated fields from trusted non-mock provider and updates Student, field statuses, session, and audit in one transaction; rolls back if audit fails", async () => {
    const trustedProvider = new (class extends IdentityVerificationProvider {
      getProviderName() {
        return "EXTERNAL_SYNC";
      }
      isMock() {
        return false;
      }
      async getVerificationResult() {
        return { verified: true };
      }
      verifyProviderResponse() {
        return {
          verified: true,
          provider: "EXTERNAL_SYNC",
          sessionId: SESSION_ID,
          studentId: STUDENT_ID,
          providerTransactionId: "ext_txn_ok",
          verifiedFields: {
            FULL_NAME: "  Rahul   Kumar  Sharma  ",
            DATE_OF_BIRTH: "2004-05-15",
            GENDER: "other"
          },
          safeMetadata: { internalRawPayload: "MUST_NOT_BE_EXPOSED" }
        };
      }
    })();

    const initialStudent = {
      id: STUDENT_ID,
      userId: STUDENT_USER_ID,
      usn: "1CM24IS001",
      name: "Old Name",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE",
      collegeId: COLLEGE_ID,
      college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
      user: { id: STUDENT_USER_ID, email: "rahul@example.com", role: "STUDENT", isActive: true },
      fieldStatuses: [],
      identityVerified: false
    };
    const initialSession = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      provider: "EXTERNAL_SYNC",
      status: "PENDING",
      providerTransactionId: "ext_txn_ok",
      expiresAt: new Date(Date.now() + 60000),
      student: initialStudent
    };

    const txState = {
      student: { ...initialStudent, fieldStatuses: [] },
      session: { ...initialSession },
      audits: []
    };

    const atomicPrisma = {
      identityVerificationSession: { findUnique: async () => ({ ...txState.session, student: txState.student }) },
      $transaction: async (callback) => {
        const snapshot = {
          student: { ...txState.student, fieldStatuses: [...txState.student.fieldStatuses] },
          session: { ...txState.session },
          auditsLen: txState.audits.length
        };
        try {
          return await callback({
            identityVerificationSession: {
              updateMany: async ({ data }) => {
                txState.session = { ...txState.session, ...data };
                return { count: 1 };
              },
              findUnique: async () => txState.session
            },
            profileFieldStatus: {
              upsert: async ({ where, update }) => {
                const fieldName = where.studentId_fieldName.fieldName;
                txState.student.fieldStatuses.push({ fieldName, ...update });
                return update;
              }
            },
            student: {
              update: async ({ data }) => {
                txState.student = { ...txState.student, ...data };
                return txState.student;
              },
              findUnique: async () => txState.student
            },
            auditLog: {
              create: async ({ data }) => {
                txState.audits.push(data);
                return data;
              }
            }
          });
        } catch (err) {
          txState.student = snapshot.student;
          txState.session = snapshot.session;
          txState.audits.length = snapshot.auditsLen;
          throw err;
        }
      }
    };

    const actor = {
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    };

    const service = createIdentityVerificationService({
      prisma: atomicPrisma,
      provider: trustedProvider,
      nodeEnv: "production"
    });

    const completed = await service.completeVerification(actor, SESSION_ID);
    assert.equal(completed.verificationStatus, "VERIFIED");
    assert.equal(completed.isMock, false);
    assert.equal(completed.profile.name, "Rahul Kumar Sharma");
    assert.equal(completed.profile.dateOfBirth, "2004-05-15");
    assert.equal(completed.profile.gender, "OTHER");
    assert.equal(completed.profile.identityVerified, true);
    assert.equal(completed.profile.fields.FULL_NAME.verificationSource, "EXTERNAL_SYNC");
    assert.equal(completed.profile.fields.FULL_NAME.isLocked, true);
    assert.equal(txState.audits[0]?.action, "IDENTITY_VERIFICATION_COMPLETED");
    // Ensure raw provider metadata is never leaked in response
    assert.equal(completed.session.metadata, undefined);
    assert.equal(completed.session.providerTransactionId, undefined);

    // Now test atomic rollback when auditLog.create fails
    txState.student = { ...initialStudent, fieldStatuses: [] };
    txState.session = { ...initialSession };
    txState.audits = [];

    const failingAuditPrisma = {
      identityVerificationSession: atomicPrisma.identityVerificationSession,
      $transaction: async (callback) => {
        const snapshot = {
          student: { ...txState.student, fieldStatuses: [] },
          session: { ...txState.session }
        };
        try {
          return await callback({
            identityVerificationSession: {
              updateMany: async ({ data }) => {
                txState.session = { ...txState.session, ...data };
                return { count: 1 };
              },
              findUnique: async () => txState.session
            },
            profileFieldStatus: {
              upsert: async ({ where, update }) => {
                txState.student.fieldStatuses.push({ fieldName: where.studentId_fieldName.fieldName, ...update });
                return update;
              }
            },
            student: {
              update: async ({ data }) => {
                txState.student = { ...txState.student, ...data };
                return txState.student;
              },
              findUnique: async () => txState.student
            },
            auditLog: {
              create: async () => {
                throw new Error("Audit table write failure");
              }
            }
          });
        } catch (err) {
          txState.student = snapshot.student;
          txState.session = snapshot.session;
          throw err;
        }
      }
    };

    const rollbackService = createIdentityVerificationService({
      prisma: failingAuditPrisma,
      provider: trustedProvider,
      nodeEnv: "production"
    });

    await assert.rejects(
      () => rollbackService.completeVerification(actor, SESSION_ID),
      /Audit table write failure/
    );
    assert.equal(txState.student.name, "Old Name");
    assert.equal(txState.student.identityVerified, false);
    assert.equal(txState.session.status, "PENDING");
    assert.equal(txState.student.fieldStatuses.length, 0);
  });

  it("compensates created provider session when DB persistence fails and preserves original DB error even if cleanup fails", async () => {
    const actor = {
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    };
    const activeStudent = {
      id: STUDENT_ID,
      userId: STUDENT_USER_ID,
      name: "Rahul Sharma",
      dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
      gender: "MALE",
      user: { id: STUDENT_USER_ID, isActive: true },
      fieldStatuses: []
    };

    // 1. Cleanup called when DB fails
    let cleanupArgs = null;
    const providerWithCleanup = {
      getProviderName: () => "MOCK_PROVIDER",
      isMock: () => true,
      createVerificationSession: async ({ sessionId }) => ({
        provider: "MOCK_PROVIDER",
        providerTransactionId: "mock_txn_cleanup_test",
        expiresAt: new Date(Date.now() + 60000),
        safeMetadata: { sessionRef: sessionId }
      }),
      cancelVerificationSession: async (args) => {
        cleanupArgs = args;
        return { cancelled: true };
      }
    };

    const serviceCleanupOk = createIdentityVerificationService({
      prisma: {
        student: { findUnique: async () => activeStudent },
        $transaction: async () => {
          throw new Error("DB_CONNECTION_LOST");
        }
      },
      provider: providerWithCleanup,
      nodeEnv: "test"
    });

    await assert.rejects(
      () => serviceCleanupOk.startVerification(actor),
      /DB_CONNECTION_LOST/
    );
    assert.ok(cleanupArgs);
    assert.equal(cleanupArgs.providerTransactionId, "mock_txn_cleanup_test");
    assert.equal(cleanupArgs.studentId, STUDENT_ID);

    // 2. Original DB error NOT masked if cleanup also throws
    const capturedLogs = [];
    const failingCleanupProvider = {
      ...providerWithCleanup,
      cancelVerificationSession: async () => {
        throw new Error("Provider cancel endpoint unreachable");
      }
    };

    const serviceBothFail = createIdentityVerificationService({
      prisma: {
        student: { findUnique: async () => activeStudent },
        $transaction: async () => {
          const err = new Error("Unique pending constraint hit");
          err.code = "P2002";
          throw err;
        }
      },
      provider: failingCleanupProvider,
      nodeEnv: "test",
      logger: {
        error: (...args) => capturedLogs.push(args)
      }
    });

    await assert.rejects(
      () => serviceBothFail.startVerification(actor),
      (err) => err.statusCode === 409 && err.code === "PENDING_VERIFICATION_SESSION_EXISTS"
    );
    assert.equal(capturedLogs.length, 1);
    assert.equal(capturedLogs[0][1].event, "provider_session_cleanup_failed");
  });

  it("sanitizeSession exposes only approved public fields and strips raw metadata and internal diagnostics", async () => {
    const rawDbSession = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      initiatedByUserId: STUDENT_USER_ID,
      provider: "MOCK_PROVIDER",
      status: "FAILED",
      providerTransactionId: "secret_txn_id_999",
      failureCode: "INTERNAL_SQL_CRASH_42",
      failureReason: "SELECT * FROM secret WHERE token=abc123 failed on host 10.0.1.9",
      metadata: { rawAadhaarPayload: "sensitive", traceId: "xyz" },
      expiresAt: new Date("2026-11-10T10:15:00.000Z"),
      completedAt: new Date("2026-11-10T10:01:00.000Z"),
      createdAt: new Date("2026-11-10T10:00:00.000Z"),
      updatedAt: new Date("2026-11-10T10:01:00.000Z")
    };

    const safe = sanitizeSession(rawDbSession, true);
    assert.deepEqual(Object.keys(safe).sort(), [
      "completedAt",
      "expiresAt",
      "failureCode",
      "failureMessage",
      "id",
      "isMock",
      "notice",
      "provider",
      "status"
    ]);
    assert.equal(safe.metadata, undefined);
    assert.equal(safe.failureReason, undefined);
    assert.equal(safe.providerTransactionId, undefined);
    assert.equal(safe.studentId, undefined);
    assert.equal(safe.failureCode, "PROVIDER_ERROR");
    assert.equal(safe.failureMessage, "Identity verification could not be completed due to a provider error");
    assert.match(safe.notice, /Demo verification/i);

    // Also verify unexpected internal provider error logs scrubbed diagnostics and never leaks secrets to client
    const capturedLogs = [];
    const noisyProvider = {
      getProviderName: () => "EXTERNAL_SYNC",
      isMock: () => false,
      getVerificationResult: async () => {
        throw new Error(
          "Upstream failed https://svc:super_secret_pw@10.2.3.4/api?token=live_tok_999 Aadhaar 1234-5678-9012"
        );
      }
    };
    const pendingSession = {
      id: SESSION_ID,
      studentId: STUDENT_ID,
      provider: "EXTERNAL_SYNC",
      status: "PENDING",
      providerTransactionId: "ext_txn_999",
      expiresAt: new Date(Date.now() + 60000),
      student: { id: STUDENT_ID, fieldStatuses: [] }
    };
    let savedFailureReason = null;

    const service = createIdentityVerificationService({
      prisma: {
        identityVerificationSession: { findUnique: async () => pendingSession },
        $transaction: async (callback) =>
          callback({
            identityVerificationSession: {
              updateMany: async ({ data }) => {
                savedFailureReason = data.failureReason;
                return { count: 1 };
              },
              findUnique: async () => ({
                ...pendingSession,
                status: "FAILED",
                failureCode: "PROVIDER_ERROR",
                failureReason: savedFailureReason
              })
            },
            auditLog: { create: async ({ data }) => data }
          })
      },
      provider: noisyProvider,
      nodeEnv: "production",
      logger: {
        error: (...args) => capturedLogs.push(args)
      }
    });

    await assert.rejects(
      () =>
        service.completeVerification(
          { id: STUDENT_USER_ID, role: "STUDENT", collegeId: COLLEGE_ID, studentId: STUDENT_ID },
          SESSION_ID
        ),
      (err) =>
        err.statusCode === 503 &&
        err.code === "IDENTITY_VERIFICATION_PROVIDER_ERROR" &&
        !err.message.includes("super_secret_pw") &&
        !err.message.includes("live_tok_999") &&
        !err.message.includes("1234-5678-9012")
    );
    assert.ok(!savedFailureReason.includes("super_secret_pw"));
    assert.equal(capturedLogs.length, 1);
    const loggedDiagnostic = capturedLogs[0][1].diagnostic;
    assert.ok(!loggedDiagnostic.includes("super_secret_pw"));
    assert.ok(!loggedDiagnostic.includes("live_tok_999"));
    assert.ok(!loggedDiagnostic.includes("1234-5678-9012"));
    assert.ok(loggedDiagnostic.includes("[REDACTED]"));
  });

  it("fails closed on env initialization when NODE_ENV is unset, empty, or unknown and preserves development and test behavior", () => {
    const backendRoot = path.resolve(__dirname, "../..");
    const envModulePath = require.resolve("../../src/config/env");

    function initEnvSubprocess(envOverrides) {
      const childEnv = { ...process.env };
      delete childEnv.NODE_ENV;
      delete childEnv.IDENTITY_VERIFICATION_PROVIDER;
      delete childEnv.EMAIL_PROVIDER;
      delete childEnv.SMS_PROVIDER;
      childEnv.DATABASE_URL = "postgresql://postgres@127.0.0.1:5432/subprocess_check";
      childEnv.JWT_SECRET = "subprocess-check-secret-at-least-32-chars!";
      childEnv.OTP_HASH_SECRET = "subprocess-otp-hmac-secret-minimum-32-chars!";

      for (const [key, value] of Object.entries(envOverrides)) {
        if (value === undefined) {
          delete childEnv[key];
        } else {
          childEnv[key] = value;
        }
      }

      const script = [
        "const env = require('./src/config/env');",
        "const { createConfiguredIdentityVerificationProvider } = require('./src/providers/identity-verification/identity-verification.provider');",
        "const provider = createConfiguredIdentityVerificationProvider();",
        "console.log(JSON.stringify({",
        "  nodeEnv: env.nodeEnv,",
        "  isTest: env.isTest,",
        "  isProduction: env.isProduction,",
        "  identityVerificationProvider: env.identityVerificationProvider,",
        "  providerInstanceName: provider ? provider.getProviderName() : null",
        "}));"
      ].join(" ");

      return spawnSync(process.execPath, ["-e", script], {
        cwd: backendRoot,
        env: childEnv,
        encoding: "utf8"
      });
    }

    // 1. Unset, empty, whitespace, and unknown NODE_ENV default to DISABLED and never start MOCK_PROVIDER
    for (const badEnv of [undefined, "", "   ", "unknown_env", "staging", "QA"]) {
      const safeDefaultRun = initEnvSubprocess({ NODE_ENV: badEnv });
      assert.equal(safeDefaultRun.status, 0, safeDefaultRun.stderr);
      const parsed = JSON.parse(safeDefaultRun.stdout.trim().split(/\r?\n/).pop());
      assert.equal(parsed.isTest, false);
      assert.equal(parsed.isProduction, false);
      assert.equal(parsed.identityVerificationProvider, "DISABLED");
      assert.equal(parsed.providerInstanceName, null);
      if (badEnv === undefined || badEnv.trim() === "") {
        assert.equal(parsed.nodeEnv, null);
      }

      // Explicitly configuring MOCK_PROVIDER must fail initialization
      const mockRejectedRun = initEnvSubprocess({
        NODE_ENV: badEnv,
        IDENTITY_VERIFICATION_PROVIDER: "MOCK_PROVIDER"
      });
      assert.notEqual(mockRejectedRun.status, 0);
      assert.match(mockRejectedRun.stderr, /SECURITY_ERROR/);

      // DISABLED must remain valid in every environment
      const disabledRun = initEnvSubprocess({
        NODE_ENV: badEnv,
        IDENTITY_VERIFICATION_PROVIDER: "DISABLED"
      });
      assert.equal(disabledRun.status, 0, disabledRun.stderr);
      const parsedDisabled = JSON.parse(disabledRun.stdout.trim().split(/\r?\n/).pop());
      assert.equal(parsedDisabled.identityVerificationProvider, "DISABLED");
      assert.equal(parsedDisabled.providerInstanceName, null);
    }

    // 2. Explicit NODE_ENV=development and NODE_ENV=test initialize MOCK_PROVIDER properly
    for (const allowedEnv of ["development", "test"]) {
      const allowedRun = initEnvSubprocess({ NODE_ENV: allowedEnv });
      assert.equal(allowedRun.status, 0, allowedRun.stderr);
      const parsedAllowed = JSON.parse(allowedRun.stdout.trim().split(/\r?\n/).pop());
      assert.equal(parsedAllowed.nodeEnv, allowedEnv);
      assert.equal(parsedAllowed.isTest, allowedEnv === "test");
      assert.equal(parsedAllowed.identityVerificationProvider, "MOCK_PROVIDER");
      assert.equal(parsedAllowed.providerInstanceName, "MOCK_PROVIDER");

      const allowedDisabledRun = initEnvSubprocess({
        NODE_ENV: allowedEnv,
        IDENTITY_VERIFICATION_PROVIDER: "DISABLED"
      });
      assert.equal(allowedDisabledRun.status, 0, allowedDisabledRun.stderr);
      const parsedAllowedDisabled = JSON.parse(allowedDisabledRun.stdout.trim().split(/\r?\n/).pop());
      assert.equal(parsedAllowedDisabled.identityVerificationProvider, "DISABLED");
      assert.equal(parsedAllowedDisabled.providerInstanceName, null);
    }

    // 3. Reload env module in-isolation (with dotenv.config stubbed) to verify DATABASE_URL & JWT test defaults
    const originalCachedEnvModule = require.cache[envModulePath];
    const savedEnvSnapshot = {
      NODE_ENV: process.env.NODE_ENV,
      DATABASE_URL: process.env.DATABASE_URL,
      JWT_SECRET: process.env.JWT_SECRET,
      IDENTITY_VERIFICATION_PROVIDER: process.env.IDENTITY_VERIFICATION_PROVIDER
    };
    stubMethod(dotenv, "config", () => ({ parsed: {} }));

    const loadIsolatedEnv = (overrides) => {
      delete process.env.NODE_ENV;
      delete process.env.DATABASE_URL;
      delete process.env.JWT_SECRET;
      delete process.env.IDENTITY_VERIFICATION_PROVIDER;
      for (const [k, v] of Object.entries(overrides)) {
        if (v !== undefined) {
          process.env[k] = v;
        }
      }
      delete require.cache[envModulePath];
      return require(envModulePath);
    };

    try {
      const testEnvLoaded = loadIsolatedEnv({ NODE_ENV: "test" });
      assert.equal(testEnvLoaded.nodeEnv, "test");
      assert.equal(testEnvLoaded.isTest, true);
      assert.equal(testEnvLoaded.databaseUrl, "postgresql://localhost:5432/test_db");
      assert.equal(testEnvLoaded.jwtSecret, "test-only-jwt-secret-key-do-not-use-in-prod");
      assert.equal(testEnvLoaded.identityVerificationProvider, "MOCK_PROVIDER");

      // Unset or empty NODE_ENV must NOT inherit test fallbacks or default to development
      assert.throws(
        () => loadIsolatedEnv({}),
        /Missing required environment variable: DATABASE_URL/
      );
      assert.throws(
        () => loadIsolatedEnv({ NODE_ENV: "" }),
        /Missing required environment variable: DATABASE_URL/
      );
    } finally {
      for (const [k, v] of Object.entries(savedEnvSnapshot)) {
        if (v === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = v;
        }
      }
      if (originalCachedEnvModule) {
        require.cache[envModulePath] = originalCachedEnvModule;
      } else {
        delete require.cache[envModulePath];
      }
    }
  });
});
