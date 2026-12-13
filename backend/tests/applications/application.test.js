process.env.NODE_ENV = "test";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const prisma = require("../../src/config/prisma");
const app = require("../../src/app");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_STUDENT_ID = "44444444-4444-4444-8444-444444444445";
const FPC_USER_ID = "55555555-5555-4555-8555-555555555555";

const COMPANY_ID = "99999999-9999-4999-8999-999999999999";
const DRIVE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DRIVE_EXPIRED_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const APP_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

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

function mockAuth(role = "STUDENT", { studentId = STUDENT_ID, cgpa = 8.5 } = {}) {
  const isStudent = role === "STUDENT";
  const userId = isStudent ? STUDENT_USER_ID : FPC_USER_ID;

  stubMethod(prisma.user, "findUnique", async ({ where }) => {
    if (where.id === userId) {
      return {
        id: userId,
        email: isStudent ? "student@cmrit.ac.in" : "fpc@cmrit.ac.in",
        role,
        isActive: true,
        collegeId: COLLEGE_ID,
        student: isStudent ? { id: studentId, collegeId: COLLEGE_ID, cgpa } : null
      };
    }
    return null;
  });

  return signAccessToken({
    id: userId,
    role,
    collegeId: COLLEGE_ID,
    studentId: isStudent ? studentId : null
  });
}

