const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const app = require("../../src/app");
const prisma = require("../../src/config/prisma");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const COMPANY_ID = "99999999-9999-4999-8999-999999999999";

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

function mockAuth(role = "STUDENT") {
  stubMethod(prisma.user, "findUnique", async () => ({
    id: STUDENT_USER_ID,
    email: "student@cmrit.ac.in",
    role,
    isActive: true,
    collegeId: COLLEGE_ID,
    student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
  }));

  return signAccessToken({
    id: STUDENT_USER_ID,
    role,
    collegeId: COLLEGE_ID,
    studentId: STUDENT_ID
  });
}

describe("Companies, Placements & Health Modules", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Companies API", () => {
    it("rejects unauthenticated requests to /api/companies with 401", async () => {
      const res = await request(app).get("/api/companies");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("returns list of companies with standardized envelope for authenticated user", async () => {
      const token = mockAuth();

      stubMethod(prisma.company, "findMany", async () => [
        {
          id: COMPANY_ID,
          name: "Acme Corp",
          website: "https://acme.example.com",
          location: "Bengaluru",
          drives: []
        }
      ]);

      const res = await request(app)
        .get("/api/companies")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(Array.isArray(res.body.data), true);
      assert.strictEqual(res.body.data.length, 1);
      assert.strictEqual(res.body.data[0].name, "Acme Corp");
    });

    it("returns company by ID for authenticated user", async () => {
      const token = mockAuth();

      stubMethod(prisma.company, "findUnique", async () => ({
        id: COMPANY_ID,
        name: "Acme Corp",
        website: "https://acme.example.com",
        location: "Bengaluru",
        drives: []
      }));

      const res = await request(app)
        .get(`/api/companies/${COMPANY_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.id, COMPANY_ID);
    });

    it("returns 404 when company does not exist", async () => {
      const token = mockAuth();

      stubMethod(prisma.company, "findUnique", async () => null);

      const res = await request(app)
        .get(`/api/companies/${COMPANY_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "COMPANY_NOT_FOUND");
    });
  });

  describe("Placements API", () => {
    it("rejects unauthenticated requests to /api/placements/stats with 401", async () => {
      const res = await request(app).get("/api/placements/stats");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("returns calculated placement statistics for authenticated user", async () => {
      const token = mockAuth();

      stubMethod(prisma.student, "count", async () => 100);
      stubMethod(prisma.application, "findMany", async (args) => {
        if (args.distinct) {
          return [{ studentId: "s1" }, { studentId: "s2" }];
        }
        return [
          { drive: { packageLPA: 12.5 } },
          { drive: { packageLPA: 8.5 } }
        ];
      });
      stubMethod(prisma.company, "count", async () => 10);

      const res = await request(app)
        .get("/api/placements/stats")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.totalStudents, 100);
      assert.strictEqual(res.body.data.placedStudents, 2);
      assert.strictEqual(res.body.data.placementPercentage, 2);
      assert.strictEqual(res.body.data.totalCompanies, 10);
      assert.strictEqual(res.body.data.highestPackage, 12.5);
      assert.strictEqual(res.body.data.averagePackage, 10.5);
    });

    it("allows authenticated STUDENT to read /api/placements/cycles", async () => {
      const token = mockAuth("STUDENT");
      stubMethod(prisma.placementCycle, "findMany", async () => []);

      const res = await request(app)
        .get("/api/placements/cycles")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert(Array.isArray(res.body));
    });
  });

  describe("Authorization Hardening (Jobs & Coordinator Placement Endpoints)", () => {
    it("rejects unauthenticated requests to /api/jobs/extract-pdf and /api/jobs with 401", async () => {
      const extractRes = await request(app).post("/api/jobs/extract-pdf");
      assert.strictEqual(extractRes.status, 401);

      const createRes = await request(app).post("/api/jobs").send({});
      assert.strictEqual(createRes.status, 401);
    });

    it("forbids STUDENT role from /api/jobs/extract-pdf and /api/jobs with 403", async () => {
      const token = mockAuth("STUDENT");

      const extractRes = await request(app)
        .post("/api/jobs/extract-pdf")
        .set("Authorization", `Bearer ${token}`);
      assert.strictEqual(extractRes.status, 403);
      assert.strictEqual(extractRes.body.error.code, "INSUFFICIENT_ROLE");

      const createRes = await request(app)
        .post("/api/jobs")
        .set("Authorization", `Bearer ${token}`)
        .send({});
      assert.strictEqual(createRes.status, 403);
      assert.strictEqual(createRes.body.error.code, "INSUFFICIENT_ROLE");
    });

    it("allows FPC and ADMIN past auth/role guards on /api/jobs/extract-pdf", async () => {
      for (const role of ["FPC", "ADMIN"]) {
        const token = mockAuth(role);
        const res = await request(app)
          .post("/api/jobs/extract-pdf")
          .set("Authorization", `Bearer ${token}`);
        assert.strictEqual(res.status, 400);
      }
    });

    it("rejects unauthenticated and STUDENT requests to coordinator-only placement endpoints", async () => {
      const unauthCycle = await request(app).post("/api/placements/cycles").send({});
      assert.strictEqual(unauthCycle.status, 401);

      const unauthStudents = await request(app).get("/api/placements/cycles/2026-27/students");
      assert.strictEqual(unauthStudents.status, 401);

      const studentToken = mockAuth("STUDENT");
      const studentCycle = await request(app)
        .post("/api/placements/cycles")
        .set("Authorization", `Bearer ${studentToken}`)
        .send({});
      assert.strictEqual(studentCycle.status, 403);
      assert.strictEqual(studentCycle.body.error.code, "INSUFFICIENT_ROLE");

      const studentList = await request(app)
        .get("/api/placements/cycles/2026-27/students")
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(studentList.status, 403);
      assert.strictEqual(studentList.body.error.code, "INSUFFICIENT_ROLE");
    });

    it("allows FPC and ADMIN to access coordinator-only placement endpoints", async () => {
      for (const role of ["FPC", "ADMIN"]) {
        const token = mockAuth(role);
        stubMethod(prisma.placementCycle, "findFirst", async () => ({
          id: "cycle-1",
          title: "2026-27",
          slug: "2026-27",
          startDate: new Date("2026-06-01"),
          endDate: new Date("2027-05-31"),
          isCurrent: true
        }));
        stubMethod(prisma.studentPlacementCycle, "findMany", async () => []);

        const res = await request(app)
          .get("/api/placements/cycles/2026-27/students")
          .set("Authorization", `Bearer ${token}`);
        assert.strictEqual(res.status, 200);
      }
    });

    it("scopes /api/placements/cycles/:identifier/students to FPC's collegeId while ADMIN sees all", async () => {
      const COLLEGE_B_ID = "22222222-2222-4222-8222-222222222222";
      const fpcToken = mockAuth("FPC");

      stubMethod(prisma.placementCycle, "findFirst", async () => ({
        id: "cycle-1",
        title: "2026-27",
        slug: "2026-27",
        startDate: new Date("2026-06-01"),
        endDate: new Date("2027-05-31"),
        isCurrent: true
      }));

      let observedWhere = null;
      stubMethod(prisma.studentPlacementCycle, "findMany", async (args) => {
        observedWhere = args?.where || null;
        if (observedWhere?.student?.collegeId === COLLEGE_ID) {
          return [
            {
              student: {
                id: STUDENT_ID,
                usn: "1CR23IS001",
                name: "College A Student",
                department: "ISE",
                course: "B.E.",
                branch: "ISE",
                batch: 2027,
                cgpa: 8.5,
                hasBacklogs: false,
                offers: [],
                applications: []
              }
            }
          ];
        }
        return [
          {
            student: {
              id: STUDENT_ID,
              usn: "1CR23IS001",
              name: "College A Student",
              department: "ISE",
              course: "B.E.",
              branch: "ISE",
              batch: 2027,
              cgpa: 8.5,
              hasBacklogs: false,
              offers: [],
              applications: []
            }
          },
          {
            student: {
              id: "student-b",
              usn: "1CR23CS002",
              name: "College B Student",
              department: "CSE",
              course: "B.E.",
              branch: "CSE",
              batch: 2027,
              cgpa: 9.0,
              hasBacklogs: false,
              offers: [],
              applications: []
            }
          }
        ];
      });

      const fpcRes = await request(app)
        .get("/api/placements/cycles/2026-27/students")
        .set("Authorization", `Bearer ${fpcToken}`);
      assert.strictEqual(fpcRes.status, 200);
      assert.deepStrictEqual(observedWhere, {
        cycleId: "cycle-1",
        student: { collegeId: COLLEGE_ID }
      });
      assert.strictEqual(fpcRes.body.students.length, 1);
      assert.strictEqual(fpcRes.body.students[0].name, "College A Student");
      assert.notStrictEqual(observedWhere?.student?.collegeId, COLLEGE_B_ID);

      restoreStubs();
      const adminToken = mockAuth("ADMIN");
      stubMethod(prisma.placementCycle, "findFirst", async () => ({
        id: "cycle-1",
        title: "2026-27",
        slug: "2026-27",
        startDate: new Date("2026-06-01"),
        endDate: new Date("2027-05-31"),
        isCurrent: true
      }));
      stubMethod(prisma.studentPlacementCycle, "findMany", async (args) => {
        observedWhere = args?.where || null;
        return [
          {
            student: {
              id: STUDENT_ID,
              usn: "1CR23IS001",
              name: "College A Student",
              department: "ISE",
              course: "B.E.",
              branch: "ISE",
              batch: 2027,
              cgpa: 8.5,
              hasBacklogs: false,
              offers: [],
              applications: []
            }
          },
          {
            student: {
              id: "student-b",
              usn: "1CR23CS002",
              name: "College B Student",
              department: "CSE",
              course: "B.E.",
              branch: "CSE",
              batch: 2027,
              cgpa: 9.0,
              hasBacklogs: false,
              offers: [],
              applications: []
            }
          }
        ];
      });

      const adminRes = await request(app)
        .get("/api/placements/cycles/2026-27/students")
        .set("Authorization", `Bearer ${adminToken}`);
      assert.strictEqual(adminRes.status, 200);
      assert.deepStrictEqual(observedWhere, { cycleId: "cycle-1" });
      assert.strictEqual(adminRes.body.students.length, 2);
    });

    it("returns college-scoped applicants, eligible notAppliedStudents, and independent totalEligible for FPC", async () => {
      const fpcToken = mockAuth("FPC");
      let observedStudentWhere = null;

      stubMethod(prisma.placementDrive, "findUnique", async () => ({
        id: "drive-1",
        title: "Software Engineer",
        status: "Published",
        minCGPA: 7.5,
        tenthPercentage: 75,
        twelfthPercentage: 75,
        allowedBacklogs: 0,
        eligibleBatch: "2027",
        applicableCourses: ["Computer Science", "Information Science"],
        company: { id: "comp-1", name: "Acme", logoInitials: "AC", logoColor: "#000", description: "Tech" },
        cycle: { id: "cycle-1", title: "2026-27", slug: "2026-27" },
        attachments: [],
        stages: [],
        offers: [],
        applications: [
          {
            id: "app-1",
            studentId: "stu-1",
            status: "APPLIED",
            appliedAt: new Date("2026-12-01T00:00:00Z"),
            student: {
              id: "stu-1",
              name: "Applied Eligible",
              usn: "1CR23CS001",
              branch: "Computer Science",
              batch: 2027,
              cgpa: 8.6,
              collegeId: COLLEGE_ID
            }
          },
          {
            id: "app-other-college",
            studentId: "stu-other",
            status: "APPLIED",
            appliedAt: new Date("2026-12-01T00:00:00Z"),
            student: {
              id: "stu-other",
              name: "Other College Applicant",
              usn: "1XX23CS999",
              branch: "Computer Science",
              batch: 2027,
              cgpa: 9.1,
              collegeId: "22222222-2222-4222-8222-222222222222"
            }
          }
        ]
      }));

      stubMethod(prisma.student, "findMany", async ({ where }) => {
        observedStudentWhere = where;
        return [
          {
            id: "stu-1",
            name: "Applied Eligible",
            usn: "1CR23CS001",
            branch: "Computer Science",
            batch: 2027,
            cgpa: 8.6,
            tenthPercentage: 88,
            twelfthPercentage: 85,
            hasBacklogs: false,
            collegeId: COLLEGE_ID
          },
          {
            id: "stu-2",
            name: "Eligible Not Applied",
            usn: "1CR23IS002",
            branch: "Information Science",
            batch: 2027,
            cgpa: 8.1,
            tenthPercentage: 80,
            twelfthPercentage: 80,
            hasBacklogs: false,
            collegeId: COLLEGE_ID
          },
          {
            id: "stu-3",
            name: "Wrong Branch",
            usn: "1CR23EC003",
            branch: "Electronics",
            batch: 2027,
            cgpa: 9.0,
            tenthPercentage: 90,
            twelfthPercentage: 90,
            hasBacklogs: false,
            collegeId: COLLEGE_ID
          },
          {
            id: "stu-4",
            name: "Wrong Batch",
            usn: "1CR22CS004",
            branch: "Computer Science",
            batch: 2026,
            cgpa: 9.0,
            tenthPercentage: 90,
            twelfthPercentage: 90,
            hasBacklogs: false,
            collegeId: COLLEGE_ID
          },
          {
            id: "stu-5",
            name: "Has Backlog",
            usn: "1CR23CS005",
            branch: "Computer Science",
            batch: 2027,
            cgpa: 8.5,
            tenthPercentage: 85,
            twelfthPercentage: 85,
            hasBacklogs: true,
            collegeId: COLLEGE_ID
          }
        ];
      });

      const res = await request(app)
        .get("/api/placements/drives/drive-1")
        .set("Authorization", `Bearer ${fpcToken}`);

      assert.strictEqual(res.status, 200);
      assert.deepStrictEqual(observedStudentWhere, { collegeId: COLLEGE_ID });
      assert.strictEqual(res.body.applicants.length, 1);
      assert.strictEqual(res.body.applicants[0].studentId, "stu-1");
      assert.strictEqual(res.body.notAppliedStudents.length, 1);
      assert.strictEqual(res.body.notAppliedStudents[0].studentId, "stu-2");
      assert.strictEqual(res.body.applicationStats.totalApplied, 1);
      assert.strictEqual(res.body.applicationStats.totalNotApplied, 1);
      assert.strictEqual(res.body.applicationStats.totalEligible, 2);
    });

    it("allows ADMIN cross-college drive applicant reporting while omitting applicant lists for STUDENT", async () => {
      const adminToken = mockAuth("ADMIN");
      let adminStudentWhere = null;

      const baseDrive = {
        id: "drive-1",
        title: "Software Engineer",
        status: "Published",
        minCGPA: 7.0,
        tenthPercentage: null,
        twelfthPercentage: null,
        allowedBacklogs: null,
        eligibleBatch: null,
        applicableCourses: [],
        company: { id: "comp-1", name: "Acme", logoInitials: "AC", logoColor: "#000", description: "Tech" },
        cycle: { id: "cycle-1", title: "2026-27", slug: "2026-27" },
        attachments: [],
        stages: [],
        offers: [],
        applications: []
      };

      stubMethod(prisma.placementDrive, "findUnique", async () => baseDrive);
      stubMethod(prisma.student, "findMany", async ({ where }) => {
        adminStudentWhere = where;
        return [
          {
            id: "stu-a",
            name: "Cross College Student",
            usn: "1CR23CS010",
            branch: "CSE",
            batch: 2027,
            cgpa: 8.0,
            tenthPercentage: 80,
            twelfthPercentage: 80,
            hasBacklogs: false,
            collegeId: "22222222-2222-4222-8222-222222222222"
          }
        ];
      });

      const adminRes = await request(app)
        .get("/api/placements/drives/drive-1")
        .set("Authorization", `Bearer ${adminToken}`);

      assert.strictEqual(adminRes.status, 200);
      assert.deepStrictEqual(adminStudentWhere, {});
      assert.strictEqual(adminRes.body.notAppliedStudents.length, 1);
      assert.strictEqual(adminRes.body.applicationStats.totalEligible, 1);

      restoreStubs();

      const studentToken = mockAuth("STUDENT");
      stubMethod(prisma.placementDrive, "findUnique", async () => baseDrive);

      const studentRes = await request(app)
        .get("/api/placements/drives/drive-1")
        .set("Authorization", `Bearer ${studentToken}`);

      assert.strictEqual(studentRes.status, 200);
      assert.strictEqual(studentRes.body.applicants, undefined);
      assert.strictEqual(studentRes.body.notAppliedStudents, undefined);
    });
  });

  describe("Health API", () => {
    it("returns healthy status on /health without authentication", async () => {
      stubMethod(prisma, "$queryRaw", async () => [{ "?column?": 1 }]);

      const res = await request(app).get("/health");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.database, "connected");
    });

    it("returns healthy status on /api/health", async () => {
      const res = await request(app).get("/api/health");
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.status, "OK");
    });
  });
});
