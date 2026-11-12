process.env.NODE_ENV = "test";
process.env.IDENTITY_VERIFICATION_PROVIDER = "MOCK_PROVIDER";
process.env.EMAIL_PROVIDER = "MOCK_EMAIL_PROVIDER";
process.env.SMS_PROVIDER = "MOCK_SMS_PROVIDER";

const fs = require("fs");
const path = require("path");
const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const RUN_DB_TESTS = process.env.RUN_DB_INTEGRATION_TESTS === "1";

if (RUN_DB_TESTS && process.env.DATABASE_URL?.includes("neon.tech")) {
  throw new Error(
    "SAFETY_ERROR: Refusing to run destructive integration tests against a shared Neon database."
  );
}

const env = require("../../src/config/env");
const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { hashPassword } = require("../../src/utils/password");
const { resetAuthRateLimiters } = require("../../src/middleware/rate-limit.middleware");
const {
  getLastDeliveredEmailOtpForTest
} = require("../../src/providers/notifications/email-delivery.provider");
const {
  getLastDeliveredSmsOtpForTest
} = require("../../src/providers/notifications/sms-delivery.provider");
const requestService = require("../../src/modules/profile-requests/request.service");

describe(
  "Modules 1, 2 & 3 PostgreSQL Integration, Concurrency & Transaction Rollback Suite",
  { skip: !RUN_DB_TESTS ? "Set RUN_DB_INTEGRATION_TESTS=1 against disposable PostgreSQL" : false },
  () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const uploadedPaths = [];

    let collegeA;
    let collegeB;
    let adminUser;
    let fpcAUser;
    let fpcA2User;
    let fpcBUser;
    let studentAUser;
    let studentA;
    let studentBUser;
    let studentB;
    let inactiveUser;
    let educationA;
    let semesterResultA;

    let adminToken;
    let fpcAToken;
    let fpcA2Token;
    let fpcBToken;
    let studentAToken;
    let studentBToken;

    const studentPassword = "StudentPass@123";
    const fpcPassword = "FpcPass@123";

    before(async () => {
      const [studentHash, fpcHash] = await Promise.all([
        hashPassword(studentPassword),
        hashPassword(fpcPassword)
      ]);

      collegeA = await prisma.college.create({
        data: {
          name: `Test College Alpha ${suffix}`,
          code: `TCA_${suffix}`,
          city: "Bengaluru",
          state: "Karnataka"
        }
      });

      collegeB = await prisma.college.create({
        data: {
          name: `Test College Beta ${suffix}`,
          code: `TCB_${suffix}`,
          city: "Mysuru",
          state: "Karnataka"
        }
      });

      adminUser = await prisma.user.create({
        data: {
          email: `admin.${suffix}@test-m123.edu`,
          password: fpcHash,
          passwordHash: fpcHash,
          role: "ADMIN",
          isActive: true
        }
      });

      fpcAUser = await prisma.user.create({
        data: {
          email: `fpc.a1.${suffix}@test-m123.edu`,
          password: fpcHash,
          passwordHash: fpcHash,
          role: "FPC",
          isActive: true,
          collegeId: collegeA.id
        }
      });

      fpcA2User = await prisma.user.create({
        data: {
          email: `fpc.a2.${suffix}@test-m123.edu`,
          password: fpcHash,
          passwordHash: fpcHash,
          role: "FPC",
          isActive: true,
          collegeId: collegeA.id
        }
      });

      fpcBUser = await prisma.user.create({
        data: {
          email: `fpc.b1.${suffix}@test-m123.edu`,
          password: fpcHash,
          passwordHash: fpcHash,
          role: "FPC",
          isActive: true,
          collegeId: collegeB.id
        }
      });

      inactiveUser = await prisma.user.create({
        data: {
          email: `inactive.${suffix}@test-m123.edu`,
          password: studentHash,
          passwordHash: studentHash,
          role: "STUDENT",
          isActive: false,
          collegeId: collegeA.id
        }
      });

      studentAUser = await prisma.user.create({
        data: {
          email: `student.a.${suffix}@test-m123.edu`,
          password: studentHash,
          passwordHash: studentHash,
          role: "STUDENT",
          isActive: true,
          collegeId: collegeA.id
        }
      });

      studentA = await prisma.student.create({
        data: {
          userId: studentAUser.id,
          usn: `1TA${suffix.slice(-7)}`,
          name: "Ananya Rao",
          dateOfBirth: new Date("2004-04-12T00:00:00.000Z"),
          gender: "FEMALE",
          branch: "CSE",
          department: "CSE",
          batch: 2027,
          cgpa: 8.6,
          phoneNumber: "+919111222333",
          personalEmail: `ananya.personal.${suffix}@gmail.com`,
          collegeId: collegeA.id
        }
      });

      educationA = await prisma.education.create({
        data: {
          studentId: studentA.id,
          type: "UNDERGRADUATE",
          status: "PURSUING",
          institutionName: collegeA.name,
          boardOrUniversity: "VTU",
          degree: "B.E.",
          department: "CSE",
          branch: "CSE",
          startYear: 2023,
          endYear: 2027,
          cgpa: 8.6,
          currentSemester: 5
        }
      });

      semesterResultA = await prisma.semesterResult.create({
        data: {
          educationId: educationA.id,
          semesterNumber: 4,
          sgpa: 8.9,
          cgpa: 8.6,
          ongoingBacklogs: 0,
          totalBacklogs: 0
        }
      });

      studentBUser = await prisma.user.create({
        data: {
          email: `student.b.${suffix}@test-m123.edu`,
          password: studentHash,
          passwordHash: studentHash,
          role: "STUDENT",
          isActive: true,
          collegeId: collegeB.id
        }
      });

      studentB = await prisma.student.create({
        data: {
          userId: studentBUser.id,
          usn: `1TB${suffix.slice(-7)}`,
          name: "Vikram Menon",
          dateOfBirth: new Date("2004-08-20T00:00:00.000Z"),
          gender: "MALE",
          branch: "ISE",
          department: "ISE",
          batch: 2027,
          cgpa: 8.2,
          phoneNumber: "+919444555666",
          personalEmail: `vikram.personal.${suffix}@gmail.com`,
          collegeId: collegeB.id
        }
      });
    });

    afterEach(() => {
      resetAuthRateLimiters();
    });

    after(async () => {
      for (const filePath of uploadedPaths) {
        await fs.promises.unlink(filePath).catch(() => {});
      }

      if (studentA?.id) {
        await prisma.auditLog.deleteMany({ where: { targetStudentId: studentA.id } });
      }
      if (studentB?.id) {
        await prisma.auditLog.deleteMany({ where: { targetStudentId: studentB.id } });
      }
      await prisma.contactVerificationChallenge.deleteMany({
        where: { userId: { in: [studentAUser?.id, studentBUser?.id].filter(Boolean) } }
      });
      await prisma.otpRateLimitBucket.deleteMany({
        where: {
          key: { contains: studentAUser?.id || "none" }
        }
      });
      await prisma.student.deleteMany({
        where: { id: { in: [studentA?.id, studentB?.id].filter(Boolean) } }
      });
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [
              adminUser?.id,
              fpcAUser?.id,
              fpcA2User?.id,
              fpcBUser?.id,
              studentAUser?.id,
              studentBUser?.id,
              inactiveUser?.id
            ].filter(Boolean)
          }
        }
      });
      await prisma.college.deleteMany({
        where: { id: { in: [collegeA?.id, collegeB?.id].filter(Boolean) } }
      });
      await prisma.$disconnect();
    });

    it("Module 1: authenticates STUDENT, FPC, and ADMIN via /api/auth/login, blocks inactive users, and enforces auth rate limits", async () => {
      const loginStudent = await request(app)
        .post("/api/auth/login")
        .send({ email: studentAUser.email, password: studentPassword });
      assert.equal(loginStudent.status, 200);
      assert.ok(loginStudent.body.data.accessToken);
      assert.equal(loginStudent.body.data.user.role, "STUDENT");
      assert.equal(loginStudent.body.data.user.studentId, studentA.id);
      assert.equal(loginStudent.body.data.user.password, undefined);
      assert.equal(loginStudent.body.data.user.passwordHash, undefined);
      studentAToken = loginStudent.body.data.accessToken;

      const [loginFpcA, loginFpcA2, loginFpcB, loginAdmin, loginStudentB] = await Promise.all([
        request(app).post("/api/auth/login").send({ email: fpcAUser.email, password: fpcPassword }),
        request(app).post("/api/auth/login").send({ email: fpcA2User.email, password: fpcPassword }),
        request(app).post("/api/auth/login").send({ email: fpcBUser.email, password: fpcPassword }),
        request(app).post("/api/auth/login").send({ email: adminUser.email, password: fpcPassword }),
        request(app).post("/api/auth/login").send({ email: studentBUser.email, password: studentPassword })
      ]);

      assert.equal(loginFpcA.status, 200);
      assert.equal(loginFpcA.body.data.user.role, "FPC");
      assert.equal(loginFpcA.body.data.user.collegeId, collegeA.id);
      fpcAToken = loginFpcA.body.data.accessToken;
      fpcA2Token = loginFpcA2.body.data.accessToken;
      fpcBToken = loginFpcB.body.data.accessToken;
      adminToken = loginAdmin.body.data.accessToken;
      studentBToken = loginStudentB.body.data.accessToken;

      // Unverified personalEmail cannot log in
      const unverifiedPersonalLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: studentA.personalEmail, password: studentPassword });
      assert.equal(unverifiedPersonalLogin.status, 403);
      assert.equal(unverifiedPersonalLogin.body.error.code, "PERSONAL_EMAIL_UNVERIFIED");

      // Inactive account blocked on login
      const inactiveLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: inactiveUser.email, password: studentPassword });
      assert.equal(inactiveLogin.status, 403);
      assert.equal(inactiveLogin.body.error.code, "ACCOUNT_INACTIVE");

      // Change password & verify new password works while old fails
      const pwChange = await request(app)
        .post("/api/auth/change-password")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ currentPassword: studentPassword, newPassword: "UpdatedPass@999" });
      assert.equal(pwChange.status, 200);

      const failOldPw = await request(app)
        .post("/api/auth/login")
        .send({ email: studentAUser.email, password: studentPassword });
      assert.equal(failOldPw.status, 401);

      const okNewPw = await request(app)
        .post("/api/auth/login")
        .send({ email: studentAUser.email, password: "UpdatedPass@999" });
      assert.equal(okNewPw.status, 200);
      studentAToken = okNewPw.body.data.accessToken;

      // Missing/invalid token checks
      assert.equal((await request(app).get("/api/auth/me")).status, 401);
      assert.equal(
        (await request(app).get("/api/auth/me").set("Authorization", "Bearer bad.jwt.token")).status,
        401
      );

      // Login brute-force rate limit enforcement
      for (let i = 0; i < env.authLoginRateLimitMax; i += 1) {
        const res = await request(app)
          .post("/api/auth/login")
          .send({ email: "bruteforce@test-m123.edu", password: "WrongPassword" });
        assert.equal(res.status, 401);
      }
      const rateLimited = await request(app)
        .post("/api/auth/login")
        .send({ email: "bruteforce@test-m123.edu", password: "WrongPassword" });
      assert.equal(rateLimited.status, 429);
      assert.equal(rateLimited.body.error.code, "RATE_LIMIT_EXCEEDED");
      assert.ok(Number(rateLimited.headers["retry-after"]) >= 1);
    });

    it("Module 1 & 2: enforces role + college isolation, field policies, contact OTP verification & personalEmail login", async () => {
      // Student views own profile -> distinguishes isVerified, isLocked, verificationSource
      const profileRes = await request(app)
        .get("/api/students/me")
        .set("Authorization", `Bearer ${studentAToken}`);
      assert.equal(profileRes.status, 200);
      const { fields } = profileRes.body.data;
      assert.equal(fields.COLLEGE.isVerified, true);
      assert.equal(fields.COLLEGE.isLocked, true);
      assert.equal(fields.COLLEGE.verificationSource, "COLLEGE_POLICY");
      assert.equal(fields.PRIMARY_EMAIL.isVerified, true);
      assert.equal(fields.PRIMARY_EMAIL.isLocked, true);
      assert.equal(fields.PRIMARY_EMAIL.verificationSource, "COLLEGE_POLICY");
      assert.equal(fields.FULL_NAME.isVerified, false);
      assert.equal(fields.FULL_NAME.isLocked, false);
      assert.equal(fields.FULL_NAME.verificationSource, "NONE");
      assert.equal(fields.FULL_NAME.requestRequired, true);
      assert.equal(fields.PHONE_NUMBER.editableByStudent, true);

      // Student blocked from FPC/Admin routes
      const studentListForbidden = await request(app)
        .get("/api/students")
        .set("Authorization", `Bearer ${studentAToken}`);
      assert.equal(studentListForbidden.status, 403);
      assert.equal(studentListForbidden.body.error.code, "INSUFFICIENT_ROLE");

      // Cross-college isolation for FPC B viewing Student A
      const fpcBCrossRes = await request(app)
        .get(`/api/students/${studentA.id}`)
        .set("Authorization", `Bearer ${fpcBToken}`);
      assert.equal(fpcBCrossRes.status, 403);
      assert.equal(fpcBCrossRes.body.error.code, "CROSS_COLLEGE_ACCESS_DENIED");

      // FPC A list scoped strictly to College A even if ?collegeId=collegeB passed
      const fpcAListRes = await request(app)
        .get(`/api/students?collegeId=${collegeB.id}`)
        .set("Authorization", `Bearer ${fpcAToken}`);
      assert.equal(fpcAListRes.status, 200);
      assert.ok(fpcAListRes.body.data.every((s) => s.collegeId === collegeA.id));

      // Student direct edit of restricted field or tampering metadata blocked
      const directRestricted = await request(app)
        .patch("/api/students/me/profile")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ name: "Hacker Name", cgpa: 10 });
      assert.equal(directRestricted.status, 403);
      assert.equal(directRestricted.body.error.code, "RESTRICTED_FIELD_EDIT");

      const policyLockedPrimary = await request(app)
        .patch("/api/students/me/profile")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ primaryEmail: `changed.${suffix}@test-m123.edu` });
      assert.equal(policyLockedPrimary.status, 403);
      assert.equal(policyLockedPrimary.body.error.code, "POLICY_CONTROLLED_FIELD");

      // FPC sets PRIMARY_EMAIL isVerified=true yet isLocked=false -> demonstrates verified != locked!
      const unlockPrimaryPolicy = await request(app)
        .patch(`/api/students/${studentA.id}/field-policy`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({
          fieldName: "PRIMARY_EMAIL",
          isVerified: true,
          isLocked: false,
          verificationSource: "COLLEGE_POLICY",
          reason: "Allow student to update college email alias"
        });
      assert.equal(unlockPrimaryPolicy.status, 200);
      assert.equal(unlockPrimaryPolicy.body.data.fields.PRIMARY_EMAIL.isVerified, true);
      assert.equal(unlockPrimaryPolicy.body.data.fields.PRIMARY_EMAIL.isLocked, false);

      // Re-lock PRIMARY_EMAIL by policy before continuing
      await request(app)
        .patch(`/api/students/${studentA.id}/field-policy`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({
          fieldName: "PRIMARY_EMAIL",
          isLocked: true,
          reason: "Restore default policy lock"
        });

      // Verify PERSONAL_EMAIL via real PostgreSQL OTP -> verified yet unlocked -> enables login via personalEmail!
      const otpReqEmail = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ fieldName: "PERSONAL_EMAIL" });
      assert.equal(otpReqEmail.status, 200);
      assert.equal(otpReqEmail.body.data.otp, undefined);

      const deliveredEmail = getLastDeliveredEmailOtpForTest(studentA.personalEmail);
      assert.ok(deliveredEmail);

      const otpConfirmEmail = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ fieldName: "PERSONAL_EMAIL", otp: deliveredEmail.otp });
      assert.equal(otpConfirmEmail.status, 200);
      assert.equal(otpConfirmEmail.body.data.fields.PERSONAL_EMAIL.isVerified, true);
      assert.equal(otpConfirmEmail.body.data.fields.PERSONAL_EMAIL.isLocked, false);
      assert.equal(otpConfirmEmail.body.data.fields.PERSONAL_EMAIL.verificationSource, "EMAIL_OTP");

      // Now login using verified personalEmail works!
      const personalLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: studentA.personalEmail, password: "UpdatedPass@999" });
      assert.equal(personalLogin.status, 200);
      assert.equal(personalLogin.body.data.user.studentId, studentA.id);

      // Editing phoneNumber + verifying via SMS OTP, then editing phoneNumber again resets verification!
      const editPhone = await request(app)
        .patch("/api/students/me/profile")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ phoneNumber: "+919777888999" });
      assert.equal(editPhone.status, 200);
      assert.equal(editPhone.body.data.fields.PHONE_NUMBER.isVerified, false);

      const otpReqSms = await request(app)
        .post("/api/students/me/verification/request")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ fieldName: "PHONE_NUMBER" });
      assert.equal(otpReqSms.status, 200);
      const deliveredSms = getLastDeliveredSmsOtpForTest("+919777888999");
      assert.ok(deliveredSms);

      const otpConfirmSms = await request(app)
        .post("/api/students/me/verification/confirm")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ fieldName: "PHONE_NUMBER", otp: deliveredSms.otp });
      assert.equal(otpConfirmSms.status, 200);
      assert.equal(otpConfirmSms.body.data.fields.PHONE_NUMBER.isVerified, true);
      assert.equal(otpConfirmSms.body.data.fields.PHONE_NUMBER.verificationSource, "PHONE_OTP");

      const reEditPhone = await request(app)
        .patch("/api/students/me/profile")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({ phoneNumber: "+919000111222" });
      assert.equal(reEditPhone.status, 200);
      assert.equal(reEditPhone.body.data.fields.PHONE_NUMBER.isVerified, false);
      assert.equal(reEditPhone.body.data.fields.PHONE_NUMBER.verificationSource, "NONE");

      // Profile photo upload
      const pngBuffer = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64"
      );
      const photoRes = await request(app)
        .post("/api/students/me/photo")
        .set("Authorization", `Bearer ${studentAToken}`)
        .attach("photo", pngBuffer, "avatar.png");
      assert.equal(photoRes.status, 200);
      assert.match(photoRes.body.data.profileImageUrl, /^\/uploads\/profile-photos\/.+\.png$/);
      uploadedPaths.push(
        path.join(
          env.uploadDir,
          "profile-photos",
          path.basename(photoRes.body.data.profileImageUrl)
        )
      );

      // Education view, document upload, protected download isolation, and FPC verification
      const ownEduRes = await request(app)
        .get("/api/students/me/education")
        .set("Authorization", `Bearer ${studentAToken}`);
      assert.equal(ownEduRes.status, 200);
      assert.equal(ownEduRes.body.data.length, 1);

      const docUpload = await request(app)
        .post(`/api/students/me/education/${educationA.id}/documents`)
        .set("Authorization", `Bearer ${studentAToken}`)
        .field("type", "SEMESTER_MARKSHEET")
        .field("semesterResultId", semesterResultA.id)
        .attach("file", Buffer.from("%PDF-1.4 sem4"), "sem4.pdf");
      assert.equal(docUpload.status, 201);
      uploadedPaths.push(path.join(env.uploadDir, docUpload.body.data.storageKey));

      // Protected document download checks
      assert.equal(
        (
          await request(app)
            .get(docUpload.body.data.fileUrl)
            .set("Authorization", `Bearer ${studentAToken}`)
        ).status,
        200
      );
      assert.equal(
        (
          await request(app)
            .get(docUpload.body.data.fileUrl)
            .set("Authorization", `Bearer ${fpcAToken}`)
        ).status,
        200
      );
      assert.equal(
        (
          await request(app)
            .get(docUpload.body.data.fileUrl)
            .set("Authorization", `Bearer ${studentBToken}`)
        ).status,
        403
      );
      assert.equal(
        (
          await request(app)
            .get(docUpload.body.data.fileUrl)
            .set("Authorization", `Bearer ${fpcBToken}`)
        ).status,
        403
      );

      // FPC A verifies education & documents + performs restricted edit -> AuditLog captured
      const verifyEdu = await request(app)
        .patch(`/api/students/${studentA.id}/education/${educationA.id}/verify`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({ status: "VERIFIED", remarks: "VTU marksheet verified", verifyDocuments: true });
      assert.equal(verifyEdu.status, 200);
      assert.equal(verifyEdu.body.data.verificationStatus, "VERIFIED");
      assert.equal(verifyEdu.body.data.documents[0].verificationStatus, "VERIFIED");

      const restrictedEdit = await request(app)
        .patch(`/api/students/${studentA.id}/restricted`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({ cgpa: 8.85, reason: "Updated after VTU 5th sem result publication" });
      assert.equal(restrictedEdit.status, 200);
      assert.equal(restrictedEdit.body.data.cgpa, 8.85);

      const auditRes = await request(app)
        .get(`/api/students/${studentA.id}/audit-logs`)
        .set("Authorization", `Bearer ${fpcAToken}`);
      assert.equal(auditRes.status, 200);
      assert.ok(auditRes.body.data.some((log) => log.action === "EDUCATION_VERIFIED"));
      assert.ok(
        auditRes.body.data.some(
          (log) =>
            log.action === "FPC_RESTRICTED_EDIT" &&
            log.fieldName === "cgpa" &&
            log.oldValue === "8.6" &&
            log.newValue === "8.85"
        )
      );
    });

    it("Module 3 Concurrency: prevents concurrent duplicate PENDING change requests at DB level and serializes simultaneous FPC reviews", async () => {
      // 1. Concurrent duplicate submissions (5 simultaneous DATE_OF_BIRTH change requests)
      const concurrentCreates = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          request(app)
            .post("/api/profile-requests")
            .set("Authorization", `Bearer ${studentAToken}`)
            .send({
              fieldName: "DATE_OF_BIRTH",
              requestedValue: "2004-04-13",
              reason: `Concurrent SSLC correction attempt #${idx}`
            })
        )
      );

      const createdCount = concurrentCreates.filter((r) => r.status === 201).length;
      const conflictCount = concurrentCreates.filter(
        (r) => r.status === 409 && r.body.error.code === "DUPLICATE_PENDING_REQUEST"
      ).length;
      assert.equal(createdCount, 1);
      assert.equal(conflictCount, 4);

      const pendingInDb = await prisma.profileChangeRequest.findMany({
        where: { studentId: studentA.id, fieldName: "DATE_OF_BIRTH", status: "PENDING" }
      });
      assert.equal(pendingInDb.length, 1);
      const dobRequest = pendingInDb[0];

      // 2. Concurrent FPC reviews (FPC A1 tries APPROVE while FPC A2 simultaneously tries REJECT)
      const [rev1, rev2] = await Promise.all([
        request(app)
          .patch(`/api/profile-requests/${dobRequest.id}/review`)
          .set("Authorization", `Bearer ${fpcAToken}`)
          .send({ status: "APPROVED", reviewRemarks: "Approved from SSLC copy" }),
        request(app)
          .patch(`/api/profile-requests/${dobRequest.id}/review`)
          .set("Authorization", `Bearer ${fpcA2Token}`)
          .send({ status: "REJECTED", reviewRemarks: "Simultaneous conflicting rejection" })
      ]);

      const successes = [rev1, rev2].filter((r) => r.status === 200);
      const conflicts = [rev1, rev2].filter(
        (r) => r.status === 409 && r.body.error.code === "REQUEST_ALREADY_REVIEWED"
      );
      assert.equal(successes.length, 1);
      assert.equal(conflicts.length, 1);

      const dobAudits = await prisma.auditLog.findMany({
        where: { entityType: "ProfileChangeRequest", entityId: dobRequest.id }
      });
      assert.equal(dobAudits.length, 1);

      const winnerStatus = successes[0].body.data.status;
      const refreshedStudent = await prisma.student.findUnique({ where: { id: studentA.id } });
      if (winnerStatus === "APPROVED") {
        assert.equal(refreshedStudent.dateOfBirth.toISOString().slice(0, 10), "2004-04-13");
      } else {
        assert.equal(refreshedStudent.dateOfBirth.toISOString().slice(0, 10), "2004-04-12");
      }

      // 3. Re-submitting same field after resolution succeeds (partial unique index only restricts status = 'PENDING')
      const postResolutionReq = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({
          fieldName: "DATE_OF_BIRTH",
          requestedValue: "2004-04-14",
          reason: "Subsequent request after previous request resolved"
        });
      assert.equal(postResolutionReq.status, 201);

      // 4. Stale change request conflict if FPC edits student's DOB directly before approving pending request
      const fpcDirectDob = await request(app)
        .patch(`/api/students/${studentA.id}/restricted`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({ dateOfBirth: "2004-04-15", reason: "Official registrar DOB update" });
      assert.equal(fpcDirectDob.status, 200);

      const staleApproveRes = await request(app)
        .patch(`/api/profile-requests/${postResolutionReq.body.data.id}/review`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({ status: "APPROVED", reviewRemarks: "Attempting stale approval" });
      assert.equal(staleApproveRes.status, 409);
      assert.equal(staleApproveRes.body.error.code, "STALE_CHANGE_REQUEST");

      // Stale request remains PENDING and student DOB stays 2004-04-15 (transaction rolled back cleanly)
      const stillPending = await prisma.profileChangeRequest.findUnique({
        where: { id: postResolutionReq.body.data.id }
      });
      assert.equal(stillPending.status, "PENDING");
      const studentAfterStale = await prisma.student.findUnique({ where: { id: studentA.id } });
      assert.equal(studentAfterStale.dateOfBirth.toISOString().slice(0, 10), "2004-04-15");

      // Rejecting stale request cleans up queue and keeps profile intact
      const staleRejectRes = await request(app)
        .patch(`/api/profile-requests/${stillPending.id}/review`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({ status: "REJECTED", reviewRemarks: "Superseded by registrar DOB update" });
      assert.equal(staleRejectRes.status, 200);
      assert.equal(staleRejectRes.body.data.status, "REJECTED");
    });

    it("Module 3 Rollback & Supporting Doc & Identity Lock: rolls back on mid-tx error and blocks change requests once Mock Aadhaar locks fields", async () => {
      // Submit FULL_NAME request with supportingDocument
      const nameReqRes = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${studentAToken}`)
        .field("fieldName", "FULL_NAME")
        .field("requestedValue", "Ananya S Rao")
        .field("reason", "Official gazette middle initial correction")
        .attach("supportingDocument", Buffer.from("%PDF-1.4 gazette-proof"), "gazette.pdf");
      assert.equal(nameReqRes.status, 201);
      const nameRequest = nameReqRes.body.data;
      uploadedPaths.push(path.join(env.uploadDir, nameRequest.supportingDocumentKey));

      // Verify real PostgreSQL transaction rollback when auditLog write fails AFTER request & student updates
      const midTxFailingPrisma = {
        $transaction: (fn) =>
          prisma.$transaction(async (realTx) => {
            const proxyTx = new Proxy(realTx, {
              get(target, prop) {
                if (prop === "auditLog") {
                  return {
                    create: async () => {
                      throw new Error("Simulated auditLog failure mid-transaction");
                    }
                  };
                }
                return Reflect.get(target, prop);
              }
            });
            return fn(proxyTx);
          })
      };

      await assert.rejects(
        () =>
          requestService.reviewChangeRequest(
            { id: fpcAUser.id, role: "FPC", collegeId: collegeA.id },
            nameRequest.id,
            { status: "APPROVED", reviewRemarks: "Simulated mid-tx rollback" },
            "127.0.0.1",
            midTxFailingPrisma
          ),
        /Simulated auditLog failure mid-transaction/
      );

      // Confirm EVERYTHING rolled back cleanly in PostgreSQL
      const unmutatedRequest = await prisma.profileChangeRequest.findUnique({
        where: { id: nameRequest.id }
      });
      const unmutatedStudent = await prisma.student.findUnique({
        where: { id: studentA.id }
      });
      assert.equal(unmutatedRequest.status, "PENDING");
      assert.equal(unmutatedRequest.reviewedAt, null);
      assert.equal(unmutatedStudent.name, "Ananya Rao");

      // Genuine FPC approval succeeds atomically in one transaction
      const approveName = await request(app)
        .patch(`/api/profile-requests/${nameRequest.id}/review`)
        .set("Authorization", `Bearer ${fpcAToken}`)
        .send({ status: "APPROVED", reviewRemarks: "Gazette proof verified" });
      assert.equal(approveName.status, 200);
      assert.equal(approveName.body.data.status, "APPROVED");

      const studentAfterApprove = await request(app)
        .get("/api/students/me")
        .set("Authorization", `Bearer ${studentAToken}`);
      assert.equal(studentAfterApprove.body.data.name, "Ananya S Rao");
      assert.equal(studentAfterApprove.body.data.fields.FULL_NAME.isVerified, true);
      assert.equal(studentAfterApprove.body.data.fields.FULL_NAME.isLocked, false);
      assert.equal(studentAfterApprove.body.data.fields.FULL_NAME.verificationSource, "FPC_VERIFIED");

      // Complete mock identity verification -> locks FULL_NAME, DATE_OF_BIRTH, GENDER -> change requests blocked!
      const startVerif = await request(app)
        .post("/api/identity-verification/start")
        .set("Authorization", `Bearer ${studentAToken}`);
      assert.equal(startVerif.status, 201);

      const completeVerif = await request(app)
        .post(`/api/identity-verification/${startVerif.body.data.session.id}/complete`)
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({});
      assert.equal(completeVerif.status, 200);

      const lockedRequest = await request(app)
        .post("/api/profile-requests")
        .set("Authorization", `Bearer ${studentAToken}`)
        .send({
          fieldName: "GENDER",
          requestedValue: "OTHER",
          reason: "Should be blocked after identity verification"
        });
      assert.equal(lockedRequest.status, 403);
      assert.equal(lockedRequest.body.error.code, "IDENTITY_LOCKED_BY_VERIFICATION");
    });
  }
);
