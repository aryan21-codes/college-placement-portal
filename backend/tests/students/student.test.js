process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "MOCK_EMAIL_PROVIDER";
process.env.SMS_PROVIDER = "MOCK_SMS_PROVIDER";

const fs = require("fs");
const path = require("path");
const { describe, it, afterEach, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const env = require("../../src/config/env");
const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");
const {
  getLastDeliveredSmsOtpForTest
} = require("../../src/providers/notifications/sms-delivery.provider");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_COLLEGE_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";
const EDUCATION_ID = "66666666-6666-4666-8666-666666666666";

const uploadedPathsToClean = [];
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

function buildStudentRecord(overrides = {}) {
  return {
    id: STUDENT_ID,
    userId: STUDENT_USER_ID,
    usn: "1CM24IS001",
    name: "H V SKANDA",
    dateOfBirth: new Date("2004-06-15T00:00:00.000Z"),
    gender: "MALE",
    branch: "ISE",
    department: "ISE",
    batch: 2028,
    cgpa: 8.75,
    admissionYear: 2024,
    currentSemester: 5,
    phoneNumber: "+917676514396",
    profileImageUrl: "https://cdn.example.com/photo.jpg",
    identityVerified: true,
    collegeId: COLLEGE_ID,
    college: { id: COLLEGE_ID, name: "CMR Institute of Technology", code: "CMRIT" },
    user: {
      id: STUDENT_USER_ID,
      email: "hvsk23ise@cmrit.ac.in",
      role: "STUDENT",
      isActive: true,
      collegeId: COLLEGE_ID
    },
    fieldStatuses: [
      {
        fieldName: "PHONE_NUMBER",
        isVerified: true,
        isLocked: false,
        verificationSource: "PHONE_OTP",
        allowChangeRequest: false,
        verifiedAt: new Date(),
        verifiedById: STUDENT_USER_ID
      }
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  };
}

function mockAuthUser(role = "STUDENT", collegeId = COLLEGE_ID) {
  const isStudent = role === "STUDENT";
  stubMethod(prisma.user, "findUnique", async () => ({
    id: isStudent ? STUDENT_USER_ID : FPC_USER_ID,
    email: isStudent ? "hvsk23ise@cmrit.ac.in" : "fpc@cmrit.ac.in",
    role,
    isActive: true,
    collegeId,
    student: isStudent ? { id: STUDENT_ID, collegeId } : null
  }));
}

describe("Module 1 & 2: Student Basic Profile, Education, Documents & FPC Operations", () => {
  afterEach(() => {
    restoreStubs();
  });

  after(async () => {
    for (const filePath of uploadedPathsToClean) {
      await fs.promises.unlink(filePath).catch(() => { });
    }
  });

  it("returns student profile distinguishing isVerified, isLocked, and verificationSource per field", async () => {
    mockAuthUser("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudentRecord());

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .get("/api/students/me")
      .set("Authorization", `Bearer ${token}`);

    assert.equal(res.status, 200);
    const { fields, allowedChangeRequestFields, identityVerification } = res.body.data;
    assert.equal(fields.FULL_NAME.isLocked, false);
    assert.equal(fields.FULL_NAME.isVerified, false);
    assert.equal(fields.FULL_NAME.editableByStudent, false);
    assert.equal(fields.FULL_NAME.requestRequired, true);
    assert.equal(fields.FULL_NAME.canRequestChange, true);
    assert.deepEqual(allowedChangeRequestFields, ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"]);
    assert.equal(identityVerification.isVerified, false);
    // Phone is verified via OTP yet unlocked so student can still edit it
    assert.equal(fields.PHONE_NUMBER.isVerified, true);
    assert.equal(fields.PHONE_NUMBER.isLocked, false);
    assert.equal(fields.PHONE_NUMBER.verificationSource, "PHONE_OTP");
    assert.equal(fields.PHONE_NUMBER.editableByStudent, true);
    // Primary email is policy-controlled and locked
    assert.equal(fields.PRIMARY_EMAIL.isVerified, true);
    assert.equal(fields.PRIMARY_EMAIL.isLocked, true);
    assert.equal(fields.PRIMARY_EMAIL.verificationSource, "COLLEGE_POLICY");
    assert.equal(fields.PRIMARY_EMAIL.editableByStudent, false);
  });

  it("blocks student from directly editing restricted fields or verification metadata", async () => {
    mockAuthUser("STUDENT");

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .patch("/api/students/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Modified Name", dateOfBirth: "2003-01-01" });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "RESTRICTED_FIELD_EDIT");

    const tamperRes = await request(app)
      .patch("/api/students/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ isVerified: true, verificationSource: "MOCK_PROVIDER" });

    assert.equal(tamperRes.status, 403);
    assert.equal(tamperRes.body.error.code, "RESTRICTED_FIELD_EDIT");
  });

  it("blocks student from editing policy-locked primaryEmail", async () => {
    mockAuthUser("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudentRecord());

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .patch("/api/students/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ primaryEmail: "newprimary@cmrit.ac.in" });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "POLICY_CONTROLLED_FIELD");
  });

  it("allows student to edit phoneNumber and resets verification status until re-verified", async () => {
    mockAuthUser("STUDENT");
    let currentStudent = buildStudentRecord();
    let upsertedFieldStatus = null;
    let currentChallenge = null;
    const rateCounts = new Map();

    const handleRateBucketQuery = (strings, ...values) => {
      const sql = strings.join(" ");
      if (sql.includes('INSERT INTO "OtpRateLimitBucket"')) {
        const key = values[0];
        const nextCount = (rateCounts.get(key) || 0) + 1;
        rateCounts.set(key, nextCount);
        return [{ count: nextCount, windowStart: values[1], expiresAt: values[2] }];
      }
      if (sql.includes('FROM "ContactVerificationChallenge"')) {
        return currentChallenge ? [currentChallenge] : [];
      }
      return [];
    };

    stubMethod(prisma, "$queryRaw", handleRateBucketQuery);
    stubMethod(prisma.student, "findUnique", async () => currentStudent);
    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        $executeRaw: async () => 1,
        $queryRaw: handleRateBucketQuery,
        user: {
          findUnique: async () => null,
          update: async () => ({})
        },
        student: {
          findUnique: async ({ where }) => {
            if (where?.id === STUDENT_ID) {
              return currentStudent;
            }
            return null;
          },
          update: async ({ data }) => {
            currentStudent = { ...currentStudent, ...data };
            return currentStudent;
          }
        },
        profileFieldStatus: {
          upsert: async ({ update }) => {
            upsertedFieldStatus = update;
            currentStudent.fieldStatuses = [
              {
                fieldName: "PHONE_NUMBER",
                isVerified: update.isVerified,
                isLocked: false,
                verificationSource: update.verificationSource,
                allowChangeRequest: false,
                verifiedAt: update.verifiedAt ?? null,
                verifiedById: update.verifiedById ?? null
              }
            ];
            return currentStudent.fieldStatuses[0];
          }
        },
        contactVerificationChallenge: {
          findFirst: async () => (currentChallenge?.lastSentAt ? currentChallenge : null),
          findUnique: async ({ where }) =>
            currentChallenge && currentChallenge.id === where.id ? currentChallenge : null,
          updateMany: async ({ where, data }) => {
            if (currentChallenge && (!where?.id || currentChallenge.id === where.id)) {
              if (!where?.status || currentChallenge.status === where.status) {
                currentChallenge = { ...currentChallenge, ...data };
                return { count: 1 };
              }
            }
            return { count: 0 };
          },
          create: async ({ data }) => {
            currentChallenge = { ...data, createdAt: new Date(), updatedAt: new Date() };
            return currentChallenge;
          }
        },
        auditLog: {
          create: async ({ data }) => data
        }
      };
      return callback(tx);
    });

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const patchRes = await request(app)
      .patch("/api/students/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ phoneNumber: "+919900112233" });

    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.phoneNumber, "+919900112233");
    assert.equal(upsertedFieldStatus.isVerified, false);
    assert.equal(upsertedFieldStatus.verificationSource, "NONE");
    assert.equal(patchRes.body.data.fields.PHONE_NUMBER.isVerified, false);

    // Verify the new phone number via persistent OTP flow (never returning plaintext OTP in response)
    const otpReqRes = await request(app)
      .post("/api/students/me/verification/request")
      .set("Authorization", `Bearer ${token}`)
      .send({ fieldName: "PHONE_NUMBER" });

    assert.equal(otpReqRes.status, 200);
    assert.equal(otpReqRes.body.data.devOtp, undefined);
    assert.equal(otpReqRes.body.data.otp, undefined);
    assert.equal(otpReqRes.body.data.channel, "SMS");
    assert.ok(otpReqRes.body.data.challengeId);

    const mockSent = getLastDeliveredSmsOtpForTest("+919900112233");
    assert.ok(mockSent);
    assert.match(mockSent.otp, /^\d{6}$/);

    const otpConfirmRes = await request(app)
      .post("/api/students/me/verification/confirm")
      .set("Authorization", `Bearer ${token}`)
      .send({ fieldName: "PHONE_NUMBER", otp: mockSent.otp });

    assert.equal(otpConfirmRes.status, 200);
    assert.equal(otpConfirmRes.body.data.fields.PHONE_NUMBER.isVerified, true);
    assert.equal(otpConfirmRes.body.data.fields.PHONE_NUMBER.isLocked, false);
    assert.equal(otpConfirmRes.body.data.fields.PHONE_NUMBER.verificationSource, "PHONE_OTP");
  });

  it("allows student to upload permitted education documents and rejects unauthorized educationId", async () => {
    mockAuthUser("STUDENT");
    stubMethod(prisma.education, "findUnique", async ({ where }) => {
      if (where.id === EDUCATION_ID) {
        return { id: EDUCATION_ID, studentId: STUDENT_ID };
      }
      return { id: where.id, studentId: "99999999-9999-4999-8999-999999999999" };
    });

    stubMethod(prisma.educationDocument, "create", async ({ data }) => {
      uploadedPathsToClean.push(path.join(env.uploadDir, data.storageKey));
      return { id: "77777777-7777-4777-8777-777777777777", ...data };
    });

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const uploadRes = await request(app)
      .post(`/api/students/me/education/${EDUCATION_ID}/documents`)
      .set("Authorization", `Bearer ${token}`)
      .field("type", "CLASS_10_MARKSHEET")
      .attach("file", Buffer.from("%PDF-1.4 demo marksheet"), "class10.pdf");

    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.body.data.verificationStatus, "PENDING");
    assert.equal(uploadRes.body.data.type, "CLASS_10_MARKSHEET");

    const forbiddenRes = await request(app)
      .post("/api/students/me/education/88888888-8888-4888-8888-888888888888/documents")
      .set("Authorization", `Bearer ${token}`)
      .field("type", "CLASS_10_MARKSHEET")
      .attach("file", Buffer.from("%PDF-1.4 other"), "other.pdf");

    assert.equal(forbiddenRes.status, 403);
  });

  it("scopes FPC student list to their college and blocks cross-college student viewing", async () => {
    mockAuthUser("FPC", COLLEGE_ID);

    let capturedWhere = null;
    stubMethod(prisma.student, "findMany", async ({ where }) => {
      capturedWhere = where;
      return [buildStudentRecord()];
    });
    stubMethod(prisma.student, "count", async () => 1);
    stubMethod(prisma.student, "findUnique", async () =>
      buildStudentRecord({ collegeId: OTHER_COLLEGE_ID })
    );

    const fpcToken = signAccessToken({
      id: FPC_USER_ID,
      role: "FPC",
      collegeId: COLLEGE_ID,
      studentId: null
    });

    const listRes = await request(app)
      .get("/api/students?collegeId=" + OTHER_COLLEGE_ID)
      .set("Authorization", `Bearer ${fpcToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(capturedWhere.collegeId, COLLEGE_ID);
    assert.equal(listRes.body.data.length, 1);

    const crossCollegeRes = await request(app)
      .get(`/api/students/${STUDENT_ID}`)
      .set("Authorization", `Bearer ${fpcToken}`);

    assert.equal(crossCollegeRes.status, 403);
    assert.equal(crossCollegeRes.body.error.code, "CROSS_COLLEGE_ACCESS_DENIED");
  });

  it("allows FPC to edit restricted student info with mandatory audit logging inside a transaction", async () => {
    mockAuthUser("FPC", COLLEGE_ID);
    let currentStudent = buildStudentRecord();
    const auditLogsWritten = [];

    stubMethod(prisma.student, "findUnique", async () => currentStudent);
    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        user: {
          findUnique: async () => null,
          update: async () => ({})
        },
        college: {
          findUnique: async () => currentStudent.college
        },
        student: {
          update: async ({ data }) => {
            currentStudent = { ...currentStudent, ...data };
            return currentStudent;
          },
          findUnique: async () => currentStudent
        },
        profileFieldStatus: {
          upsert: async () => ({})
        },
        auditLog: {
          create: async ({ data }) => {
            auditLogsWritten.push(data);
            return data;
          }
        }
      };
      return callback(tx);
    });

    const fpcToken = signAccessToken({
      id: FPC_USER_ID,
      role: "FPC",
      collegeId: COLLEGE_ID,
      studentId: null
    });

    const res = await request(app)
      .patch(`/api/students/${STUDENT_ID}/restricted`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        cgpa: 9.1,
        name: "H V SKANDA KUMAR",
        reason: "Verified against official VTU grade card"
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.cgpa, 9.1);
    assert.equal(res.body.data.name, "H V SKANDA KUMAR");
    assert.equal(auditLogsWritten.length, 2);
    assert.equal(auditLogsWritten[0].action, "FPC_RESTRICTED_EDIT");
    assert.equal(auditLogsWritten[0].actorId, FPC_USER_ID);
    assert.equal(auditLogsWritten[0].reason, "Verified against official VTU grade card");
  });

  it("allows FPC to verify student education with transaction audit log", async () => {
    mockAuthUser("FPC", COLLEGE_ID);
    const currentStudent = buildStudentRecord();
    const auditLogsWritten = [];

    stubMethod(prisma.student, "findUnique", async () => currentStudent);
    stubMethod(prisma.education, "findUnique", async () => ({
      id: EDUCATION_ID,
      studentId: STUDENT_ID,
      type: "UNDERGRADUATE",
      verificationStatus: "PENDING"
    }));

    stubMethod(prisma, "$transaction", async (callback) => {
      const verifiedRecord = {
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        type: "UNDERGRADUATE",
        verificationStatus: "VERIFIED",
        verifiedById: FPC_USER_ID,
        verificationRemarks: "Transcripts verified",
        semesterResults: [],
        documents: []
      };
      const tx = {
        education: {
          update: async () => verifiedRecord,
          findUnique: async () => verifiedRecord
        },
        educationDocument: {
          updateMany: async () => ({ count: 1 })
        },
        auditLog: {
          create: async ({ data }) => {
            auditLogsWritten.push(data);
            return data;
          }
        }
      };
      return callback(tx);
    });

    const fpcToken = signAccessToken({
      id: FPC_USER_ID,
      role: "FPC",
      collegeId: COLLEGE_ID,
      studentId: null
    });

    const res = await request(app)
      .patch(`/api/students/${STUDENT_ID}/education/${EDUCATION_ID}/verify`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        status: "VERIFIED",
        remarks: "Transcripts verified",
        verifyDocuments: true
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.verificationStatus, "VERIFIED");
    assert.equal(auditLogsWritten.length, 1);
    assert.equal(auditLogsWritten[0].action, "EDUCATION_VERIFIED");
  });

  it("includes skills, languages, subjects, and workExperiences in reviewer GET /api/students/:id", async () => {
    mockAuthUser("FPC", COLLEGE_ID);
    let capturedInclude = null;

    stubMethod(prisma.student, "findUnique", async ({ include }) => {
      capturedInclude = include;
      return {
        ...buildStudentRecord({ collegeId: COLLEGE_ID }),
        educationRecords: [],
        profileChangeRequests: [],
        skills: [{ id: "sk-1", skillName: "Node.js", proficiency: "INTERMEDIATE" }],
        languages: [{ id: "lg-1", languageName: "English", proficiency: "FLUENT" }],
        subjects: [{ id: "sb-1", subjectName: "DBMS" }],
        workExperiences: [{ id: "wx-1", companyName: "Acme", jobTitle: "Intern", isCurrent: true }]
      };
    });

    const fpcToken = signAccessToken({
      id: FPC_USER_ID,
      role: "FPC",
      collegeId: COLLEGE_ID,
      studentId: null
    });

    const res = await request(app)
      .get(`/api/students/${STUDENT_ID}`)
      .set("Authorization", `Bearer ${fpcToken}`);

    assert.equal(res.status, 200);
    assert.ok(capturedInclude.skills);
    assert.ok(capturedInclude.languages);
    assert.ok(capturedInclude.subjects);
    assert.ok(capturedInclude.workExperiences);
    assert.equal(res.body.data.skills.length, 1);
    assert.equal(res.body.data.languages.length, 1);
    assert.equal(res.body.data.subjects.length, 1);
    assert.equal(res.body.data.workExperiences.length, 1);
  });
});
