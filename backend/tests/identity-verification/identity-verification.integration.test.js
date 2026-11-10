process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "MOCK_EMAIL_PROVIDER";
process.env.SMS_PROVIDER = "MOCK_SMS_PROVIDER";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");

const RUN_DB_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === "1";

if (RUN_DB_TESTS && process.env.DATABASE_URL?.includes("neon.tech")) {
  throw new Error(
    "SAFETY_ERROR: Refusing to run destructive integration tests against a shared Neon database."
  );
}

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { hashPassword } = require("../../src/utils/password");
const { signAccessToken } = require("../../src/utils/jwt");
const {
  getLastDeliveredEmailOtpForTest
} = require("../../src/providers/notifications/email-delivery.provider");
const {
  IdentityVerificationProvider
} = require("../../src/providers/identity-verification/identity-verification.provider");
const {
  MockIdentityVerificationProvider
} = require("../../src/providers/identity-verification/mock-identity-verification.provider");
const {
  createIdentityVerificationService
} = require("../../src/modules/identity-verification/identity-verification.service");
const {
  createIdentityVerificationRouter
} = require("../../src/modules/identity-verification/identity-verification.routes");
const errorMiddleware = require("../../src/middleware/error.middleware");
const notFoundMiddleware = require("../../src/middleware/not-found.middleware");

function buildTestAppWithProvider(provider, { nodeEnv = "test", logger } = {}) {
  const testApp = express();
  testApp.use(express.json());
  const service = createIdentityVerificationService({
    prisma,
    provider,
    nodeEnv,
    logger
  });
  testApp.use(
    "/api/identity-verification",
    createIdentityVerificationRouter({
      service,
      nodeEnv,
      isMockProvider: Boolean(provider?.isMock?.())
    })
  );
  testApp.use(notFoundMiddleware);
  testApp.use(errorMiddleware);
  return testApp;
}

