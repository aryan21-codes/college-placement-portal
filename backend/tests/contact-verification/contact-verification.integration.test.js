process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "MOCK_EMAIL_PROVIDER";
process.env.SMS_PROVIDER = "MOCK_SMS_PROVIDER";

const crypto = require("crypto");
const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const RUN_DB_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === "1";

if (RUN_DB_TESTS && process.env.DATABASE_URL?.includes("neon.tech")) {
  throw new Error(
    "SAFETY_ERROR: Refusing to run destructive integration tests against a shared Neon database."
  );
}

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const env = require("../../src/config/env");
const { signAccessToken } = require("../../src/utils/jwt");
const {
  HttpEmailDeliveryProvider,
  MockEmailDeliveryProvider,
  createConfiguredEmailDeliveryProvider,
  getLastDeliveredEmailOtpForTest,
  clearDeliveredEmailOtpsForTest
} = require("../../src/providers/notifications/email-delivery.provider");
const {
  HttpSmsDeliveryProvider,
  MockSmsDeliveryProvider,
  createConfiguredSmsDeliveryProvider,
  getLastDeliveredSmsOtpForTest,
  clearDeliveredSmsOtpsForTest
} = require("../../src/providers/notifications/sms-delivery.provider");
const {
  createContactVerificationService
} = require("../../src/modules/contact-verification/contact-verification.service");

