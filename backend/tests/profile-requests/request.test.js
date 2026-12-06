process.env.NODE_ENV = "test";

const fs = require("fs");
const path = require("path");
const { describe, it, afterEach, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const env = require("../../src/config/env");
const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_COLLEGE_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";
const REQUEST_ID = "77777777-7777-4777-8777-777777777777";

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

function buildStudent(overrides = {}) {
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
    cgpa: 8.5,
    collegeId: COLLEGE_ID,
    college: { id: COLLEGE_ID, name: "CMRIT", code: "CMRIT" },
    user: { id: STUDENT_USER_ID, email: "hvsk23ise@cmrit.ac.in", role: "STUDENT", isActive: true },
    fieldStatuses: [],
    ...overrides
  };
}

function mockAuth(role = "STUDENT", collegeId = COLLEGE_ID) {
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

describe("Module 3: Profile Change Requests & Single-Transaction Approval Workflow", () => {
  afterEach(() => {
    restoreStubs();
  });

  after(async () => {
    for (const filePath of uploadedPathsToClean) {
      await fs.promises.unlink(filePath).catch(() => {});
    }
  });

  it("allows student to submit a DATE_OF_BIRTH change request saved as PENDING with DB oldValue", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudent());
    stubMethod(prisma.profileChangeRequest, "findFirst", async () => null);

    let createdPayload = null;
    stubMethod(prisma.profileChangeRequest, "create", async ({ data }) => {
      createdPayload = data;
      return { id: REQUEST_ID, ...data, createdAt: new Date(), updatedAt: new Date() };
    });

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fieldName: "DATE_OF_BIRTH",
        requestedValue: "2004-06-16",
        reason: "Correction according to SSLC marks card"
      });

    assert.equal(res.status, 201);
    assert.equal(createdPayload.status, "PENDING");
    assert.equal(createdPayload.oldValue, "2004-06-15");
    assert.equal(createdPayload.requestedValue, "2004-06-16");
  });

  it("requires supporting document for FULL_NAME change request and stores uploaded document metadata", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudent());
    stubMethod(prisma.profileChangeRequest, "findFirst", async () => null);
    stubMethod(prisma.profileChangeRequest, "create", async ({ data }) => {
      if (data.supportingDocumentKey) {
        uploadedPathsToClean.push(path.join(env.uploadDir, data.supportingDocumentKey));
      }
      return { id: REQUEST_ID, ...data, createdAt: new Date(), updatedAt: new Date() };
    });

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const missingDocRes = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fieldName: "FULL_NAME",
        requestedValue: "H V SKANDA RAO",
        reason: "Official gazette name update"
      });

    assert.equal(missingDocRes.status, 400);
    assert.equal(missingDocRes.body.error.code, "SUPPORTING_DOCUMENT_REQUIRED");

    const withDocRes = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .field("fieldName", "FULL_NAME")
      .field("requestedValue", "H V SKANDA RAO")
      .field("reason", "Official gazette name update")
      .attach("supportingDocument", Buffer.from("%PDF-1.4 gazette"), "gazette.pdf");

    assert.equal(withDocRes.status, 201);
    assert.equal(withDocRes.body.data.supportingDocumentName, "gazette.pdf");
    assert.equal(withDocRes.body.data.supportingDocumentMimeType, "application/pdf");
  });

  it("blocks change requests when field policy marks EXTERNAL_SYNC with allowChangeRequest=false", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () =>
      buildStudent({
        fieldStatuses: [
          {
            fieldName: "FULL_NAME",
            isVerified: true,
            isLocked: true,
            verificationSource: "EXTERNAL_SYNC",
            allowChangeRequest: false
          }
        ]
      })
    );

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .field("fieldName", "FULL_NAME")
      .field("requestedValue", "H V SKANDA RAO")
      .field("reason", "Trying to change synced name")
      .attach("supportingDocument", Buffer.from("%PDF-1.4 id"), "id.pdf");

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "EXTERNAL_SYNC_LOCKED");
  });

  it("prevents duplicate PENDING change requests for the same student and field", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudent());
    stubMethod(prisma.profileChangeRequest, "findFirst", async () => ({ id: REQUEST_ID }));

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fieldName: "DATE_OF_BIRTH",
        requestedValue: "2004-06-16",
        reason: "Duplicate submission test"
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "DUPLICATE_PENDING_REQUEST");
  });

  it("approves change request and updates student profile + field status + audit log in a SINGLE transaction", async () => {
    mockAuth("FPC", COLLEGE_ID);
    const txOperations = [];

    stubMethod(prisma, "$transaction", async (callback) => {
      const pendingRequest = {
        id: REQUEST_ID,
        studentId: STUDENT_ID,
        fieldName: "DATE_OF_BIRTH",
        oldValue: "2004-06-15",
        requestedValue: "2004-06-16",
        reason: "SSLC certificate correction",
        status: "PENDING",
        student: buildStudent()
      };

      const tx = {
        profileChangeRequest: {
          findUnique: async () =>
            txOperations.includes("updateMany")
              ? {
                  ...pendingRequest,
                  status: "APPROVED",
                  reviewedById: FPC_USER_ID,
                  reviewRemarks: "Verified SSLC card",
                  reviewedAt: new Date()
                }
              : pendingRequest,
          updateMany: async ({ where, data }) => {
            txOperations.push("updateMany");
            assert.equal(where.id, REQUEST_ID);
            assert.equal(where.status, "PENDING");
            assert.equal(data.status, "APPROVED");
            return { count: 1 };
          }
        },
        student: {
          update: async ({ where, data }) => {
            txOperations.push("student.update");
            assert.equal(where.id, STUDENT_ID);
            assert.equal(data.dateOfBirth.toISOString().slice(0, 10), "2004-06-16");
            return { ...pendingRequest.student, ...data };
          }
        },
        user: {
          findUnique: async () => null,
          update: async () => ({})
        },
        profileFieldStatus: {
          upsert: async ({ update }) => {
            txOperations.push("profileFieldStatus.upsert");
            assert.equal(update.isVerified, true);
            assert.equal(update.isLocked, false);
            assert.equal(update.verificationSource, "FPC_VERIFIED");
            return update;
          }
        },
        auditLog: {
          create: async ({ data }) => {
            txOperations.push("auditLog.create");
            assert.equal(data.action, "CHANGE_REQUEST_APPROVED");
            assert.equal(data.oldValue, "2004-06-15");
            assert.equal(data.newValue, "2004-06-16");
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
      .patch(`/api/profile-requests/${REQUEST_ID}/review`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        status: "APPROVED",
        reviewRemarks: "Verified SSLC card"
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, "APPROVED");
    assert.deepEqual(txOperations, [
      "updateMany",
      "student.update",
      "profileFieldStatus.upsert",
      "auditLog.create"
    ]);
  });

  it("rejects change request without modifying student profile fields and records audit log", async () => {
    mockAuth("FPC", COLLEGE_ID);
    let studentUpdateCalled = false;
    let auditAction = null;

    stubMethod(prisma, "$transaction", async (callback) => {
      const pendingRequest = {
        id: REQUEST_ID,
        studentId: STUDENT_ID,
        fieldName: "DATE_OF_BIRTH",
        oldValue: "2004-06-15",
        requestedValue: "2004-06-16",
        reason: "Typo",
        status: "PENDING",
        student: buildStudent()
      };

      const tx = {
        profileChangeRequest: {
          findUnique: async () => ({
            ...pendingRequest,
            status: "REJECTED",
            reviewedById: FPC_USER_ID,
            reviewRemarks: "Mismatch with university record",
            reviewedAt: new Date()
          }),
          updateMany: async () => ({ count: 1 })
        },
        student: {
          update: async () => {
            studentUpdateCalled = true;
            return {};
          }
        },
        auditLog: {
          create: async ({ data }) => {
            auditAction = data.action;
            assert.equal(data.newValue, "2004-06-15");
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
      .patch(`/api/profile-requests/${REQUEST_ID}/review`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        status: "REJECTED",
        reviewRemarks: "Mismatch with university record"
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, "REJECTED");
    assert.equal(studentUpdateCalled, false);
    assert.equal(auditAction, "CHANGE_REQUEST_REJECTED");
  });

  it("blocks FPC from reviewing a change request belonging to another college", async () => {
    mockAuth("FPC", COLLEGE_ID);

    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        profileChangeRequest: {
          findUnique: async () => ({
            id: REQUEST_ID,
            studentId: STUDENT_ID,
            fieldName: "GENDER",
            status: "PENDING",
            student: buildStudent({ collegeId: OTHER_COLLEGE_ID })
          })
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
      .patch(`/api/profile-requests/${REQUEST_ID}/review`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        status: "APPROVED",
        reviewRemarks: "Trying cross college"
      });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "CROSS_COLLEGE_ACCESS_DENIED");
  });

  it("prevents double-reviewing an already reviewed change request", async () => {
    mockAuth("FPC", COLLEGE_ID);

    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        profileChangeRequest: {
          findUnique: async () => ({
            id: REQUEST_ID,
            studentId: STUDENT_ID,
            fieldName: "GENDER",
            status: "APPROVED",
            student: buildStudent()
          }),
          updateMany: async () => ({ count: 0 })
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
      .patch(`/api/profile-requests/${REQUEST_ID}/review`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        status: "APPROVED",
        reviewRemarks: "Second click"
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "REQUEST_ALREADY_REVIEWED");
  });

  it("blocks student change requests for fields locked by MOCK_PROVIDER identity verification", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () =>
      buildStudent({
        fieldStatuses: [
          {
            fieldName: "DATE_OF_BIRTH",
            isVerified: true,
            isLocked: true,
            verificationSource: "MOCK_PROVIDER",
            allowChangeRequest: false
          }
        ]
      })
    );

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fieldName: "DATE_OF_BIRTH",
        requestedValue: "2004-06-16",
        reason: "Trying after identity verification"
      });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "IDENTITY_LOCKED_BY_VERIFICATION");
  });

  it("prevents stale change request approval when the field changed after submission", async () => {
    mockAuth("FPC", COLLEGE_ID);
    let studentUpdated = false;

    stubMethod(prisma, "$transaction", async (callback) => {
      const tx = {
        profileChangeRequest: {
          findUnique: async () => ({
            id: REQUEST_ID,
            studentId: STUDENT_ID,
            fieldName: "DATE_OF_BIRTH",
            oldValue: "2004-06-14", // Field already changed to 2004-06-15 since request submission
            requestedValue: "2004-06-16",
            reason: "Older request",
            status: "PENDING",
            student: buildStudent()
          }),
          updateMany: async () => ({ count: 1 })
        },
        student: {
          update: async () => {
            studentUpdated = true;
            return {};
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
      .patch(`/api/profile-requests/${REQUEST_ID}/review`)
      .set("Authorization", `Bearer ${fpcToken}`)
      .send({
        status: "APPROVED",
        reviewRemarks: "Approving stale request"
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "STALE_CHANGE_REQUEST");
    assert.equal(studentUpdated, false);
  });

  it("rejects PRIMARY_EMAIL from student change-request validation while preserving service-level policy check", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudent());

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const httpRes = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .send({
        fieldName: "PRIMARY_EMAIL",
        requestedValue: "newprimary@cmrit.ac.in",
        reason: "Trying to request primary email change"
      });

    assert.equal(httpRes.status, 400);
    assert.equal(httpRes.body.error.code, "VALIDATION_ERROR");

    // Service-level policy enforcement remains preserved for policy-locked PRIMARY_EMAIL
    const { createChangeRequest } = require("../../src/modules/profile-requests/request.service");
    await assert.rejects(
      () =>
        createChangeRequest(STUDENT_ID, {
          fieldName: "PRIMARY_EMAIL",
          requestedValue: "newprimary@cmrit.ac.in",
          reason: "Direct service call check"
        }),
      (err) => err.statusCode === 403 && err.code === "FIELD_LOCKED"
    );
  });

  it("maps DB P2002 unique-index race violation to 409 DUPLICATE_PENDING_REQUEST and cleans uploaded file", async () => {
    mockAuth("STUDENT");
    stubMethod(prisma.student, "findUnique", async () => buildStudent());
    stubMethod(prisma.profileChangeRequest, "findFirst", async () => null);
    stubMethod(prisma.profileChangeRequest, "create", async ({ data }) => {
      if (data.supportingDocumentKey) {
        uploadedPathsToClean.push(path.join(env.uploadDir, data.supportingDocumentKey));
      }
      const err = new Error("Unique constraint failed on the fields: (studentId, fieldName)");
      err.code = "P2002";
      throw err;
    });

    const token = signAccessToken({
      id: STUDENT_USER_ID,
      role: "STUDENT",
      collegeId: COLLEGE_ID,
      studentId: STUDENT_ID
    });

    const res = await request(app)
      .post("/api/profile-requests")
      .set("Authorization", `Bearer ${token}`)
      .field("fieldName", "FULL_NAME")
      .field("requestedValue", "H V SKANDA RAO")
      .field("reason", "Simulated concurrent duplicate submission")
      .attach("supportingDocument", Buffer.from("%PDF-1.4 race-doc"), "race.pdf");

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "DUPLICATE_PENDING_REQUEST");
  });
});