describe("Stage 3: Placement Drive & Application APIs (/api/applications)", () => {
  afterEach(() => {
    restoreStubs();
  });

  const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days in future
  const pastDeadline = new Date(Date.now() - 24 * 60 * 60 * 1000); // 1 day in past

  const sampleDrive = {
    id: DRIVE_ID,
    companyId: COMPANY_ID,
    title: "Software Engineer",
    packageLPA: 14.5,
    minCGPA: 7.0,
    deadline: futureDeadline,
    company: {
      id: COMPANY_ID,
      name: "Tech Solutions",
      location: "Bengaluru"
    }
  };

  describe("Authentication & Authorization Guards", () => {
    it("rejects unauthenticated requests to /api/applications/drives with 401", async () => {
      const res = await request(app).get("/api/applications/drives");
      assert.equal(res.status, 401);
    });

    it("rejects unauthenticated requests to POST /api/applications with 401", async () => {
      const res = await request(app)
        .post("/api/applications")
        .send({ driveId: DRIVE_ID });
      assert.equal(res.status, 401);
    });

    it("rejects unauthenticated requests to /api/applications/me with 401", async () => {
      const res = await request(app).get("/api/applications/me");
      assert.equal(res.status, 401);
    });

    it("forbids non-STUDENT (e.g. FPC) from applying to drives with 403 STUDENT_REQUIRED", async () => {
      const fpcToken = mockAuth("FPC");

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 403);
    });
  });

  describe("GET /api/applications/drives", () => {
    it("returns available drives with company details and application status for student", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.placementDrive, "findMany", async () => [sampleDrive]);
      stubMethod(prisma.application, "findMany", async () => [
        { id: APP_ID, driveId: DRIVE_ID, status: "APPLIED" }
      ]);

      const res = await request(app)
        .get("/api/applications/drives")
        .set("Authorization", `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.length, 1);
      assert.equal(res.body.data[0].id, DRIVE_ID);
      assert.equal(res.body.data[0].hasApplied, true);
      assert.equal(res.body.data[0].applicationStatus, "APPLIED");
      assert.equal(res.body.data[0].company.name, "Tech Solutions");
    });
  });

  describe("POST /api/applications", () => {
    it("successfully creates application with status APPLIED and currentStage 0 when eligible", async () => {
      const token = mockAuth("STUDENT", { cgpa: 8.5 });

      stubMethod(prisma.placementDrive, "findUnique", async () => sampleDrive);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 8.5 }));
      stubMethod(prisma.application, "findUnique", async () => null);

      let createdAppData = null;
      stubMethod(prisma.application, "create", async ({ data }) => {
        createdAppData = data;
        return {
          id: APP_ID,
          ...data,
          drive: sampleDrive
        };
      });

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.status, "APPLIED");
      assert.equal(res.body.data.currentStage, 0);

      // Verify server assertions
      assert.ok(createdAppData);
      assert.equal(createdAppData.studentId, STUDENT_ID);
      assert.equal(createdAppData.driveId, DRIVE_ID);
      assert.equal(createdAppData.status, "APPLIED");
      assert.equal(createdAppData.currentStage, 0);
    });

    it("derives studentId strictly from authenticated user and ignores client-provided studentId", async () => {
      const token = mockAuth("STUDENT", { studentId: STUDENT_ID });

      stubMethod(prisma.placementDrive, "findUnique", async () => sampleDrive);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 8.5 }));
      stubMethod(prisma.application, "findUnique", async () => null);

      let appliedStudentId = null;
      stubMethod(prisma.application, "create", async ({ data }) => {
        appliedStudentId = data.studentId;
        return { id: APP_ID, ...data, drive: sampleDrive };
      });

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({
          driveId: DRIVE_ID,
          studentId: OTHER_STUDENT_ID // Attacker tries to apply for another student
        });

      assert.equal(res.status, 201);
      assert.equal(appliedStudentId, STUDENT_ID);
    });

    it("rejects application when drive does not exist with 404 DRIVE_NOT_FOUND", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.placementDrive, "findUnique", async () => null);

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, "DRIVE_NOT_FOUND");
    });

    it("rejects application when deadline has passed with 400 DEADLINE_PASSED", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.placementDrive, "findUnique", async () => ({
        ...sampleDrive,
        id: DRIVE_EXPIRED_ID,
        deadline: pastDeadline
      }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_EXPIRED_ID });

      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "DEADLINE_PASSED");
    });

    it("rejects application when drive requires minimum CGPA and student CGPA is null with 400 CGPA_REQUIRED", async () => {
      const token = mockAuth("STUDENT", { cgpa: null });

      stubMethod(prisma.placementDrive, "findUnique", async () => sampleDrive);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: null }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "CGPA_REQUIRED");
    });

    it("rejects application when student CGPA is below drive's minCGPA with 400 INELIGIBLE_CGPA", async () => {
      const token = mockAuth("STUDENT", { cgpa: 6.5 }); // minCGPA is 7.0

      stubMethod(prisma.placementDrive, "findUnique", async () => sampleDrive);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 6.5 }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "INELIGIBLE_CGPA");
    });

    it("rejects duplicate application with 409 DUPLICATE_APPLICATION", async () => {
      const token = mockAuth("STUDENT", { cgpa: 8.5 });

      stubMethod(prisma.placementDrive, "findUnique", async () => sampleDrive);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 8.5 }));
      stubMethod(prisma.application, "findUnique", async () => ({
        id: "existing-app",
        studentId: STUDENT_ID,
        driveId: DRIVE_ID,
        status: "APPLIED"
      }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, "DUPLICATE_APPLICATION");
    });

    it("handles Prisma P2002 unique-constraint race error gracefully with 409 DUPLICATE_APPLICATION", async () => {
      const token = mockAuth("STUDENT", { cgpa: 8.5 });

      stubMethod(prisma.placementDrive, "findUnique", async () => sampleDrive);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 8.5 }));
      stubMethod(prisma.application, "findUnique", async () => null);

      stubMethod(prisma.application, "create", async () => {
        const p2002Error = new Error("Unique constraint failed");
        p2002Error.code = "P2002";
        throw p2002Error;
      });

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, "DUPLICATE_APPLICATION");
    });

    it("accepts non-UUID seeded drive IDs such as novatech-drive-id", async () => {
      const token = mockAuth("STUDENT", { cgpa: 8.5 });
      const seededDriveId = "novatech-drive-id";

      stubMethod(prisma.placementDrive, "findUnique", async () => ({
        ...sampleDrive,
        id: seededDriveId
      }));
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 8.5 }));
      stubMethod(prisma.application, "findUnique", async () => null);
      stubMethod(prisma.application, "create", async ({ data }) => ({
        id: "app-seeded-1",
        ...data,
        appliedAt: new Date()
      }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: seededDriveId });

      assert.equal(res.status, 201);
      assert.equal(res.body.data.driveId, seededDriveId);
    });
  });

  describe("POST /api/applications/:id/withdraw", () => {
    it("blocks withdrawal when drive is In Process and allowWithdrawalInProcess is false", async () => {
      const token = mockAuth("STUDENT");
      stubMethod(prisma.application, "findUnique", async () => ({
        id: "app-1",
        studentId: STUDENT_ID,
        status: "APPLIED",
        drive: { status: "In Process", allowWithdrawalInProcess: false }
      }));

      const res = await request(app)
        .post("/api/applications/app-1/withdraw")
        .set("Authorization", `Bearer ${token}`);

      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "WITHDRAWAL_NOT_ALLOWED");
    });

    it("allows withdrawal when allowWithdrawalInProcess is true", async () => {
      const token = mockAuth("STUDENT");
      stubMethod(prisma.application, "findUnique", async () => ({
        id: "app-1",
        studentId: STUDENT_ID,
        status: "APPLIED",
        drive: { status: "In Process", allowWithdrawalInProcess: true }
      }));
      stubMethod(prisma.application, "update", async ({ data }) => ({
        id: "app-1",
        studentId: STUDENT_ID,
        status: data.status
      }));

      const res = await request(app)
        .post("/api/applications/app-1/withdraw")
        .set("Authorization", `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.data.status, "WITHDRAWN");
    });
  });

  describe("GET /api/applications/me", () => {
    it("returns authenticated student's applications ordered by appliedAt desc", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.application, "findMany", async ({ where }) => {
        assert.equal(where.studentId, STUDENT_ID);
        return [
          {
            id: APP_ID,
            studentId: STUDENT_ID,
            driveId: DRIVE_ID,
            status: "APPLIED",
            currentStage: 0,
            appliedAt: new Date(),
            drive: sampleDrive
          }
        ];
      });

      const res = await request(app)
        .get("/api/applications/me")
        .set("Authorization", `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(Array.isArray(res.body.data), true);
      assert.equal(res.body.data.length, 1);
      assert.equal(res.body.data[0].id, APP_ID);
      assert.equal(res.body.data[0].drive.title, "Software Engineer");
    });

    it("forbids non-student users from accessing /api/applications/me with 403", async () => {
      const fpcToken = mockAuth("FPC");

      const res = await request(app)
        .get("/api/applications/me")
        .set("Authorization", `Bearer ${fpcToken}`);

      assert.equal(res.status, 403);
    });
  });

  describe("Draft drive filtering & null deadline handling", () => {
    it("excludes Draft drives when listing available drives via GET /api/applications/drives", async () => {
      const token = mockAuth("STUDENT");
      let observedWhere = null;

      stubMethod(prisma.placementDrive, "findMany", async ({ where }) => {
        observedWhere = where;
        return [sampleDrive];
      });

      const res = await request(app)
        .get("/api/applications/drives")
        .set("Authorization", `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.deepEqual(observedWhere.status, { not: "Draft" });
      assert.equal(res.body.data.length, 1);
    });

    it("rejects applying to a Draft drive with 400 DRIVE_NOT_OPEN", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.placementDrive, "findUnique", async () => ({
        ...sampleDrive,
        status: "Draft"
      }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "DRIVE_NOT_OPEN");
    });

    it("allows applying when drive deadline is null and status is Published", async () => {
      const token = mockAuth("STUDENT");
      const openDriveNoDeadline = { ...sampleDrive, status: "Published", deadline: null };

      stubMethod(prisma.placementDrive, "findUnique", async () => openDriveNoDeadline);
      stubMethod(prisma.student, "findUnique", async () => ({ id: STUDENT_ID, cgpa: 8.5 }));
      stubMethod(prisma.application, "findUnique", async () => null);
      stubMethod(prisma.application, "create", async ({ data }) => ({
        id: APP_ID,
        ...data,
        drive: openDriveNoDeadline
      }));

      const res = await request(app)
        .post("/api/applications")
        .set("Authorization", `Bearer ${token}`)
        .send({ driveId: DRIVE_ID });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
    });
  });
});