describe(
  "Phase 2: Contact OTP & Persistent Verification PostgreSQL Integration Tests",
  { skip: !RUN_DB_TESTS ? "Set RUN_DB_INTEGRATION_TESTS=1 against disposable PostgreSQL" : false },
  () => {
    let cmritCollege;
    let rahulUser;
    let rahulStudent;
    let priyaUser;
    let priyaStudent;
    let rahulToken;
    let priyaToken;

    before(async () => {
      cmritCollege = await prisma.college.findUnique({ where: { code: "CMRIT" } });
      rahulUser = await prisma.user.findUnique({
        where: { email: "rahul@example.com" },
        include: { student: true }
      });
      priyaUser = await prisma.user.findUnique({
        where: { email: "priya@example.com" },
        include: { student: true }
      });
      assert.ok(cmritCollege && rahulUser?.student && priyaUser?.student);

      rahulStudent = rahulUser.student;
      priyaStudent = priyaUser.student;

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
    });

    beforeEach(async () => {
      clearDeliveredEmailOtpsForTest();
      clearDeliveredSmsOtpsForTest();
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
            phoneNumber: s.id === rahulStudent.id ? "+919876543210" : "+919876543211"
          }
        });

        for (const fieldName of ["PHONE_NUMBER"]) {
          await prisma.profileFieldStatus.upsert({
            where: { studentId_fieldName: { studentId: s.id, fieldName } },
            update: {
              isVerified: false,
              isLocked: false,
              verificationSource: "NONE",
              allowChangeRequest: false,
              verifiedAt: null,
              verifiedById: null
            },
            create: {
              studentId: s.id,
              fieldName,
              isVerified: false,
              isLocked: false,
              verificationSource: "NONE",
              allowChangeRequest: false
            }
          });
        }

        for (const idField of ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"]) {
          await prisma.profileFieldStatus.upsert({
            where: { studentId_fieldName: { studentId: s.id, fieldName: idField } },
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
              fieldName: idField,
              isVerified: false,
              isLocked: false,
              verificationSource: "NONE",
              allowChangeRequest: true
            }
          });
        }
      }
    });

    after(async () => {
      await prisma.$disconnect();
    });

    it("1 & 2. verifies phone number and personal email via PostgreSQL challenges without exposing OTPs", async () => {
      // 1. Phone verification
      const phoneReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });

      assert.equal(phoneReq.status, 200);
      assert.equal(phoneReq.body.data.devOtp, undefined);
      assert.equal(phoneReq.body.data.otp, undefined);
      assert.equal(phoneReq.body.data.maskedTarget, "*********3210");

      const statusDuring = await request(app)
        .get("/api/students/me/verification/status?fieldName=PHONE_NUMBER")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(statusDuring.status, 200);
      assert.equal(statusDuring.body.data.activeChallenge.status, "PENDING");
      assert.equal(statusDuring.body.data.activeChallenge.otpHash, undefined);

      const dbPhoneChallenge = await prisma.contactVerificationChallenge.findUnique({
        where: { id: phoneReq.body.data.challengeId }
      });
      const smsMsg = getLastDeliveredSmsOtpForTest("+919876543210");
      assert.ok(smsMsg);
      assert.notEqual(dbPhoneChallenge.otpHash, smsMsg.otp);

      const phoneConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: smsMsg.otp });

      assert.equal(phoneConfirm.status, 200);
      assert.equal(phoneConfirm.body.data.fields.PHONE_NUMBER.isVerified, true);
      assert.equal(phoneConfirm.body.data.fields.PHONE_NUMBER.isLocked, false);
      assert.equal(phoneConfirm.body.data.fields.PHONE_NUMBER.verificationSource, "PHONE_OTP");

      // 2. Reject obsolete PERSONAL_EMAIL verification request
      const emailReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PERSONAL_EMAIL" });

      assert.equal(emailReq.status, 400);
      assert.equal(emailReq.body.error.code, "VALIDATION_ERROR");
    });

    it("3, 4 & 5. tracks incorrect OTPs, rejects expired OTPs, and enforces max attempts in PostgreSQL", async () => {
      const reqRes = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      const challengeId = reqRes.body.data.challengeId;
      const validOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;
      const badOtp = validOtp === "000001" ? "000002" : "000001";

      // 3 & 5: 4 bad attempts leave 1 remaining, 5th hits MAX_ATTEMPTS_EXCEEDED
      for (let i = 1; i <= 4; i++) {
        const wrongRes = await request(app)
          .post("/api/students/me/verification/confirm")
          .set("Authorization", `Bearer ${rahulToken}`)
          .send({ fieldName: "PHONE_NUMBER", otp: badOtp });
        assert.equal(wrongRes.status, 400);
        assert.equal(wrongRes.body.error.code, "INVALID_OTP");
        assert.equal(wrongRes.body.error.details.remainingAttempts, 5 - i);
      }

      const fifthRes = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: badOtp });
      assert.equal(fifthRes.status, 429);
      assert.equal(fifthRes.body.error.code, "OTP_MAX_ATTEMPTS_EXCEEDED");

      // Even the valid OTP is now rejected because attempt limit was reached
      const validAfterLock = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: validOtp });
      assert.equal(validAfterLock.status, 429);
      assert.equal(validAfterLock.body.error.code, "OTP_MAX_ATTEMPTS_EXCEEDED");

      // 4: Expired OTP test on Priya's PHONE_NUMBER
      const priyaReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${priyaToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      const priyaChalId = priyaReq.body.data.challengeId;
      const validPriyaOtp = getLastDeliveredSmsOtpForTest("+919876543211").otp;

      await prisma.contactVerificationChallenge.update({
        where: { id: priyaChalId },
        data: { expiresAt: new Date(Date.now() - 5000) }
      });

      const expiredConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${priyaToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: validPriyaOtp });
      assert.equal(expiredConfirm.status, 400);
      assert.equal(expiredConfirm.body.error.code, "OTP_EXPIRED");

      const dbExpired = await prisma.contactVerificationChallenge.findUnique({
        where: { id: priyaChalId }
      });
      assert.equal(dbExpired.status, "EXPIRED");
      const dbMaxed = await prisma.contactVerificationChallenge.findUnique({
        where: { id: challengeId }
      });
      assert.equal(dbMaxed.status, "MAX_ATTEMPTS_EXCEEDED");
      assert.equal(dbMaxed.attempts, 5);
    });

    it("6, 7 & 8. enforces resend cooldown, multi-instance hourly resend limit, and supersedes old OTPs", async () => {
      const actor = { id: rahulUser.id, role: "STUDENT", studentId: rahulStudent.id };
      // Simulate two independent backend instances sharing the same PostgreSQL DB
      const instanceA = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test",
        otpMaxResends: 3,
        otpResendCooldownSeconds: 60
      });
      const instanceB = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test",
        otpMaxResends: 3,
        otpResendCooldownSeconds: 60
      });

      const first = await instanceA.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.1.0.1" });
      const firstOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;

      // 6. Cooldown enforced across instance B immediately
      await assert.rejects(
        () => instanceB.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.1.0.1" }),
        (err) => err.statusCode === 429 && err.code === "OTP_RESEND_COOLDOWN"
      );

      // Simulate 65s elapsing and resend on instance B
      await prisma.contactVerificationChallenge.update({
        where: { id: first.challengeId },
        data: { lastSentAt: new Date(Date.now() - 65000) }
      });

      const second = await instanceB.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.1.0.1" });
      const secondOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;

      const dbFirst = await prisma.contactVerificationChallenge.findUnique({
        where: { id: first.challengeId }
      });
      assert.equal(dbFirst.status, "SUPERSEDED");

      // 8. Previous OTP cannot verify if it differs from newly issued OTP
      if (firstOtp !== secondOtp) {
        await assert.rejects(
          () => instanceA.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: firstOtp }),
          (err) => err.statusCode === 400 && err.code === "INVALID_OTP"
        );
      }

      // Send #3 allowed after cooldown; send #4 blocked by distributed hourly cap (otpMaxResends=3)
      await prisma.contactVerificationChallenge.update({
        where: { id: second.challengeId },
        data: { lastSentAt: new Date(Date.now() - 65000) }
      });
      const third = await instanceA.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.1.0.1" });

      await prisma.contactVerificationChallenge.update({
        where: { id: third.challengeId },
        data: { lastSentAt: new Date(Date.now() - 65000) }
      });
      await assert.rejects(
        () => instanceB.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.1.0.1" }),
        (err) => err.statusCode === 429 && err.code === "OTP_RESEND_LIMIT_EXCEEDED"
      );
    });

    it("9, 10, 11 & 12. blocks replay attacks and enforces atomic concurrency on verification, bad attempts, and issuance", async () => {
      // 9 & 10: Concurrent correct OTP verification + replay rejection
      const req1 = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(req1.status, 200);
      const validOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;

      const concurrentValid = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app)
            .post("/api/students/me/verification/confirm")
            .set("Authorization", `Bearer ${rahulToken}`)
            .send({ fieldName: "PHONE_NUMBER", otp: validOtp })
        )
      );
      const validStatuses = concurrentValid.map((r) => r.status).sort();
      assert.deepEqual(validStatuses, [200, 409, 409, 409, 409]);

      // Replay after completion
      const replayRes = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: validOtp });
      assert.equal(replayRes.status, 409);
      assert.equal(replayRes.body.error.code, "OTP_ALREADY_USED");

      const consumedAudits = await prisma.auditLog.count({
        where: { targetStudentId: rahulStudent.id, action: "CONTACT_VERIFIED" }
      });
      assert.equal(consumedAudits, 1);

      // 11: Concurrent incorrect attempts never bypass maxAttempts=5 in PostgreSQL
      await prisma.contactVerificationChallenge.updateMany({
        where: { userId: rahulUser.id },
        data: { lastSentAt: new Date(Date.now() - 65000), status: "MAX_ATTEMPTS_EXCEEDED" }
      });
      const phoneReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(phoneReq.status, 200);
      const validPhoneOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;
      const wrongPhoneOtp = validPhoneOtp === "000001" ? "000002" : "000001";

      const concurrentWrong = await Promise.all(
        Array.from({ length: 8 }, () =>
          request(app)
            .post("/api/students/me/verification/confirm")
            .set("Authorization", `Bearer ${rahulToken}`)
            .send({ fieldName: "PHONE_NUMBER", otp: wrongPhoneOtp })
        )
      );
      assert.ok(concurrentWrong.every((r) => r.status === 400 || r.status === 429));

      const dbPhoneChallenge = await prisma.contactVerificationChallenge.findUnique({
        where: { id: phoneReq.body.data.challengeId }
      });
      assert.equal(dbPhoneChallenge.attempts, 5);
      assert.equal(dbPhoneChallenge.status, "MAX_ATTEMPTS_EXCEEDED");

      // 12: Concurrent OTP issuance leaves strictly 1 PENDING challenge for Priya
      const concurrentIssue = await Promise.all(
        Array.from({ length: 4 }, () =>
          request(app)
            .post("/api/students/me/verification/request")
            .set("Authorization", `Bearer ${priyaToken}`)
            .send({ fieldName: "PHONE_NUMBER" })
        )
      );
      const issueStatuses = concurrentIssue.map((r) => r.status).sort();
      assert.deepEqual(issueStatuses, [200, 429, 429, 429]);

      const priyaPendingCount = await prisma.contactVerificationChallenge.count({
        where: { userId: priyaUser.id, purpose: "PHONE_VERIFICATION", status: "PENDING" }
      });
      assert.equal(priyaPendingCount, 1);
    });

    it("13, 14 & 15. enforces cross-user isolation, target mismatch rejection, and invalidation on contact change", async () => {
      // Request OTP for Rahul's phone
      const reqRes = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(reqRes.status, 200);
      const rahulOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;

      // 13. Priya cannot verify Rahul's OTP or impersonate Rahul's studentId
      const priyaService = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test"
      });
      await assert.rejects(
        () =>
          priyaService.confirmContactOtp(
            { id: priyaUser.id, role: "STUDENT", studentId: rahulStudent.id },
            { fieldName: "PHONE_NUMBER", otp: rahulOtp }
          ),
        (err) => err.statusCode === 403 && err.code === "CONTACT_OWNERSHIP_VIOLATION"
      );

      // Priya calling HTTP with Rahul's OTP fails against Priya's own scope
      const priyaHttpConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${priyaToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: rahulOtp });
      assert.equal(priyaHttpConfirm.status, 400);
      assert.equal(priyaHttpConfirm.body.error.code, "OTP_NOT_FOUND");

      // 14. Direct contact mismatch in DB rejects old OTP
      await prisma.student.update({
        where: { id: rahulStudent.id },
        data: { phoneNumber: "+919111111111" }
      });
      const mismatchRes = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: rahulOtp });
      assert.equal(mismatchRes.status, 400);
      assert.equal(mismatchRes.body.error.code, "OTP_VALUE_MISMATCH");

      // 15. Verify phone number, issue new OTP, change phoneNumber via profile API -> resets verification & revokes pending OTP
      await prisma.profileFieldStatus.update({
        where: { studentId_fieldName: { studentId: rahulStudent.id, fieldName: "PHONE_NUMBER" } },
        data: { isVerified: true, verificationSource: "PHONE_OTP" }
      });

      await prisma.contactVerificationChallenge.updateMany({
        where: { userId: rahulUser.id },
        data: { lastSentAt: new Date(Date.now() - 65000) }
      });

      const phoneReqBeforeEdit = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(phoneReqBeforeEdit.status, 200);
      const oldPhoneOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;

      const patchProfile = await request(app)
        .patch("/api/students/me/profile")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ phoneNumber: "+919876500000" });
      assert.equal(patchProfile.status, 200);
      assert.equal(patchProfile.body.data.fields.PHONE_NUMBER.isVerified, false);
      assert.equal(patchProfile.body.data.fields.PHONE_NUMBER.verificationSource, "NONE");

      const revokedChallenge = await prisma.contactVerificationChallenge.findUnique({
        where: { id: phoneReqBeforeEdit.body.data.challengeId }
      });
      assert.equal(revokedChallenge.status, "REVOKED");

      // Old OTP cannot verify the newly updated phone number
      const oldOtpOnNewPhone = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: oldPhoneOtp });
      assert.equal(oldOtpOnNewPhone.status, 400);
      assert.equal(oldOtpOnNewPhone.body.error.code, "OTP_VALUE_MISMATCH");

      // New OTP verifies the changed phone number immediately (different target is not blocked by old target cooldown)
      const newPhoneReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(newPhoneReq.status, 200);
      const newPhoneOtp = getLastDeliveredSmsOtpForTest("+919876500000").otp;

      const confirmNew = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: newPhoneOtp });
      assert.equal(confirmNew.status, 200);
      assert.equal(confirmNew.body.data.fields.PHONE_NUMBER.isVerified, true);
    });

    it("16, 17, 18 & 19. handles delivery failure, mid-tx rollback, clean audit logs without secrets, and production mock guards", async () => {
      const actor = { id: rahulUser.id, role: "STUDENT", studentId: rahulStudent.id };

      // 16. Provider delivery failure marks challenge DELIVERY_FAILED in PostgreSQL
      const failingDeliveryService = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test", shouldFail: true }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test", shouldFail: true }),
        nodeEnv: "test",
        logger: { error: () => { } }
      });
      await assert.rejects(
        () => failingDeliveryService.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.2.0.1" }),
        (err) => err.statusCode === 503 && err.code === "SMS_DELIVERY_FAILED"
      );

      const failedDbChallenge = await prisma.contactVerificationChallenge.findFirst({
        where: { userId: rahulUser.id, purpose: "PHONE_VERIFICATION" },
        orderBy: { createdAt: "desc" }
      });
      assert.equal(failedDbChallenge.status, "DELIVERY_FAILED");
      assert.equal(failedDbChallenge.providerAcceptedAt, null);
      assert.equal(failedDbChallenge.deliveredAt, null);

      // 17. Issue valid challenge, then fail auditLog.create mid-confirm -> full rollback in PostgreSQL
      const okReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(okReq.status, 200);
      const deliveredOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;

      const prismaAuditFail = new Proxy(prisma, {
        get(target, prop) {
          if (prop === "$transaction") {
            return (cb) =>
              target.$transaction(async (tx) =>
                cb(
                  new Proxy(tx, {
                    get(txTarget, txProp) {
                      if (txProp === "auditLog") {
                        return {
                          create: async () => {
                            throw new Error("Simulated confirm audit log failure");
                          }
                        };
                      }
                      return txTarget[txProp];
                    }
                  })
                )
              );
          }
          return target[prop];
        }
      });

      const rollbackService = createContactVerificationService({
        prisma: prismaAuditFail,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test"
      });

      await assert.rejects(
        () => rollbackService.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: deliveredOtp }),
        /Simulated confirm audit log failure/
      );

      // Confirm DB rolled back both challenge consumption and ProfileFieldStatus verification!
      const challengeAfterRollback = await prisma.contactVerificationChallenge.findUnique({
        where: { id: okReq.body.data.challengeId }
      });
      assert.equal(challengeAfterRollback.status, "PENDING");
      assert.equal(challengeAfterRollback.consumedAt, null);

      const phoneStatusAfterRollback = await prisma.profileFieldStatus.findUnique({
        where: { studentId_fieldName: { studentId: rahulStudent.id, fieldName: "PHONE_NUMBER" } }
      });
      assert.equal(phoneStatusAfterRollback.isVerified, false);

      // Complete normally afterwards to record CONTACT_VERIFIED
      const okConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: deliveredOtp });
      assert.equal(okConfirm.status, 200);

      // 18. Verify all AuditLog entries contain zero plaintext OTPs, hashes, or secrets
      const audits = await prisma.auditLog.findMany({ where: { targetStudentId: rahulStudent.id } });
      assert.ok(audits.some((a) => a.action === "OTP_REQUESTED"));
      assert.ok(audits.some((a) => a.action === "OTP_PROVIDER_ACCEPTED"));
      assert.ok(!audits.some((a) => a.action === "OTP_DELIVERY_SUCCEEDED"));
      assert.ok(audits.some((a) => a.action === "OTP_DELIVERY_FAILED"));
      assert.ok(audits.some((a) => a.action === "CONTACT_VERIFIED"));

      const serializedAudits = JSON.stringify(audits);
      assert.ok(!serializedAudits.includes(deliveredOtp));
      assert.ok(!serializedAudits.includes(challengeAfterRollback.otpHash));
      assert.ok(!serializedAudits.includes(env.otpHashSecret));

      // 19. Mock delivery providers strictly reject production/staging/unset environments
      assert.throws(
        () => createConfiguredEmailDeliveryProvider({ providerName: "MOCK_EMAIL_PROVIDER", nodeEnv: "production" }),
        /SECURITY_ERROR/
      );
      assert.throws(
        () => createConfiguredSmsDeliveryProvider({ providerName: "MOCK_SMS_PROVIDER", nodeEnv: "staging" }),
        /SECURITY_ERROR/
      );
    });

    it("20. preserves Phase 1 identity verification, locked field protection, and change-request restrictions", async () => {
      // Complete Phase 1 identity verification
      const idStart = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${rahulToken}`);
      assert.equal(idStart.status, 201);

      const idComplete = await request(app)
        .post(`/api/identity-verification/${idStart.body.data.session.id}/complete`)
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({});
      assert.equal(idComplete.status, 200);
      assert.equal(idComplete.body.data.profile.identityVerification.isVerified, true);

      // Locked identity change request still blocked
      const blockedChangeReq = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({
          fieldName: "DATE_OF_BIRTH",
          requestedValue: "2004-05-15",
          reason: "Should be blocked after identity verification"
        });
      assert.equal(blockedChangeReq.status, 403);
      assert.equal(blockedChangeReq.body.error.code, "IDENTITY_LOCKED_BY_VERIFICATION");

      // Contact verification still verifies PHONE_NUMBER without locking it or unlocking identity fields
      const phoneReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(phoneReq.status, 200);

      const phoneOtp = getLastDeliveredSmsOtpForTest("+919876543210").otp;
      const phoneConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: phoneOtp });
      assert.equal(phoneConfirm.status, 200);
      assert.equal(phoneConfirm.body.data.fields.PHONE_NUMBER.isVerified, true);
      assert.equal(phoneConfirm.body.data.fields.PHONE_NUMBER.isLocked, false);
      assert.equal(phoneConfirm.body.data.fields.FULL_NAME.isLocked, true);
    });

    it("21. preserves leading-zero 6-digit OTPs in PostgreSQL and rejects mismatched OTP lengths before consuming attempts", async () => {
      const originalRandomInt = crypto.randomInt;
      crypto.randomInt = () => 42;
      let issuedChallengeId;
      try {
        const reqRes = await request(app)
          .post("/api/students/me/verification/request")
          .set("Authorization", `Bearer ${rahulToken}`)
          .send({ fieldName: "PHONE_NUMBER" });
        assert.equal(reqRes.status, 200);
        issuedChallengeId = reqRes.body.data.challengeId;
      } finally {
        crypto.randomInt = originalRandomInt;
      }

      const smsMsg = getLastDeliveredSmsOtpForTest("+919876543210");
      assert.equal(smsMsg.otp, "000042");

      // Invalid lengths (5-digit, 7-digit, non-numeric, unpadded number) fail validation without incrementing attempts
      for (const badOtp of ["00042", "0000042", "42", 42, "00004a"]) {
        const badRes = await request(app)
          .post("/api/students/me/verification/confirm")
          .set("Authorization", `Bearer ${rahulToken}`)
          .send({ fieldName: "PHONE_NUMBER", otp: badOtp });
        assert.equal(badRes.status, 400);
        assert.equal(badRes.body.error.code, "VALIDATION_ERROR");
      }

      const dbBeforeConfirm = await prisma.contactVerificationChallenge.findUnique({
        where: { id: issuedChallengeId }
      });
      assert.equal(dbBeforeConfirm.attempts, 0);

      // Valid leading-zero 6-digit OTP verifies cleanly in PostgreSQL
      const okConfirm = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: "000042" });
      assert.equal(okConfirm.status, 200);
      assert.equal(okConfirm.body.data.fields.PHONE_NUMBER.isVerified, true);
    });

    it("22. enforces PostgreSQL target/IP rate limits, expired bucket reset, Retry-After headers, and proxy spoofing resistance", async () => {
      const rahulActor = { id: rahulUser.id, role: "STUDENT", studentId: rahulStudent.id };
      const priyaActor = { id: priyaUser.id, role: "STUDENT", studentId: priyaStudent.id };

      // Point Priya to the same phone target to verify cross-user TARGET-level OTP throttling
      await prisma.student.update({
        where: { id: priyaStudent.id },
        data: { phoneNumber: "+919876543210" }
      });

      const rateService = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test",
        otpMaxResends: 2,
        otpResendCooldownSeconds: 1,
        otpIpRateLimitMax: 4,
        otpIpRateLimitWindowSeconds: 600
      });

      // Target-level cap (otpMaxResends=2): Rahul uses 2 sends -> Priya hits target-level 429 on 3rd send
      const c1 = await rateService.issueContactOtp(rahulActor, "PHONE_NUMBER", { ipAddress: "10.2.0.1" });
      await prisma.contactVerificationChallenge.update({
        where: { id: c1.challengeId },
        data: { lastSentAt: new Date(Date.now() - 5000) }
      });
      await rateService.issueContactOtp(rahulActor, "PHONE_NUMBER", { ipAddress: "10.2.0.2" });

      await assert.rejects(
        () => rateService.issueContactOtp(priyaActor, "PHONE_NUMBER", { ipAddress: "10.2.0.3" }),
        (err) =>
          err.statusCode === 429 &&
          err.code === "OTP_RESEND_LIMIT_EXCEEDED" &&
          Number.isInteger(err.details?.retryAfterSeconds) &&
          err.details.retryAfterSeconds >= 1
      );

      // IP-level send throttling under concurrency (otpIpRateLimitMax=4 from IP 10.9.9.9)
      const concurrentSendFromIp = await Promise.all(
        Array.from({ length: 6 }, () =>
          rateService
            .issueContactOtp(priyaActor, "PHONE_NUMBER", { ipAddress: "::ffff:10.9.9.9" })
            .then(
              () => 200,
              (err) => err.statusCode
            )
        )
      );
      assert.ok(concurrentSendFromIp.includes(429));

      // IP-level confirm throttling (otp_confirm_ip): first 4 succeed/invalid, 5th hits 429
      await prisma.otpRateLimitBucket.deleteMany({
        where: { key: { startsWith: "otp_send" } }
      });
      await prisma.student.update({
        where: { id: priyaStudent.id },
        data: { phoneNumber: "+919876543211" }
      });
      await rateService.issueContactOtp(priyaActor, "PHONE_NUMBER", { ipAddress: "10.2.0.4" });
      const otpSms = getLastDeliveredSmsOtpForTest("+919876543211")?.otp;
      const badConfirmOtp = otpSms === "111111" ? "222222" : "111111";
      for (let i = 0; i < 4; i++) {
        await assert.rejects(
          () =>
            rateService.confirmContactOtp(
              priyaActor,
              { fieldName: "PHONE_NUMBER", otp: badConfirmOtp },
              { ipAddress: "10.8.8.8" }
            ),
          (err) => err.statusCode === 400 && err.code === "INVALID_OTP"
        );
      }
      await assert.rejects(
        () =>
          rateService.confirmContactOtp(
            priyaActor,
            { fieldName: "PHONE_NUMBER", otp: badConfirmOtp },
            { ipAddress: "10.8.8.8" }
          ),
        (err) =>
          err.statusCode === 429 &&
          err.code === "RATE_LIMIT_EXCEEDED" &&
          err.details.retryAfterSeconds >= 1
      );

      // Expired bucket reset in PostgreSQL: expire all buckets and verify next confirm attempt resets count cleanly
      await prisma.otpRateLimitBucket.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) }
      });
      await assert.rejects(
        () =>
          rateService.confirmContactOtp(
            priyaActor,
            { fieldName: "PHONE_NUMBER", otp: badConfirmOtp },
            { ipAddress: "10.8.8.8" }
          ),
        (err) => err.statusCode === 429 && err.code === "OTP_MAX_ATTEMPTS_EXCEEDED"
      );
      const resetBuckets = await prisma.otpRateLimitBucket.findMany();
      assert.ok(resetBuckets.some((b) => b.count === 1 && b.expiresAt > new Date()));

      // Proxy spoofing resistance over HTTP with TRUST_PROXY=1:
      // Alternating spoofed leftmost X-Forwarded-For IPs cannot evade single client IP limit,
      // and 429 responses carry numeric Retry-After headers matching error.details.retryAfterSeconds.
      const proxyApp = app.createApp({ trustProxy: 1 });
      const spoofedLeftIps = ["1.1.1.1", "8.8.8.8", "9.9.9.9"];
      let sawConfirm429 = false;
      for (let attempt = 0; attempt < 35; attempt++) {
        const res = await request(proxyApp)
          .post("/api/students/me/verification/confirm")
          .set("Authorization", `Bearer ${rahulToken}`)
          .set("X-Forwarded-For", `${spoofedLeftIps[attempt % spoofedLeftIps.length]}, 203.0.113.77`)
          .send({ fieldName: "PHONE_NUMBER", otp: "123456" });
        if (res.status === 429 && res.body.error.code === "RATE_LIMIT_EXCEEDED") {
          assert.equal(
            res.headers["retry-after"],
            String(res.body.error.details.retryAfterSeconds)
          );
          sawConfirm429 = true;
          break;
        }
      }
      assert.equal(sawConfirm429, true);
    });

    it("23. safely cleans up expired rate-limit buckets and retention-expired challenges while preserving active records and AuditLog", async () => {
      const cleanupService = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test"
      });

      const now = new Date("2026-11-10T12:00:00.000Z");
      const expiredTime = new Date(now.getTime() - 60 * 1000);
      const activeTime = new Date(now.getTime() + 60 * 60 * 1000);
      const beyondRetention = new Date(now.getTime() - 200 * 60 * 60 * 1000);
      const withinRetention = new Date(now.getTime() - 2 * 60 * 60 * 1000);

      // Seed 3 expired + 2 active OtpRateLimitBucket rows
      await prisma.otpRateLimitBucket.createMany({
        data: [
          { key: "exp_bucket_1", count: 4, windowStart: beyondRetention, expiresAt: expiredTime },
          { key: "exp_bucket_2", count: 2, windowStart: beyondRetention, expiresAt: expiredTime },
          { key: "exp_bucket_3", count: 9, windowStart: beyondRetention, expiresAt: expiredTime },
          { key: "active_bucket_1", count: 1, windowStart: now, expiresAt: activeTime },
          { key: "active_bucket_2", count: 3, windowStart: now, expiresAt: activeTime }
        ]
      });

      // Issue one real challenge so AuditLog rows exist, then add synthetic challenge states
      const liveReq = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${rahulToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(liveReq.status, 200);
      const activePendingId = liveReq.body.data.challengeId;

      const oldConsumedId = crypto.randomUUID();
      const recentExpiredId = crypto.randomUUID();
      const oldPendingId = crypto.randomUUID();

      await prisma.contactVerificationChallenge.create({
        data: {
          id: oldConsumedId,
          userId: rahulUser.id,
          studentId: rahulStudent.id,
          purpose: "PHONE_VERIFICATION",
          channel: "SMS",
          target: "+919876543210",
          otpHash: "old-consumed-hash",
          status: "CONSUMED",
          expiresAt: beyondRetention,
          createdAt: beyondRetention,
          updatedAt: beyondRetention
        }
      });
      await prisma.contactVerificationChallenge.create({
        data: {
          id: recentExpiredId,
          userId: rahulUser.id,
          studentId: rahulStudent.id,
          purpose: "PHONE_VERIFICATION",
          channel: "SMS",
          target: "+919876543210",
          otpHash: "recent-expired-hash",
          status: "EXPIRED",
          expiresAt: withinRetention,
          createdAt: withinRetention,
          updatedAt: withinRetention
        }
      });
      await prisma.contactVerificationChallenge.create({
        data: {
          id: oldPendingId,
          userId: priyaUser.id,
          studentId: priyaStudent.id,
          purpose: "PHONE_VERIFICATION",
          channel: "SMS",
          target: "+919876543211",
          otpHash: "old-pending-hash",
          status: "PENDING",
          expiresAt: beyondRetention,
          createdAt: beyondRetention,
          updatedAt: beyondRetention
        }
      });
      // Backdate updatedAt in UTC so Prisma @updatedAt does not mask retention timestamps
      await prisma.$executeRaw`
        UPDATE "ContactVerificationChallenge"
        SET "updatedAt" = (${beyondRetention}::timestamptz AT TIME ZONE 'UTC')
        WHERE "id" IN (${oldConsumedId}, ${oldPendingId});
      `;
      await prisma.$executeRaw`
        UPDATE "ContactVerificationChallenge"
        SET "updatedAt" = (${withinRetention}::timestamptz AT TIME ZONE 'UTC')
        WHERE "id" = ${recentExpiredId};
      `;

      const auditCountBefore = await prisma.auditLog.count({
        where: { targetStudentId: rahulStudent.id }
      });
      assert.ok(auditCountBefore >= 2);

      // Bounded batch=2 deletes only 2 expired buckets + 1 retention-expired terminal challenge
      const pass1 = await cleanupService.cleanupExpiredVerificationRecords({
        now,
        batchSize: 2,
        challengeRetentionHours: 168
      });
      assert.equal(pass1.deletedRateLimitBuckets, 2);
      assert.equal(pass1.hasMoreRateLimitBuckets, true);
      assert.equal(pass1.deletedExpiredChallenges, 1);
      assert.equal(pass1.hasMoreChallenges, false);

      // Concurrent cleanup calls delete the remaining 1 expired bucket safely via SKIP LOCKED
      const [concurrentA, concurrentB] = await Promise.all([
        cleanupService.cleanupExpiredVerificationRecords({
          now,
          batchSize: 500,
          challengeRetentionHours: 168
        }),
        cleanupService.cleanupExpiredVerificationRecords({
          now,
          batchSize: 500,
          challengeRetentionHours: 168
        })
      ]);
      assert.equal(concurrentA.deletedRateLimitBuckets + concurrentB.deletedRateLimitBuckets, 1);
      assert.equal(concurrentA.deletedExpiredChallenges + concurrentB.deletedExpiredChallenges, 0);

      // Active buckets (seeded + liveReq active window) preserved; all expired buckets gone
      const remainingBuckets = await prisma.otpRateLimitBucket.findMany();
      const remainingKeys = remainingBuckets.map((b) => b.key);
      assert.ok(remainingKeys.includes("active_bucket_1"));
      assert.ok(remainingKeys.includes("active_bucket_2"));
      assert.ok(remainingKeys.some((k) => k.startsWith("otp_send_ip:")));
      assert.ok(remainingKeys.some((k) => k.startsWith("otp_send_user:")));
      assert.ok(remainingKeys.some((k) => k.startsWith("otp_send_target:")));
      assert.ok(!remainingKeys.includes("exp_bucket_1"));
      assert.ok(!remainingKeys.includes("exp_bucket_2"));
      assert.ok(!remainingKeys.includes("exp_bucket_3"));

      // Old consumed challenge deleted; recent expired challenge, active PENDING, and old PENDING all preserved!
      const deletedOldConsumed = await prisma.contactVerificationChallenge.findUnique({
        where: { id: oldConsumedId }
      });
      const preservedRecentExpired = await prisma.contactVerificationChallenge.findUnique({
        where: { id: recentExpiredId }
      });
      const preservedActivePending = await prisma.contactVerificationChallenge.findUnique({
        where: { id: activePendingId }
      });
      const preservedOldPending = await prisma.contactVerificationChallenge.findUnique({
        where: { id: oldPendingId }
      });
      assert.equal(deletedOldConsumed, null);
      assert.ok(preservedRecentExpired);
      assert.ok(preservedActivePending);
      assert.ok(preservedOldPending);

      // Audit logs completely preserved
      const auditCountAfter = await prisma.auditLog.count({
        where: { targetStudentId: rahulStudent.id }
      });
      assert.equal(auditCountAfter, auditCountBefore);
    });

    it("24. serializes concurrent OTP issuance via PostgreSQL SELECT FOR UPDATE without duplicate PENDING challenges", async () => {
      const actor = { id: rahulUser.id, role: "STUDENT", studentId: rahulStudent.id };
      const noCooldownService = createContactVerificationService({
        prisma,
        emailProvider: new MockEmailDeliveryProvider({ nodeEnv: "test" }),
        smsProvider: new MockSmsDeliveryProvider({ nodeEnv: "test" }),
        nodeEnv: "test",
        otpResendCooldownSeconds: 0,
        otpMaxResends: 10
      });

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          noCooldownService.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.3.0.1" })
        )
      );
      assert.equal(results.length, 5);
      for (const r of results) {
        if (r.status === "PENDING") {
          assert.equal(r.providerAccepted, true);
          assert.equal(r.acceptanceStatus, "MOCK_SIMULATED_DELIVERY");
        } else {
          assert.equal(r.status, "SUPERSEDED");
        }
      }

      const dbChallenges = await prisma.contactVerificationChallenge.findMany({
        where: { userId: rahulUser.id, purpose: "PHONE_VERIFICATION" }
      });
      const activePending = dbChallenges.filter((c) => c.status === "PENDING");
      assert.equal(dbChallenges.length, 5);
      assert.equal(activePending.length, 1);
      assert.ok(activePending[0].providerAcceptedAt);
      assert.equal(activePending[0].providerAcceptanceStatus, "MOCK_SIMULATED_DELIVERY");
      assert.equal(dbChallenges.filter((c) => c.status === "SUPERSEDED").length, 4);
    });

    it("25. persists GATEWAY_ACCEPTED metadata without deliveredAt and enforces provider acceptance eligibility in PostgreSQL", async () => {
      const actor = { id: rahulUser.id, role: "STUDENT", studentId: rahulStudent.id };
      const capturedSmsOtps = [];

      const gwService = createContactVerificationService({
        prisma,
        emailProvider: new HttpEmailDeliveryProvider({
          apiUrl: "https://mail.gw.test/send",
          apiKey: "secret-key-mail",
          from: "portal@cmrit.ac.in",
          fetchImpl: async () => ({
            ok: false,
            status: 502,
            json: async () => ({ error: "upstream_down" })
          })
        }),
        smsProvider: new HttpSmsDeliveryProvider({
          apiUrl: "https://sms.gw.test/send",
          apiKey: "secret-key-sms",
          senderId: "PLCMNT",
          fetchImpl: async (_url, init) => {
            const body = JSON.parse(init.body);
            capturedSmsOtps.push(body.message.match(/\b\d{6}\b/)[0]);
            return {
              ok: true,
              status: 202,
              json: async () => ({ messageId: "pg-gw-sms-9001" })
            };
          }
        }),
        nodeEnv: "production",
        logger: { error: () => { } }
      });

      // 1. Accepted HTTP SMS gateway keeps deliveredAt null in PostgreSQL and records OTP_PROVIDER_ACCEPTED
      const issued = await gwService.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.4.0.1" });
      assert.equal(issued.providerAccepted, true);
      assert.equal(issued.acceptanceStatus, "GATEWAY_ACCEPTED");
      assert.equal(issued.recipientDeliveryConfirmed, false);

      const dbChallenge = await prisma.contactVerificationChallenge.findUnique({
        where: { id: issued.challengeId }
      });
      assert.ok(dbChallenge.providerAcceptedAt);
      assert.equal(dbChallenge.providerAcceptanceStatus, "GATEWAY_ACCEPTED");
      assert.equal(dbChallenge.providerMessageId, "pg-gw-sms-9001");
      assert.equal(dbChallenge.deliveredAt, null);

      const audits = await prisma.auditLog.findMany({
        where: { entityId: issued.challengeId }
      });
      assert.ok(audits.some((a) => a.action === "OTP_PROVIDER_ACCEPTED"));
      assert.ok(!audits.some((a) => a.action === "OTP_DELIVERY_SUCCEEDED"));

      // 2. Simulating pre-acceptance PENDING challenge (providerAcceptedAt & deliveredAt both null) -> confirm rejected!
      await prisma.contactVerificationChallenge.update({
        where: { id: issued.challengeId },
        data: { providerAcceptedAt: null, providerAcceptanceStatus: null, deliveredAt: null }
      });
      await assert.rejects(
        () => gwService.confirmContactOtp(actor, { fieldName: "PHONE_NUMBER", otp: capturedSmsOtps[0] }),
        (err) => err.statusCode === 400 && err.code === "OTP_NOT_FOUND"
      );

      // 3. Restore gateway acceptance (deliveredAt remains null) -> verification succeeds!
      await prisma.contactVerificationChallenge.update({
        where: { id: issued.challengeId },
        data: { providerAcceptedAt: new Date(), providerAcceptanceStatus: "GATEWAY_ACCEPTED", deliveredAt: null }
      });
      const verified = await gwService.confirmContactOtp(actor, {
        fieldName: "PHONE_NUMBER",
        otp: capturedSmsOtps[0]
      });
      assert.equal(verified.challengeId, issued.challengeId);

      // 4. Gateway rejection marks DELIVERY_FAILED with null acceptance metadata and blocks verification
      await prisma.contactVerificationChallenge.updateMany({
        where: { userId: rahulUser.id, purpose: "PHONE_VERIFICATION" },
        data: { lastSentAt: new Date(Date.now() - 65000) }
      });
      const failingSmsGwService = createContactVerificationService({
        prisma,
        smsProvider: new HttpSmsDeliveryProvider({
          apiUrl: "https://sms.gw.test/send",
          apiKey: "secret-key-sms",
          senderId: "PLCMNT",
          fetchImpl: async () => ({
            ok: false,
            status: 502,
            json: async () => ({ error: "upstream_down" })
          })
        }),
        nodeEnv: "production",
        logger: { error: () => { } }
      });

      await assert.rejects(
        () => failingSmsGwService.issueContactOtp(actor, "PHONE_NUMBER", { ipAddress: "10.4.0.1" }),
        (err) => err.statusCode === 503 && err.code === "SMS_DELIVERY_FAILED"
      );
      const failedPhoneChal = await prisma.contactVerificationChallenge.findFirst({
        where: { userId: rahulUser.id, purpose: "PHONE_VERIFICATION" },
        orderBy: { createdAt: "desc" }
      });
      assert.equal(failedPhoneChal.status, "DELIVERY_FAILED");
      assert.equal(failedPhoneChal.providerAcceptedAt, null);
      assert.equal(failedPhoneChal.deliveredAt, null);
    });
  }
);
