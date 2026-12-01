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
const ADMIN_USER_ID = "66666666-6666-4666-8666-666666666666";

const ITEM_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ITEM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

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

function mockAuth(role = "STUDENT", { studentId = STUDENT_ID } = {}) {
  const isStudent = role === "STUDENT";
  const userId = isStudent
    ? STUDENT_USER_ID
    : role === "ADMIN"
      ? ADMIN_USER_ID
      : FPC_USER_ID;

  stubMethod(prisma.user, "findUnique", async ({ where }) => {
    if (where.id === userId) {
      return {
        id: userId,
        email: `${role.toLowerCase()}@cmrit.ac.in`,
        role,
        isActive: true,
        collegeId: COLLEGE_ID,
        student: isStudent ? { id: studentId, collegeId: COLLEGE_ID } : null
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

const SECTION_CASES = [
  {
    name: "Technical Skills",
    basePath: "/api/students/me/skills",
    model: "studentSkill",
    nameField: "skillName",
    hasProficiency: true,
    notFoundCode: "SKILL_NOT_FOUND",
    duplicateCode: "DUPLICATE_SKILL",
    validCreate: { skillName: "  Node.js  ", proficiency: "Intermediate" },
    expectedName: "Node.js",
    validUpdate: { proficiency: "Expert" },
    duplicatePayload: { skillName: "node.js", proficiency: "Beginner" }
  },
  {
    name: "Languages",
    basePath: "/api/students/me/languages",
    model: "studentLanguage",
    nameField: "languageName",
    hasProficiency: true,
    notFoundCode: "LANGUAGE_NOT_FOUND",
    duplicateCode: "DUPLICATE_LANGUAGE",
    validCreate: { languageName: "English", proficiency: "Fluent" },
    expectedName: "English",
    validUpdate: { proficiency: "Native" },
    duplicatePayload: { languageName: "ENGLISH", proficiency: "Basic" }
  },
  {
    name: "Subjects",
    basePath: "/api/students/me/subjects",
    model: "studentSubject",
    nameField: "subjectName",
    hasProficiency: false,
    notFoundCode: "SUBJECT_NOT_FOUND",
    duplicateCode: "DUPLICATE_SUBJECT",
    validCreate: { subjectName: "Database   Management Systems" },
    expectedName: "Database Management Systems",
    validUpdate: { subjectName: "Operating Systems" },
    duplicatePayload: { subjectName: "database management systems" }
  }
];

describe("Student Profile Sections APIs (Skills, Languages & Subjects)", () => {
  afterEach(() => {
    restoreStubs();
  });

  for (const section of SECTION_CASES) {
    describe(`${section.name} (${section.basePath})`, () => {
      it("rejects unauthenticated access across all 4 CRUD endpoints with 401", async () => {
        const [getRes, postRes, patchRes, delRes] = await Promise.all([
          request(app).get(section.basePath),
          request(app).post(section.basePath).send(section.validCreate),
          request(app).patch(`${section.basePath}/${ITEM_ID}`).send(section.validUpdate),
          request(app).delete(`${section.basePath}/${ITEM_ID}`)
        ]);

        assert.equal(getRes.status, 401);
        assert.equal(postRes.status, 401);
        assert.equal(patchRes.status, 401);
        assert.equal(delRes.status, 401);
      });

      it("rejects unauthorized roles (FPC and ADMIN) with 403 INSUFFICIENT_ROLE", async () => {
        for (const role of ["FPC", "ADMIN"]) {
          const token = mockAuth(role);

          const [getRes, postRes, patchRes, delRes] = await Promise.all([
            request(app).get(section.basePath).set("Authorization", `Bearer ${token}`),
            request(app)
              .post(section.basePath)
              .set("Authorization", `Bearer ${token}`)
              .send(section.validCreate),
            request(app)
              .patch(`${section.basePath}/${ITEM_ID}`)
              .set("Authorization", `Bearer ${token}`)
              .send(section.validUpdate),
            request(app)
              .delete(`${section.basePath}/${ITEM_ID}`)
              .set("Authorization", `Bearer ${token}`)
          ]);

          assert.equal(getRes.status, 403);
          assert.equal(getRes.body.error.code, "INSUFFICIENT_ROLE");
          assert.equal(postRes.status, 403);
          assert.equal(patchRes.status, 403);
          assert.equal(delRes.status, 403);
          restoreStubs();
        }
      });

      it("creates an item deriving studentId exclusively from req.user.studentId and preserving casing", async () => {
        const token = mockAuth("STUDENT");
        let capturedFindWhere = null;
        let capturedCreateData = null;

        stubMethod(prisma[section.model], "findFirst", async ({ where }) => {
          capturedFindWhere = where;
          return null;
        });

        stubMethod(prisma[section.model], "create", async ({ data }) => {
          capturedCreateData = data;
          return {
            id: ITEM_ID,
            ...data,
            createdAt: new Date("2026-11-28T03:00:00.000Z"),
            updatedAt: new Date("2026-11-28T03:00:00.000Z")
          };
        });

        const res = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send(section.validCreate);

        assert.equal(res.status, 201);
        assert.equal(res.body.success, true);
        assert.equal(capturedFindWhere.studentId, STUDENT_ID);
        assert.equal(capturedFindWhere[section.nameField].mode, "insensitive");
        assert.equal(capturedCreateData.studentId, STUDENT_ID);
        assert.equal(res.body.data[section.nameField], section.expectedName);
      });

      it("retrieves only the authenticated student's items", async () => {
        const token = mockAuth("STUDENT");
        let capturedWhere = null;

        stubMethod(prisma[section.model], "findMany", async ({ where }) => {
          capturedWhere = where;
          return [
            {
              id: ITEM_ID,
              studentId: STUDENT_ID,
              [section.nameField]: section.expectedName,
              ...(section.hasProficiency ? { proficiency: section.validCreate.proficiency } : {})
            }
          ];
        });

        const res = await request(app)
          .get(section.basePath)
          .set("Authorization", `Bearer ${token}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.success, true);
        assert.equal(capturedWhere.studentId, STUDENT_ID);
        assert.equal(res.body.data.length, 1);
        assert.equal(res.body.data[0][section.nameField], section.expectedName);
      });

      it("updates an owned item and allows updating capitalization of the same record", async () => {
        const token = mockAuth("STUDENT");
        const existingRecord = {
          id: ITEM_ID,
          studentId: STUDENT_ID,
          [section.nameField]: section.expectedName,
          ...(section.hasProficiency ? { proficiency: section.validCreate.proficiency } : {})
        };

        stubMethod(prisma[section.model], "findUnique", async () => existingRecord);
        stubMethod(prisma[section.model], "findFirst", async ({ where }) => {
          assert.equal(where.id.not, ITEM_ID);
          return null;
        });
        stubMethod(prisma[section.model], "update", async ({ data }) => ({
          ...existingRecord,
          ...data
        }));

        const res = await request(app)
          .patch(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(section.validUpdate);

        assert.equal(res.status, 200);
        assert.equal(res.body.success, true);
        for (const [k, v] of Object.entries(section.validUpdate)) {
          assert.equal(res.body.data[k], v);
        }
      });

      it("deletes an owned item", async () => {
        const token = mockAuth("STUDENT");
        let deletedWhere = null;

        stubMethod(prisma[section.model], "findUnique", async () => ({
          id: ITEM_ID,
          studentId: STUDENT_ID
        }));
        stubMethod(prisma[section.model], "delete", async ({ where }) => {
          deletedWhere = where;
          return { id: ITEM_ID };
        });

        const res = await request(app)
          .delete(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`);

        assert.equal(res.status, 200);
        assert.equal(res.body.success, true);
        assert.equal(deletedWhere.id, ITEM_ID);
        assert.equal(res.body.data.id, ITEM_ID);
      });

      it("rejects missing required fields, empty strings, and invalid input types with 400", async () => {
        const token = mockAuth("STUDENT");

        const missingRes = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send({});
        assert.equal(missingRes.status, 400);
        assert.equal(missingRes.body.error.code, "VALIDATION_ERROR");

        const emptyNameRes = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send({
            ...section.validCreate,
            [section.nameField]: "   "
          });
        assert.equal(emptyNameRes.status, 400);

        const wrongTypeRes = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send({
            ...section.validCreate,
            [section.nameField]: 12345
          });
        assert.equal(wrongTypeRes.status, 400);

        const emptyPatchRes = await request(app)
          .patch(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send({});
        assert.equal(emptyPatchRes.status, 400);
      });

      if (section.hasProficiency) {
        it("rejects empty, non-string, or excessively long proficiency values with 400", async () => {
          const token = mockAuth("STUDENT");

          const emptyProf = await request(app)
            .post(section.basePath)
            .set("Authorization", `Bearer ${token}`)
            .send({ ...section.validCreate, proficiency: "   " });
          assert.equal(emptyProf.status, 400);

          const numberProf = await request(app)
            .post(section.basePath)
            .set("Authorization", `Bearer ${token}`)
            .send({ ...section.validCreate, proficiency: 5 });
          assert.equal(numberProf.status, 400);

          const longProf = await request(app)
            .post(section.basePath)
            .set("Authorization", `Bearer ${token}`)
            .send({ ...section.validCreate, proficiency: "X".repeat(51) });
          assert.equal(longProf.status, 400);
        });
      } else {
        it("rejects unexpected associatedWith or proficiency fields on Subjects with 400", async () => {
          const token = mockAuth("STUDENT");

          const resWithAssoc = await request(app)
            .post(section.basePath)
            .set("Authorization", `Bearer ${token}`)
            .send({ subjectName: "Algorithms", associatedWith: "Semester 5" });
          assert.equal(resWithAssoc.status, 400);
          assert.equal(resWithAssoc.body.error.code, "VALIDATION_ERROR");

          const resWithProf = await request(app)
            .post(section.basePath)
            .set("Authorization", `Bearer ${token}`)
            .send({ subjectName: "Algorithms", proficiency: "Advanced" });
          assert.equal(resWithProf.status, 400);
        });
      }

      it("rejects studentId spoofing attempts on POST and PATCH with 400", async () => {
        const token = mockAuth("STUDENT");

        const postSpoof = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send({ ...section.validCreate, studentId: OTHER_STUDENT_ID });
        assert.equal(postSpoof.status, 400);

        const patchSpoof = await request(app)
          .patch(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send({ ...section.validUpdate, studentId: OTHER_STUDENT_ID });
        assert.equal(patchSpoof.status, 400);
      });

      it("rejects case-insensitive duplicate creation and P2002 race conflicts with 409", async () => {
        const token = mockAuth("STUDENT");

        stubMethod(prisma[section.model], "findFirst", async () => ({ id: ITEM_ID }));

        const dupRes = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send(section.duplicatePayload);

        assert.equal(dupRes.status, 409);
        assert.equal(dupRes.body.error.code, section.duplicateCode);

        // Also verify DB P2002 race condition handling
        stubMethod(prisma[section.model], "findFirst", async () => null);
        stubMethod(prisma[section.model], "create", async () => {
          const err = new Error("Unique constraint failed");
          err.code = "P2002";
          throw err;
        });

        const raceRes = await request(app)
          .post(section.basePath)
          .set("Authorization", `Bearer ${token}`)
          .send(section.validCreate);

        assert.equal(raceRes.status, 409);
        assert.equal(raceRes.body.error.code, section.duplicateCode);
      });

      it("rejects duplicate rename on PATCH with 409", async () => {
        const token = mockAuth("STUDENT");

        stubMethod(prisma[section.model], "findUnique", async () => ({
          id: ITEM_ID,
          studentId: STUDENT_ID,
          [section.nameField]: "Java"
        }));
        stubMethod(prisma[section.model], "findFirst", async () => ({ id: OTHER_ITEM_ID }));

        const res = await request(app)
          .patch(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(section.duplicatePayload);

        assert.equal(res.status, 409);
        assert.equal(res.body.error.code, section.duplicateCode);
      });

      it("rejects invalid UUID params with 400 and nonexistent records with 404", async () => {
        const token = mockAuth("STUDENT");

        const badPatchUuid = await request(app)
          .patch(`${section.basePath}/not-a-uuid`)
          .set("Authorization", `Bearer ${token}`)
          .send(section.validUpdate);
        assert.equal(badPatchUuid.status, 400);

        const badDelUuid = await request(app)
          .delete(`${section.basePath}/not-a-uuid`)
          .set("Authorization", `Bearer ${token}`);
        assert.equal(badDelUuid.status, 400);

        stubMethod(prisma[section.model], "findUnique", async () => null);

        const missingPatch = await request(app)
          .patch(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(section.validUpdate);
        assert.equal(missingPatch.status, 404);
        assert.equal(missingPatch.body.error.code, section.notFoundCode);

        const missingDel = await request(app)
          .delete(`${section.basePath}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`);
        assert.equal(missingDel.status, 404);
        assert.equal(missingDel.body.error.code, section.notFoundCode);
      });

      it("returns 404 when a student attempts to update or delete another student's record", async () => {
        const token = mockAuth("STUDENT", { studentId: STUDENT_ID });

        stubMethod(prisma[section.model], "findUnique", async () => ({
          id: OTHER_ITEM_ID,
          studentId: OTHER_STUDENT_ID,
          [section.nameField]: section.expectedName
        }));

        const crossPatch = await request(app)
          .patch(`${section.basePath}/${OTHER_ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(section.validUpdate);
        assert.equal(crossPatch.status, 404);
        assert.equal(crossPatch.body.error.code, section.notFoundCode);

        const crossDel = await request(app)
          .delete(`${section.basePath}/${OTHER_ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`);
        assert.equal(crossDel.status, 404);
        assert.equal(crossDel.body.error.code, section.notFoundCode);
      });
    });
  }

  describe("Mounted Root Endpoints (/api/work-experience, /api/skills, /api/languages, /api/subjects)", () => {
    it("mounts GET endpoints for all four modules and rejects unauthenticated requests with 401", async () => {
      for (const path of [
        "/api/work-experience",
        "/api/skills",
        "/api/languages",
        "/api/subjects"
      ]) {
        const unauthRes = await request(app).get(path);
        assert.equal(unauthRes.status, 401);
      }

      const token = mockAuth("STUDENT", { studentId: STUDENT_ID });
      stubMethod(prisma.workExperience, "findMany", async () => []);
      stubMethod(prisma.studentSkill, "findMany", async () => []);
      stubMethod(prisma.studentLanguage, "findMany", async () => []);
      stubMethod(prisma.studentSubject, "findMany", async () => []);

      for (const path of [
        "/api/work-experience",
        "/api/skills",
        "/api/languages",
        "/api/subjects"
      ]) {
        const authRes = await request(app)
          .get(path)
          .set("Authorization", `Bearer ${token}`);
        assert.equal(authRes.status, 200);
        assert.equal(authRes.body.success, true);
      }
    });

    it("supports both PUT and PATCH updates and enforces ownership on mounted /api/skills, /api/languages, /api/subjects", async () => {
      const token = mockAuth("STUDENT", { studentId: STUDENT_ID });
      const mountedSections = [
        { path: "/api/skills", model: "studentSkill", update: { proficiency: "Expert" }, expected: { proficiency: "Expert" } },
        { path: "/api/languages", model: "studentLanguage", update: { proficiency: "Native" }, expected: { proficiency: "Native" } },
        { path: "/api/subjects", model: "studentSubject", update: { subjectName: "Distributed Systems" }, expected: { subjectName: "Distributed Systems" } }
      ];

      for (const sec of mountedSections) {
        stubMethod(prisma[sec.model], "findUnique", async ({ where }) => ({
          id: where.id,
          studentId: where.id === OTHER_ITEM_ID ? OTHER_STUDENT_ID : STUDENT_ID
        }));
        stubMethod(prisma[sec.model], "findFirst", async () => null);
        stubMethod(prisma[sec.model], "update", async ({ where, data }) => ({
          id: where.id,
          studentId: STUDENT_ID,
          ...data
        }));

        const putRes = await request(app)
          .put(`${sec.path}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(sec.update);
        assert.equal(putRes.status, 200);
        assert.deepEqual(
          Object.fromEntries(Object.keys(sec.expected).map((k) => [k, putRes.body.data[k]])),
          sec.expected
        );

        const patchRes = await request(app)
          .patch(`${sec.path}/${ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(sec.update);
        assert.equal(patchRes.status, 200);
        assert.deepEqual(
          Object.fromEntries(Object.keys(sec.expected).map((k) => [k, patchRes.body.data[k]])),
          sec.expected
        );

        const crossPutRes = await request(app)
          .put(`${sec.path}/${OTHER_ITEM_ID}`)
          .set("Authorization", `Bearer ${token}`)
          .send(sec.update);
        assert.equal(crossPutRes.status, 404);
      }
    });

    it("fails closed in workExperienceService when studentId is missing on getById, update, or delete", async () => {
      const workExperienceService = require("../../src/modules/work-experience/work-experience.service");

      await assert.rejects(
        () => workExperienceService.getWorkExperienceById(ITEM_ID, null),
        (err) => err.code === "STUDENT_PROFILE_MISSING" && err.statusCode === 404
      );
      await assert.rejects(
        () => workExperienceService.updateWorkExperience(ITEM_ID, undefined, { jobTitle: "Intern" }),
        (err) => err.code === "STUDENT_PROFILE_MISSING" && err.statusCode === 404
      );
      await assert.rejects(
        () => workExperienceService.deleteWorkExperience(ITEM_ID, ""),
        (err) => err.code === "STUDENT_PROFILE_MISSING" && err.statusCode === 404
      );
    });
  });
});
