process.env.NODE_ENV = "test";

const { describe, it, before, after } = require("node:test");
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
const { hashPassword } = require("../../src/utils/password");
const { signAccessToken } = require("../../src/utils/jwt");

describe(
  "Student Profile Sections (Skills, Languages & Subjects) PostgreSQL Integration Tests",
  { skip: !RUN_DB_TESTS ? "Set RUN_DB_INTEGRATION_TESTS=1 against disposable PostgreSQL" : false },
  () => {
    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    let college;
    let studentAUser;
    let studentA;
    let studentBUser;
    let studentB;
    let tokenA;
    let tokenB;

    before(async () => {
      const passwordHash = await hashPassword("StudentPass@123");

      college = await prisma.college.create({
        data: {
          name: `Test College Profile Sections ${suffix}`,
          code: `TCPS_${suffix}`,
          city: "Bengaluru",
          state: "Karnataka"
        }
      });

      studentAUser = await prisma.user.create({
        data: {
          email: `student.a.${suffix}@test-ps.edu`,
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: college.id
        }
      });

      studentA = await prisma.student.create({
        data: {
          userId: studentAUser.id,
          usn: `1CMPS${suffix.slice(-5)}A`,
          name: "Student Alpha",
          branch: "ISE",
          department: "ISE",
          collegeId: college.id
        }
      });

      studentBUser = await prisma.user.create({
        data: {
          email: `student.b.${suffix}@test-ps.edu`,
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: college.id
        }
      });

      studentB = await prisma.student.create({
        data: {
          userId: studentBUser.id,
          usn: `1CMPS${suffix.slice(-5)}B`,
          name: "Student Beta",
          branch: "CSE",
          department: "CSE",
          collegeId: college.id
        }
      });

      tokenA = signAccessToken({
        id: studentAUser.id,
        role: "STUDENT",
        collegeId: college.id,
        studentId: studentA.id
      });

      tokenB = signAccessToken({
        id: studentBUser.id,
        role: "STUDENT",
        collegeId: college.id,
        studentId: studentB.id
      });
    });

    after(async () => {
      await prisma.student.deleteMany({
        where: { id: { in: [studentA?.id, studentB?.id].filter(Boolean) } }
      });
      await prisma.user.deleteMany({
        where: { id: { in: [studentAUser?.id, studentBUser?.id].filter(Boolean) } }
      });
      if (college?.id) {
        await prisma.college.delete({ where: { id: college.id } }).catch(() => {});
      }
      await prisma.$disconnect();
    });

    it("persists Skills CRUD, preserves capitalization, enforces case-insensitive uniqueness, and isolates students", async () => {
      const createRes = await request(app)
        .post("/api/students/me/skills")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ skillName: "Node.js", proficiency: "Intermediate" });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.data.skillName, "Node.js");
      assert.equal(createRes.body.data.proficiency, "Intermediate");
      const skillId = createRes.body.data.id;

      // Case-insensitive duplicate blocked with 409
      const dupRes = await request(app)
        .post("/api/students/me/skills")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ skillName: "node.js", proficiency: "Beginner" });
      assert.equal(dupRes.status, 409);

      // Same skill allowed for Student B
      const bCreateRes = await request(app)
        .post("/api/students/me/skills")
        .set("Authorization", `Bearer ${tokenB}`)
        .send({ skillName: "node.js", proficiency: "Advanced" });
      assert.equal(bCreateRes.status, 201);

      // Student B cannot modify or delete Student A's skill (404)
      const crossPatch = await request(app)
        .patch(`/api/students/me/skills/${skillId}`)
        .set("Authorization", `Bearer ${tokenB}`)
        .send({ proficiency: "Hacked" });
      assert.equal(crossPatch.status, 404);

      const crossDelete = await request(app)
        .delete(`/api/students/me/skills/${skillId}`)
        .set("Authorization", `Bearer ${tokenB}`);
      assert.equal(crossDelete.status, 404);

      // Update and retrieve Student A's skill
      const patchRes = await request(app)
        .patch(`/api/students/me/skills/${skillId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ proficiency: "Advanced" });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.data.proficiency, "Advanced");

      const listRes = await request(app)
        .get("/api/students/me/skills")
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.data.length, 1);
      assert.equal(listRes.body.data[0].skillName, "Node.js");

      // Delete Student A's skill
      const delRes = await request(app)
        .delete(`/api/students/me/skills/${skillId}`)
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(delRes.status, 200);

      const afterDelList = await request(app)
        .get("/api/students/me/skills")
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(afterDelList.body.data.length, 0);
    });

    it("persists Languages CRUD and enforces case-insensitive uniqueness in PostgreSQL", async () => {
      const createRes = await request(app)
        .post("/api/students/me/languages")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ languageName: "English", proficiency: "Fluent" });

      assert.equal(createRes.status, 201);
      const langId = createRes.body.data.id;

      const dupRes = await request(app)
        .post("/api/students/me/languages")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ languageName: "ENGLISH", proficiency: "Native" });
      assert.equal(dupRes.status, 409);

      const patchRes = await request(app)
        .patch(`/api/students/me/languages/${langId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ proficiency: "Native" });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.data.proficiency, "Native");

      const listRes = await request(app)
        .get("/api/students/me/languages")
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.data.length, 1);

      const delRes = await request(app)
        .delete(`/api/students/me/languages/${langId}`)
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(delRes.status, 200);
    });

    it("persists Subjects CRUD (subjectName only) and enforces case-insensitive uniqueness", async () => {
      const createRes = await request(app)
        .post("/api/students/me/subjects")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ subjectName: "Database Management Systems" });

      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.data.subjectName, "Database Management Systems");
      assert.equal("associatedWith" in createRes.body.data, false);
      const subjectId = createRes.body.data.id;

      const dupRes = await request(app)
        .post("/api/students/me/subjects")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ subjectName: "database management systems" });
      assert.equal(dupRes.status, 409);

      const patchRes = await request(app)
        .patch(`/api/students/me/subjects/${subjectId}`)
        .set("Authorization", `Bearer ${tokenA}`)
        .send({ subjectName: "Operating Systems" });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.data.subjectName, "Operating Systems");

      const listRes = await request(app)
        .get("/api/students/me/subjects")
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.data.length, 1);

      const delRes = await request(app)
        .delete(`/api/students/me/subjects/${subjectId}`)
        .set("Authorization", `Bearer ${tokenA}`);
      assert.equal(delRes.status, 200);
    });

    it("enforces PostgreSQL functional lower-case unique indexes directly and ON DELETE CASCADE on Student deletion", async () => {
      const pwdHash = await hashPassword("CascadePass@123");
      const tempUser = await prisma.user.create({
        data: {
          email: `cascade.${suffix}@test-ps.edu`,
          password: pwdHash,
          passwordHash: pwdHash,
          role: "STUDENT",
          isActive: true,
          collegeId: college.id
        }
      });

      const tempStudent = await prisma.student.create({
        data: {
          userId: tempUser.id,
          usn: `1CMCS${suffix.slice(-5)}`,
          name: "Cascade Student",
          branch: "ISE",
          collegeId: college.id
        }
      });

      const skill = await prisma.studentSkill.create({
        data: { studentId: tempStudent.id, skillName: "Python", proficiency: "Advanced" }
      });
      const lang = await prisma.studentLanguage.create({
        data: { studentId: tempStudent.id, languageName: "Kannada", proficiency: "Native" }
      });
      const subj = await prisma.studentSubject.create({
        data: { studentId: tempStudent.id, subjectName: "Computer Networks" }
      });

      // Verify raw DB case-insensitive unique index blocks duplicate even bypassing service pre-check
      await assert.rejects(
        () =>
          prisma.studentSkill.create({
            data: { studentId: tempStudent.id, skillName: "python", proficiency: "Basic" }
          }),
        (err) => err.code === "P2002"
      );

      // Delete parent Student and verify child rows cascade delete
      await prisma.student.delete({ where: { id: tempStudent.id } });
      await prisma.user.delete({ where: { id: tempUser.id } });

      const [remainingSkill, remainingLang, remainingSubj] = await Promise.all([
        prisma.studentSkill.findUnique({ where: { id: skill.id } }),
        prisma.studentLanguage.findUnique({ where: { id: lang.id } }),
        prisma.studentSubject.findUnique({ where: { id: subj.id } })
      ]);

      assert.equal(remainingSkill, null);
      assert.equal(remainingLang, null);
      assert.equal(remainingSubj, null);
    });
  }
);