describe(
  "Identity Verification PostgreSQL Integration & Concurrency Tests",
  { skip: !RUN_DB_TESTS ? "Set RUN_DB_INTEGRATION_TESTS=1 against disposable PostgreSQL" : false },
  () => {
    let cmritCollege;
    let otherCollege;
    let rahulUser;
    let rahulStudent;
    let priyaUser;
    let priyaStudent;
    let fpcUser;
    let adminUser;
    let otherCollegeStudent;

    let rahulToken;
    let priyaToken;
    let fpcToken;
    let adminToken;

    before(async () => {
      // Ensure seeded baseline data is intact before tests
      cmritCollege = await prisma.college.findUnique({ where: { code: "CMRIT" } });
      assert.ok(cmritCollege, "Seeded CMRIT college must exist");

      rahulUser = await prisma.user.findUnique({
        where: { email: "rahul@example.com" },
        include: { student: true }
      });
      priyaUser = await prisma.user.findUnique({
        where: { email: "priya@example.com" },
        include: { student: true }
      });
      fpcUser = await prisma.user.findUnique({ where: { email: "fpc@cmrit.ac.in" } });
      assert.ok(rahulUser?.student && priyaUser?.student && fpcUser);

      rahulStudent = rahulUser.student;
      priyaStudent = priyaUser.student;

      // Create disposable second college + student + admin user for cross-college and admin tests
      otherCollege = await prisma.college.upsert({
        where: { code: "OTHER_TEST" },
        update: {},
        create: { name: "Other Engineering College", code: "OTHER_TEST", city: "Mysuru", state: "Karnataka" }
      });

      const adminHash = await hashPassword("admin_test_pass_123");
      adminUser = await prisma.user.upsert({
        where: { email: "admin_test@portal.local" },
        update: { role: "ADMIN", isActive: true },
        create: {
          email: "admin_test@portal.local",
          password: adminHash,
          passwordHash: adminHash,
          role: "ADMIN",
          isActive: true
        }
      });

      const otherHash = await hashPassword("other_test_pass_123");
      const otherUser = await prisma.user.upsert({
        where: { email: "other_student@other.ac.in" },
        update: { collegeId: otherCollege.id },
        create: {
          email: "other_student@other.ac.in",
          password: otherHash,
          passwordHash: otherHash,
          role: "STUDENT",
          isActive: true,
          collegeId: otherCollege.id
        }
      });

      otherCollegeStudent = await prisma.student.upsert({
        where: { usn: "1OT24CS099" },
        update: { collegeId: otherCollege.id },
        create: {
          userId: otherUser.id,
          usn: "1OT24CS099",
          name: "Other College Student",
          branch: "CSE",
          department: "CSE",
          batch: 2028,
          cgpa: 8.1,
          collegeId: otherCollege.id,
          dateOfBirth: new Date("2004-03-10T00:00:00.000Z"),
          gender: "FEMALE"
        }
      });

      rahulToken = signAccessToken({
        id: rahulUser.id,
        role: "STUDENT",
        collegeId: cmritCollege.id,
        studentId: rahulStudent.id
      });
      priyaToken = signAccessToken({
        id: priyaUser.id,
        role: "STUDENT",
        collegeId: cmritCollege.id,
        studentId: priyaStudent.id
      });
      fpcToken = signAccessToken({
        id: fpcUser.id,
        role: "FPC",
        collegeId: cmritCollege.id,
        studentId: null
      });
      adminToken = signAccessToken({
        id: adminUser.id,
        role: "ADMIN",
        collegeId: null,
        studentId: null
      });
    });

    beforeEach(async () => {
      // Reset Rahul & Priya identity verification, contact OTP challenges, and change requests cleanly between test cases
      await prisma.otpRateLimitBucket.deleteMany({});
      for (const s of [rahulStudent, priyaStudent]) {
        await prisma.contactVerificationChallenge.deleteMany({ where: { studentId: s.id } });
        await prisma.identityVerificationSession.deleteMany({ where: { studentId: s.id } });
        await prisma.profileChangeRequest.deleteMany({ where: { studentId: s.id } });
        await prisma.auditLog.deleteMany({ where: { targetStudentId: s.id } });
        await prisma.student.update({
          where: { id: s.id },
          data: {
            identityVerified: false,
            dateOfBirth: s.id === rahulStudent.id
              ? new Date("2004-05-12T00:00:00.000Z")
              : new Date("2004-09-20T00:00:00.000Z"),
            name: s.id === rahulStudent.id ? "Rahul Sharma" : "Priya Sharma",
            gender: s.id === rahulStudent.id ? "MALE" : "FEMALE",
            phoneNumber: s.id === rahulStudent.id ? "+919876543210" : "+919876543211",
            personalEmail: s.id === rahulStudent.id ? "rahul.personal@gmail.com" : "priya.personal@gmail.com"
          }
        });

        for (const fieldName of ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"]) {
          await prisma.profileFieldStatus.upsert({
            where: { studentId_fieldName: { studentId: s.id, fieldName } },
            update: {
              isVerified: false,
              isLocked: false,
              verificationSource: "NONE",
              allowChangeRequest: true,
              verifiedAt: null,
              verifiedById: null
            },
            create: {
              studentId: s.id,
              fieldName,
              isVerified: false,
              isLocked: false,
              verificationSource: "NONE",
              allowChangeRequest: true
            }
          });
        }

        await prisma.profileFieldStatus.upsert({
          where: { studentId_fieldName: { studentId: s.id, fieldName: "PHONE_NUMBER" } },
          update: { isVerified: true, isLocked: false, verificationSource: "PHONE_OTP", allowChangeRequest: false },
          create: { studentId: s.id, fieldName: "PHONE_NUMBER", isVerified: true, isLocked: false, verificationSource: "PHONE_OTP", allowChangeRequest: false }
        });

        await prisma.profileFieldStatus.upsert({
          where: { studentId_fieldName: { studentId: s.id, fieldName: "PERSONAL_EMAIL" } },
          update: { isVerified: true, isLocked: false, verificationSource: "EMAIL_OTP", allowChangeRequest: false },
          create: { studentId: s.id, fieldName: "PERSONAL_EMAIL", isVerified: true, isLocked: false, verificationSource: "EMAIL_OTP", allowChangeRequest: false }
        });
      }
    });

    after(async () => {
      await prisma.$disconnect();
    });

    it("starts, completes, locks all 3 identity fields with MOCK_PROVIDER, and creates audit logs", async () => {
      // Unverified baseline check
      const initialStatus = await request(app)
        .get("/api/identity-verification/status")
        .set("Authorization", `Bearer ${rahulToken}`);

      assert.equal(initialStatus.status, 200);
      assert.equal(initialStatus.body.data.status, "UNVERIFIED");
      assert.equal(initialStatus.body.data.canStartVerification, true);
      assert.deepEqual(initialStatus.body.data.allowedChangeRequestFields, [
        "FULL_NAME",
        "DATE_OF_BIRTH",
        "GENDER"
      ]);

      // Start session
      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);

      assert.equal(startRes.status, 201);
      const { session } = startRes.body.data;
      assert.equal(session.status, "PENDING");
      assert.equal(session.provider, "MOCK_PROVIDER");
      assert.equal(session.isMock, true);
      assert.equal(session.metadata, undefined);
      assert.equal(session.providerTransactionId, undefined);
      assert.equal(session.failureReason, undefined);
      assert.ok(session.notice);

      // Complete session
      const completeRes = await request(app)
        .post(`/api/identity-verification/${session.id}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});

      assert.equal(completeRes.status, 200);
      assert.equal(completeRes.body.data.verificationStatus, "VERIFIED");
      assert.equal(completeRes.body.data.verificationSource, "MOCK_PROVIDER");
      assert.equal(completeRes.body.data.displayBadge, "Demo identity verified — mock provider");
      assert.equal(completeRes.body.data.displayShortBadge, "Demo identity verified");
      assert.equal(completeRes.body.data.session.metadata, undefined);
      assert.equal(completeRes.body.data.session.providerTransactionId, undefined);

      // Verify PostgreSQL state directly
      const dbStudent = await prisma.student.findUnique({
        where: { id: rahulStudent.id },
        include: { fieldStatuses: true }
      });
      assert.equal(dbStudent.identityVerified, true);

      for (const fieldName of ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"]) {
        const fs = dbStudent.fieldStatuses.find((entry) => entry.fieldName === fieldName);
        assert.equal(fs.isVerified, true);
        assert.equal(fs.isLocked, true);
        assert.equal(fs.verificationSource, "MOCK_PROVIDER");
        assert.equal(fs.allowChangeRequest, false);
        assert.ok(fs.verifiedAt);
      }

      // Contact & college fields unaffected by identity verification
      const collegeField = dbStudent.fieldStatuses.find((entry) => entry.fieldName === "COLLEGE");
      assert.equal(collegeField.verificationSource, "COLLEGE_POLICY");

      const audits = await prisma.auditLog.findMany({
        where: { targetStudentId: rahulStudent.id },
        orderBy: { createdAt: "asc" }
      });
      assert.deepEqual(
        audits.map((a) => a.action),
        ["IDENTITY_VERIFICATION_STARTED", "IDENTITY_VERIFICATION_COMPLETED"]
      );

      // Profile API reflects locked fields and hides them from allowedChangeRequestFields
      const profileRes = await request(app)
        .get("/api/students/me")
        .set("Authorization", `Bearer ${rahulToken}`);

      assert.equal(profileRes.status, 200);
      assert.deepEqual(profileRes.body.data.allowedChangeRequestFields, []);
      assert.equal(profileRes.body.data.identityVerification.displayShortBadge, "Demo identity verified");
      assert.equal(profileRes.body.data.fields.FULL_NAME.displayIndicator, "Demo identity verified");
    });

    it("enforces PostgreSQL partial unique index against concurrent /start requests", async () => {
      const results = await Promise.all([
        request(app)
          .post("/api/identity-verification/start")
          .set("Authorization", `Bearer ${rahulToken}`),
        request(app)
          .post("/api/identity-verification/start")
          .set("Authorization", `Bearer ${rahulToken}`)
      ]);

      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [201, 409]);

      const pendingCount = await prisma.identityVerificationSession.count({
        where: { studentId: rahulStudent.id, status: "PENDING" }
      });
      assert.equal(pendingCount, 1);
    });

    it("prevents double completion under concurrent /complete requests and replay attacks", async () => {
      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      const sessionId = startRes.body.data.session.id;

      const [resA, resB] = await Promise.all([
        request(app)
          .post(`/api/identity-verification/${sessionId}/complete`)
          .set("Authorization", `Bearer ${rahulToken}`)
          .send({}),
        request(app)
          .post(`/api/identity-verification/${sessionId}/complete`)
          .set("Authorization", `Bearer ${rahulToken}`)
          .send({})
      ]);

      const statuses = [resA.status, resB.status].sort();
      assert.deepEqual(statuses, [200, 409]);

      // Replay after completion must also fail with 409
      const replayRes = await request(app)
        .post(`/api/identity-verification/${sessionId}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});
      assert.equal(replayRes.status, 409);
      assert.equal(replayRes.body.error.code, "SESSION_ALREADY_COMPLETED");

      // Only one COMPLETED audit entry exists
      const completedAudits = await prisma.auditLog.count({
        where: {
          targetStudentId: rahulStudent.id,
          action: "IDENTITY_VERIFICATION_COMPLETED"
        }
      });
      assert.equal(completedAudits, 1);
    });

    it("persists FAILED state and audit log without locking fields when provider fails or mismatches", async () => {
      const failApp = buildTestAppWithProvider(
        new MockIdentityVerificationProvider({ scenario: "PROVIDER_FAILURE" })
      );

      const startRes = await request(failApp)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      const sessionId = startRes.body.data.session.id;

      const completeRes = await request(failApp)
        .post(`/api/identity-verification/${sessionId}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});

      assert.equal(completeRes.status, 422);
      assert.equal(completeRes.body.error.code, "IDENTITY_VERIFICATION_FAILED");

      const dbSession = await prisma.identityVerificationSession.findUnique({
        where: { id: sessionId }
      });
      assert.equal(dbSession.status, "FAILED");
      assert.equal(dbSession.failureCode, "MOCK_VERIFICATION_REJECTED");

      const dbField = await prisma.profileFieldStatus.findUnique({
        where: {
          studentId_fieldName: { studentId: rahulStudent.id, fieldName: "FULL_NAME" }
        }
      });
      assert.equal(dbField.isVerified, false);
      assert.equal(dbField.isLocked, false);

      const failedAudit = await prisma.auditLog.findFirst({
        where: {
          entityId: sessionId,
          action: "IDENTITY_VERIFICATION_FAILED"
        }
      });
      assert.ok(failedAudit);

      // Mismatch scenario
      const mismatchApp = buildTestAppWithProvider(
        new MockIdentityVerificationProvider({ scenario: "STUDENT_MISMATCH" })
      );
      const start2 = await request(mismatchApp)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      const res2 = await request(mismatchApp)
        .post(`/api/identity-verification/${start2.body.data.session.id}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});

      assert.equal(res2.status, 422);
      assert.equal(res2.body.error.code, "PROVIDER_STUDENT_MISMATCH");
    });

    it("rejects expired sessions, marks EXPIRED, and allows starting a fresh session", async () => {
      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      const sessionId = startRes.body.data.session.id;

      await prisma.identityVerificationSession.update({
        where: { id: sessionId },
        data: { expiresAt: new Date(Date.now() - 60000) }
      });

      const expiredRes = await request(app)
        .post(`/api/identity-verification/${sessionId}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});

      assert.equal(expiredRes.status, 410);
      assert.equal(expiredRes.body.error.code, "SESSION_EXPIRED");

      const dbExpired = await prisma.identityVerificationSession.findUnique({
        where: { id: sessionId }
      });
      assert.equal(dbExpired.status, "EXPIRED");

      // Starting a new session succeeds cleanly
      const newStart = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(newStart.status, 201);
      assert.notEqual(newStart.body.data.session.id, sessionId);
    });

    it("enforces session ownership, missing session, and cancel permissions", async () => {
      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      const sessionId = startRes.body.data.session.id;

      // Priya cannot complete or cancel Rahul's session
      const priyaComplete = await request(app)
        .post(`/api/identity-verification/${sessionId}/complete`)
        .set("Authorization", `Bearer ${priyaToken}`)
        .send({});
      assert.equal(priyaComplete.status, 403);
      assert.equal(priyaComplete.body.error.code, "SESSION_OWNERSHIP_VIOLATION");

      const priyaCancel = await request(app)
        .post(`/api/identity-verification/${sessionId}/cancel`)
        .set("Authorization", `Bearer ${priyaToken}`)
        .send({});
      assert.equal(priyaCancel.status, 403);

      // Non-existent session
      const missingRes = await request(app)
        .post("/api/identity-verification/99999999-9999-4999-8999-999999999999/complete")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});
      assert.equal(missingRes.status, 404);

      // Admin can cancel Rahul's pending session
      const adminCancel = await request(app)
        .post(`/api/identity-verification/${sessionId}/cancel`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ reason: "Admin reset test" });
      assert.equal(adminCancel.status, 200);
      assert.equal(adminCancel.body.data.status, "CANCELLED");
    });

    it("blocks post-verification change requests and stale request approvals in PostgreSQL", async () => {
      // 1. Submit a DOB change request BEFORE verification
      const reqBefore = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({
          fieldName: "DATE_OF_BIRTH",
          requestedValue: "2004-05-14",
          reason: "Pre-verification correction"
        });
      assert.equal(reqBefore.status, 201);
      const olderRequestId = reqBefore.body.data.id;

      // 2. Complete mock identity verification
      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      await request(app)
        .post(`/api/identity-verification/${startRes.body.data.session.id}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});

      // 3. Student cannot submit new change requests for locked identity fields
      const blockedReq = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({
          fieldName: "GENDER",
          requestedValue: "OTHER",
          reason: "Post-verification change attempt"
        });
      assert.equal(blockedReq.status, 403);
      assert.equal(blockedReq.body.error.code, "IDENTITY_LOCKED_BY_VERIFICATION");

      // 4. Approving the pre-verification pending request is blocked because field is locked
      const approveLocked = await request(app)
        .patch(`/api/profile-requests/${olderRequestId}/review`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ status: "APPROVED", reviewRemarks: "Late approval" });
      assert.equal(approveLocked.status, 409);
      assert.equal(approveLocked.body.error.code, "FIELD_LOCKED_CONFLICT");

      // 5. Also test stale value protection on an unlocked field (Priya)
      const priyaReq = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${priyaToken}`)
        .send({
          fieldName: "DATE_OF_BIRTH",
          requestedValue: "2004-09-25",
          reason: "DOB correction"
        });
      assert.equal(priyaReq.status, 201);

      // FPC updates Priya's DOB directly via restricted edit first
      const fpcEdit = await request(app)
        .patch(`/api/students/${priyaStudent.id}/restricted`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({
          dateOfBirth: "2004-09-21",
          reason: "Updated from registrar office"
        });
      assert.equal(fpcEdit.status, 200);

      // Now approving Priya's older request must NOT overwrite 2004-09-21!
      const staleApprove = await request(app)
        .patch(`/api/profile-requests/${priyaReq.body.data.id}/review`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ status: "APPROVED", reviewRemarks: "Stale approval test" });
      assert.equal(staleApprove.status, 409);
      assert.equal(staleApprove.body.error.code, "STALE_CHANGE_REQUEST");

      const priyaAfter = await prisma.student.findUnique({ where: { id: priyaStudent.id } });
      assert.equal(priyaAfter.dateOfBirth.toISOString().slice(0, 10), "2004-09-21");
    });

    it("preserves phone verification, personal email login rules, and FPC college isolation", async () => {
      // Identity verification must NOT mark unverified phone/personal email as verified
      await prisma.profileFieldStatus.update({
        where: { studentId_fieldName: { studentId: rahulStudent.id, fieldName: "PHONE_NUMBER" } },
        data: { isVerified: false, verificationSource: "NONE" }
      });

      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      await request(app)
        .post(`/api/identity-verification/${startRes.body.data.session.id}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});

      const phoneStatusAfterIdentity = await prisma.profileFieldStatus.findUnique({
        where: { studentId_fieldName: { studentId: rahulStudent.id, fieldName: "PHONE_NUMBER" } }
      });
      assert.equal(phoneStatusAfterIdentity.isVerified, false);

      // Edit personalEmail -> resets verification and blocks personal email login until re-verified
      const editContact = await request(app)
        .patch("/api/students/me/profile")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ personalEmail: "rahul.new@gmail.com", phoneNumber: "+919876500000" });
      assert.equal(editContact.status, 200);
      assert.equal(editContact.body.data.fields.PERSONAL_EMAIL.isVerified, false);

      const blockedLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: "rahul.new@gmail.com", password: "demo_password_1" });
      assert.equal(blockedLogin.status, 403);
      assert.equal(blockedLogin.body.error.code, "PERSONAL_EMAIL_UNVERIFIED");

      // Re-verify personal email via OTP and confirm login works again
      const otpReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PERSONAL_EMAIL" });
      assert.equal(otpReq.status, 200);
      assert.equal(otpReq.body.data.devOtp, undefined);
      assert.equal(otpReq.body.data.otp, undefined);

      const emailOutbox = getLastDeliveredEmailOtpForTest("rahul.new@gmail.com");
      assert.ok(emailOutbox);

      const otpConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PERSONAL_EMAIL", otp: emailOutbox.otp });
      assert.equal(otpConfirm.status, 200);
      assert.equal(otpConfirm.body.data.fields.PERSONAL_EMAIL.isVerified, true);
      assert.equal(otpConfirm.body.data.fields.PERSONAL_EMAIL.isLocked, false);

      const allowedLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: "rahul.new@gmail.com", password: "demo_password_1" });
      assert.equal(allowedLogin.status, 200);

      // FPC cross-college isolation still blocks access to Other College Student
      const crossCollegeGet = await request(app)
        .get(`/api/students/${otherCollegeStudent.id}`)
        .set("Authorization", `Bearer ${fpcToken}`);
      assert.equal(crossCollegeGet.status, 403);
      assert.equal(crossCollegeGet.body.error.code, "CROSS_COLLEGE_ACCESS_DENIED");
    });

    it("rolls back session, field statuses, and student update atomically if DB fails mid-transaction", async () => {
      const startRes = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(startRes.status, 201);
      const sessionId = startRes.body.data.session.id;

      // Wrap real prisma.$transaction so auditLog.create throws after session + field writes execute in Postgres
      const prismaWithMidTxFailure = new Proxy(prisma, {
        get(target, prop) {
          if (prop === "$transaction") {
            return (callback) =>
              target.$transaction(async (tx) => {
                const failingTx = new Proxy(tx, {
                  get(txTarget, txProp) {
                    if (txProp === "auditLog") {
                      return {
                        create: async () => {
                          throw new Error("Simulated mid-transaction DB failure");
                        }
                      };
                    }
                    return txTarget[txProp];
                  }
                });
                return callback(failingTx);
              });
          }
          return target[prop];
        }
      });

      const failingService = createIdentityVerificationService({
        prisma: prismaWithMidTxFailure,
        provider: new MockIdentityVerificationProvider(),
        isProduction: false
      });

      await assert.rejects(
        () =>
          failingService.completeVerification(
            {
              id: rahulUser.id,
              role: "STUDENT",
              collegeId: cmritCollege.id,
              studentId: rahulStudent.id
            },
            sessionId
          ),
        /Simulated mid-transaction DB failure/
      );

      // Verify PostgreSQL rolled back EVERYTHING (no partial field locks or VERIFIED session!)
      const sessionAfter = await prisma.identityVerificationSession.findUnique({
        where: { id: sessionId }
      });
      assert.equal(sessionAfter.status, "PENDING");
      assert.equal(sessionAfter.completedAt, null);

      const studentAfter = await prisma.student.findUnique({
        where: { id: rahulStudent.id },
        include: { fieldStatuses: true }
      });
      assert.equal(studentAfter.identityVerified, false);
      for (const fieldName of ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"]) {
        const fs = studentAfter.fieldStatuses.find((entry) => entry.fieldName === fieldName);
        assert.equal(fs.isVerified, false);
        assert.equal(fs.isLocked, false);
        assert.equal(fs.verificationSource, "NONE");
      }
    });

    it("atomically applies trusted non-mock provider identity values to Student in PostgreSQL and rolls back on audit failure", async () => {
      class TrustedExternalProvider extends IdentityVerificationProvider {
        getProviderName() {
          return "EXTERNAL_SYNC";
        }
        isMock() {
          return false;
        }
        async createVerificationSession({ sessionId }) {
          return {
            provider: "EXTERNAL_SYNC",
            providerTransactionId: `ext_txn_${sessionId}`,
            expiresAt: new Date(Date.now() + 60000),
            safeMetadata: { rawGatewayTrace: "must-stay-server-side" }
          };
        }
        async getVerificationResult({ session, student }) {
          return {
            provider: "EXTERNAL_SYNC",
            sessionId: session.id,
            studentId: student.id,
            providerTransactionId: session.providerTransactionId,
            fullName: "  Rahul   Verma  ",
            dateOfBirth: "2004-05-14",
            gender: "other"
          };
        }
        verifyProviderResponse({ providerResponse }) {
          return {
            verified: true,
            provider: providerResponse.provider,
            sessionId: providerResponse.sessionId,
            studentId: providerResponse.studentId,
            providerTransactionId: providerResponse.providerTransactionId,
            verifiedFields: {
              FULL_NAME: providerResponse.fullName,
              DATE_OF_BIRTH: providerResponse.dateOfBirth,
              GENDER: providerResponse.gender
            },
            safeMetadata: { gatewaySecretTrace: "hidden" }
          };
        }
      }

      const externalApp = buildTestAppWithProvider(new TrustedExternalProvider());

      const startRes = await request(externalApp)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(startRes.status, 201);
      const sessionId = startRes.body.data.session.id;

      // 1. Verify mid-transaction audit failure rolls back Student.name/dateOfBirth/gender too!
      const prismaWithAuditFailure = new Proxy(prisma, {
        get(target, prop) {
          if (prop === "$transaction") {
            return (callback) =>
              target.$transaction(async (tx) => {
                const failingTx = new Proxy(tx, {
                  get(txTarget, txProp) {
                    if (txProp === "auditLog") {
                      return {
                        create: async () => {
                          throw new Error("Simulated external audit failure");
                        }
                      };
                    }
                    return txTarget[txProp];
                  }
                });
                return callback(failingTx);
              });
          }
          return target[prop];
        }
      });

      const rollbackExternalService = createIdentityVerificationService({
        prisma: prismaWithAuditFailure,
        provider: new TrustedExternalProvider(),
        nodeEnv: "test"
      });

      await assert.rejects(
        () =>
          rollbackExternalService.completeVerification(
            {
              id: rahulUser.id,
              role: "STUDENT",
              collegeId: cmritCollege.id,
              studentId: rahulStudent.id
            },
            sessionId
          ),
        /Simulated external audit failure/
      );

      const rolledBackStudent = await prisma.student.findUnique({ where: { id: rahulStudent.id } });
      assert.equal(rolledBackStudent.name, "Rahul Sharma");
      assert.equal(rolledBackStudent.dateOfBirth.toISOString().slice(0, 10), "2004-05-12");
      assert.equal(rolledBackStudent.gender, "MALE");
      assert.equal(rolledBackStudent.identityVerified, false);

      // 2. Now complete normally through HTTP and verify Student fields + statuses updated atomically
      const completeRes = await request(externalApp)
        .post(`/api/identity-verification/${sessionId}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});
      assert.equal(completeRes.status, 200);
      assert.equal(completeRes.body.data.isMock, false);
      assert.equal(completeRes.body.data.verificationSource, "EXTERNAL_SYNC");
      assert.equal(completeRes.body.data.session.metadata, undefined);
      assert.equal(completeRes.body.data.session.providerTransactionId, undefined);
      assert.equal(completeRes.body.data.profile.name, "Rahul Verma");
      assert.equal(completeRes.body.data.profile.dateOfBirth, "2004-05-14");
      assert.equal(completeRes.body.data.profile.gender, "OTHER");

      const updatedStudent = await prisma.student.findUnique({
        where: { id: rahulStudent.id },
        include: { fieldStatuses: true }
      });
      assert.equal(updatedStudent.name, "Rahul Verma");
      assert.equal(updatedStudent.dateOfBirth.toISOString().slice(0, 10), "2004-05-14");
      assert.equal(updatedStudent.gender, "OTHER");
      assert.equal(updatedStudent.identityVerified, true);
      for (const fieldName of ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"]) {
        const fs = updatedStudent.fieldStatuses.find((entry) => entry.fieldName === fieldName);
        assert.equal(fs.verificationSource, "EXTERNAL_SYNC");
        assert.equal(fs.isLocked, true);
      }
    });

    it("compensates provider session on PostgreSQL pending conflict and rejects PRIMARY_EMAIL change requests", async () => {
      // First create an active pending session
      const firstStart = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(firstStart.status, 201);

      // Second concurrent/duplicate start fails inside PostgreSQL tx -> provider cleanup runs cleanly
      const cleanedSessions = [];
      const trackingProvider = new MockIdentityVerificationProvider({ nodeEnv: "test" });
      trackingProvider.cancelVerificationSession = async (args) => {
        cleanedSessions.push(args);
        return { cancelled: true };
      };
      const trackingApp = buildTestAppWithProvider(trackingProvider);

      const secondStart = await request(trackingApp)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(secondStart.status, 409);
      assert.equal(secondStart.body.error.code, "PENDING_VERIFICATION_SESSION_EXISTS");
      assert.equal(cleanedSessions.length, 1);

      // Verify POST /api/profile-requests rejects PRIMARY_EMAIL
      const invalidReqRes = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({
          fieldName: "PRIMARY_EMAIL",
          requestedValue: "other@cmrit.ac.in",
          reason: "Attempting disallowed primary email request"
        });
      assert.equal(invalidReqRes.status, 400);
      assert.equal(invalidReqRes.body.error.code, "VALIDATION_ERROR");
    });
  }
);
