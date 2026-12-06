const { describe, it, afterEach, before } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const {
  normalizeDocumentType,
  isValidServerDocumentUrl,
  parseFileSize,
  normalizeDocumentInput,
  normalizeDocumentUpdateInput,
  formatDocumentResponse,
  validateCreateDocument,
  validateUpdateDocument,
  VALID_DOCUMENT_TYPES
} = require("../../src/modules/documents/document.validation");

const documentService = require("../../src/modules/documents/document.service");
const { resolveSafeUploadPath, getSafeQuarantineDir } = documentService;

const app = require("../../src/app");
const prisma = require("../../src/config/prisma");
const env = require("../../src/config/env");
const path = require("path");
const fs = require("fs");
const { signAccessToken } = require("../../src/utils/jwt");

const COLLEGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_COLLEGE_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_USER_ID = "33333333-3333-4333-8333-333333333333";
const STUDENT_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_STUDENT_ID = "44444444-4444-4444-8444-444444444445";
const EDUCATION_ID = "66666666-6666-4666-8666-666666666666";
const DOC_ID = "88888888-8888-4888-8888-888888888888";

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

function mockAuth(role = "STUDENT", collegeId = COLLEGE_ID, studentId = STUDENT_ID) {
  const isStudent = role === "STUDENT";
  stubMethod(prisma.user, "findUnique", async () => ({
    id: STUDENT_USER_ID,
    email: "student@cmrit.ac.in",
    role,
    isActive: true,
    collegeId,
    student: isStudent ? { id: studentId, collegeId } : null
  }));

  return signAccessToken({
    id: STUDENT_USER_ID,
    role,
    collegeId,
    studentId: isStudent ? studentId : null
  });
}

describe("Module 6: Document Management Tests", () => {
  afterEach(() => {
    restoreStubs();
  });

  describe("Document Type Normalization", () => {
    it("should correctly normalize various document type strings", () => {
      assert.strictEqual(normalizeDocumentType("Class 10"), "CLASS_10_MARKSHEET");
      assert.strictEqual(normalizeDocumentType("10th marks card"), "CLASS_10_MARKSHEET");
      assert.strictEqual(normalizeDocumentType("Class 12"), "CLASS_12_MARKSHEET");
      assert.strictEqual(normalizeDocumentType("12th marksheet"), "CLASS_12_MARKSHEET");
      assert.strictEqual(normalizeDocumentType("CURRENT DEGREE"), "CURRENT_DEGREE_MARKSHEET");
      assert.strictEqual(normalizeDocumentType("semester marksheet"), "SEMESTER_MARKSHEET");
      assert.strictEqual(normalizeDocumentType("CERTIFICATE"), "CERTIFICATE");
      assert.strictEqual(normalizeDocumentType("OTHER"), "OTHER");
    });
  });

  describe("Validation & Binary Protection Tests", () => {
    it("should pass validation for valid document metadata", () => {
      const payload = {
        education_id: "edu-123",
        document_type: "CLASS_10_MARKSHEET",
        file_name: "10TH MARKS CARD_co....pdf",
        file_url: "/uploads/documents/10th_marks.pdf",
        uploaded_by: "Rahul Sharma",
        file_size: 312000,
        mime_type: "application/pdf"
      };

      const res = validateCreateDocument(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
      assert.strictEqual(res.data.fileName, "10TH MARKS CARD_co....pdf");
      assert.strictEqual(res.data.fileUrl, "/uploads/documents/10th_marks.pdf");
      assert.strictEqual(res.data.documentType, "CLASS_10_MARKSHEET");
    });

    it("should fail validation if required fields are missing", () => {
      const payload = {
        education_id: "edu-123"
      };

      const res = validateCreateDocument(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(res.errors.some((e) => e.includes("file_name")));
      assert.ok(res.errors.some((e) => e.includes("file_url")));
    });

    it("should strictly reject storing direct binary payloads in PostgreSQL", () => {
      const payload = {
        file_name: "test.pdf",
        file_url: "/uploads/documents/test.pdf",
        document_type: "CERTIFICATE",
        binary: Buffer.from("fake binary content")
      };

      const res = validateCreateDocument(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(
        res.errors.some((e) =>
          e.includes("Direct binary data storage in PostgreSQL is not allowed")
        )
      );
    });

    it("should reject large base64 data URLs intended for DB storage", () => {
      const fakeBase64 = "data:application/pdf;base64," + "A".repeat(60000);
      const payload = {
        file_name: "huge.pdf",
        file_url: fakeBase64,
        document_type: "CERTIFICATE"
      };

      const res = validateCreateDocument(payload);
      assert.strictEqual(res.isValid, false);
      assert.ok(
        res.errors.some((e) =>
          e.includes("Direct base64 data URLs in PostgreSQL are not allowed")
        )
      );
    });

    it("validates finite non-negative file sizes across aliases on create and rejects invalid values", () => {
      assert.strictEqual(parseFileSize(1024), 1024);
      assert.strictEqual(parseFileSize(" 2048 "), 2048);
      assert.strictEqual(parseFileSize(0), 0);
      assert.strictEqual(parseFileSize("0"), 0);
      assert.strictEqual(parseFileSize(null), null);
      assert.strictEqual(parseFileSize(undefined), undefined);

      const base = {
        file_name: "marksheet.pdf",
        file_url: "/uploads/documents/marksheet.pdf",
        document_type: "CLASS_10_MARKSHEET"
      };

      const validAliases = [
        { payload: { ...base, fileSize: 1024 }, expected: 1024 },
        { payload: { ...base, file_size: " 2048 " }, expected: 2048 },
        { payload: { ...base, sizeBytes: 0 }, expected: 0 },
        { payload: { ...base, fileSize: "0" }, expected: 0 },
        { payload: { ...base, fileSize: null }, expected: null },
        { payload: { ...base }, expected: null }
      ];
      for (const { payload, expected } of validAliases) {
        const res = validateCreateDocument(payload);
        assert.strictEqual(res.isValid, true);
        assert.strictEqual(res.data.fileSize, expected);
        assert.strictEqual(res.data.sizeBytes, expected);
      }

      const invalidSizes = [-1, "-5", "", "   ", "abc", "10kb", NaN, Infinity, -Infinity, "Infinity", "-Infinity", true, false, [], {}];
      for (const badSize of invalidSizes) {
        for (const aliasKey of ["fileSize", "file_size", "sizeBytes"]) {
          const res = validateCreateDocument({ ...base, [aliasKey]: badSize });
          assert.strictEqual(res.isValid, false, `Expected invalid create for ${aliasKey}=${String(badSize)}`);
          assert.ok(res.errors.some((e) => e.includes("file_size / fileSize must be a finite, non-negative number")));
        }
      }
    });

    it("rejects explicit null and invalid file sizes on update while preserving omitted, zero, and valid positive values", () => {
      const omitted = validateUpdateDocument({ fileName: "updated.pdf" });
      assert.strictEqual(omitted.isValid, true);
      assert.strictEqual("fileSize" in omitted.data, false);
      assert.strictEqual("sizeBytes" in omitted.data, false);

      for (const aliasKey of ["fileSize", "file_size", "sizeBytes"]) {
        const explicitNull = validateUpdateDocument({ [aliasKey]: null });
        assert.strictEqual(explicitNull.isValid, false, `Expected invalid update for ${aliasKey}=null`);
        assert.ok(explicitNull.errors.some((e) => e.includes("file_size / fileSize cannot be null during update")));
      }

      for (const [key, val, expected] of [["fileSize", 4096, 4096], ["file_size", "512", 512], ["sizeBytes", 0, 0]]) {
        const res = validateUpdateDocument({ [key]: val });
        assert.strictEqual(res.isValid, true);
        assert.strictEqual(res.data.fileSize, expected);
        assert.strictEqual(res.data.sizeBytes, expected);
      }

      for (const badSize of [-10, "-1", "", "   ", "not-a-number", NaN, Infinity, -Infinity, true, {}]) {
        for (const aliasKey of ["fileSize", "file_size", "sizeBytes"]) {
          const res = validateUpdateDocument({ [aliasKey]: badSize });
          assert.strictEqual(res.isValid, false, `Expected invalid update for ${aliasKey}=${String(badSize)}`);
          assert.ok(res.errors.some((e) => e.includes("file_size / fileSize must be a finite, non-negative number")));
        }
      }

      const directNorm = normalizeDocumentUpdateInput({});
      assert.strictEqual(directNorm.fileSize, undefined);
    });
  });

  describe("Formatting Response Tests", () => {
    it("should format response with both snake_case and camelCase keys for API clients", () => {
      const mockDbRecord = {
        id: "doc-uuid-1",
        educationId: "edu-1",
        semesterResultId: "sem-1",
        studentId: "stu-1",
        documentType: "CLASS_10_MARKSHEET",
        fileName: "10th_marks.pdf",
        fileUrl: "https://storage.example.com/10th.pdf",
        fileSize: 1024,
        mimeType: "application/pdf",
        uploadedBy: "Rahul",
        createdAt: new Date("2026-03-14T20:39:00Z"),
        updatedAt: new Date("2026-03-14T20:39:00Z")
      };

      const formatted = formatDocumentResponse(mockDbRecord);
      assert.strictEqual(formatted.id, "doc-uuid-1");
      assert.strictEqual(formatted.education_id, "edu-1");
      assert.strictEqual(formatted.educationId, "edu-1");
      assert.strictEqual(formatted.semester_result_id, "sem-1");
      assert.strictEqual(formatted.semesterResultId, "sem-1");
      assert.strictEqual(formatted.document_type, "CLASS_10_MARKSHEET");
      assert.strictEqual(formatted.file_name, "10th_marks.pdf");
      assert.strictEqual(formatted.file_url, "https://storage.example.com/10th.pdf");
      assert.strictEqual(formatted.uploaded_by, "Rahul");
    });
  });

  describe("HTTP API & Security Tests", () => {
    it("rejects unauthenticated document requests with 401", async () => {
      const res = await request(app).get("/api/documents");
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it("rejects JSON POST /api/documents without a multipart file upload and creates document via multipart POST", async () => {
      const token = mockAuth("STUDENT");
      let prismaCalled = false;

      stubMethod(prisma.education, "findUnique", async () => {
        prismaCalled = true;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        };
      });
      stubMethod(prisma.educationDocument, "create", async ({ data }) => {
        prismaCalled = true;
        return {
          id: DOC_ID,
          educationId: data.educationId,
          semesterResultId: data.semesterResultId,
          type: data.type,
          fileName: data.fileName,
          storageKey: data.storageKey,
          fileUrl: data.fileUrl,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          verificationStatus: "PENDING",
          verifiedById: null,
          verifiedAt: null,
          verificationRemarks: null,
          uploadedById: STUDENT_USER_ID,
          uploadedBy: { id: STUDENT_USER_ID, email: "student@cmrit.ac.in" },
          createdAt: new Date(),
          updatedAt: new Date(),
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });

      // JSON POST without uploaded file must return 400 and never call Prisma
      const jsonRes = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${token}`)
        .send({
          educationId: EDUCATION_ID,
          documentType: "CLASS_10_MARKSHEET",
          fileName: "marksheet.pdf",
          fileUrl: "/uploads/documents/marksheet.pdf",
          fileSize: 204800,
          mimeType: "application/pdf"
        });

      assert.strictEqual(jsonRes.status, 400);
      assert.strictEqual(jsonRes.body.error.code, "FILE_REQUIRED");
      assert.strictEqual(prismaCalled, false);

      // Multipart POST creates record cleanly via prisma.educationDocument
      const res = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${token}`)
        .field("educationId", EDUCATION_ID)
        .field("documentType", "CLASS_10_MARKSHEET")
        .attach("file", Buffer.from("%PDF-1.4 demo marksheet"), "marksheet.pdf");

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.id, DOC_ID);
      assert.strictEqual(res.body.data.documentType, "CLASS_10_MARKSHEET");
      assert.strictEqual(res.body.data.studentId, STUDENT_ID);
      assert.ok(res.body.data.storageKey.startsWith("documents/"));
      assert.strictEqual(res.body.data.fileUrl, `/uploads/${res.body.data.storageKey}`);

      const uploadedPath = resolveSafeUploadPath(res.body.data.storageKey, env.uploadDir, { mustBeFile: true });
      await fs.promises.unlink(uploadedPath).catch(() => {});
    });

    it("forbids student from viewing another student's document", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        type: "CLASS_10_MARKSHEET",
        fileName: "other.pdf",
        storageKey: "documents/other.pdf",
        fileUrl: "/uploads/documents/other.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
        verificationStatus: "PENDING",
        education: {
          id: EDUCATION_ID,
          studentId: OTHER_STUDENT_ID,
          student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      const res = await request(app)
        .get(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
    });

    it("deletes permitted document metadata and removes file", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        storageKey: "documents/test-delete.pdf",
        verificationStatus: "PENDING",
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      stubMethod(prisma.educationDocument, "delete", async () => ({ id: DOC_ID }));

      const res = await request(app)
        .delete(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.documentId, DOC_ID);
    });

    it("strictly ignores client-supplied storageKey and fileUrl on multipart upload and generates server-side UUID key", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let capturedStorageKey = null;
      let capturedFileUrl = null;
      stubMethod(prisma.educationDocument, "create", async ({ data }) => {
        capturedStorageKey = data.storageKey;
        capturedFileUrl = data.fileUrl;
        return {
          id: DOC_ID,
          educationId: data.educationId,
          type: data.type,
          fileName: data.fileName,
          storageKey: data.storageKey,
          fileUrl: data.fileUrl,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          verificationStatus: "PENDING",
          uploadedById: STUDENT_USER_ID,
          uploadedBy: { id: STUDENT_USER_ID, email: "student@cmrit.ac.in" },
          createdAt: new Date(),
          updatedAt: new Date(),
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });

      const res = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${token}`)
        .field("educationId", EDUCATION_ID)
        .field("documentType", "CLASS_10_MARKSHEET")
        .field("storageKey", "../../../etc/shadow")
        .field("fileUrl", "https://evil.example.com/marksheet.pdf")
        .attach("file", Buffer.from("%PDF-1.4 valid marksheet"), "marksheet.pdf");

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      // Malicious client storage key and fileUrl must be ignored completely
      assert.notStrictEqual(capturedStorageKey, "../../../etc/shadow");
      assert.ok(capturedStorageKey.startsWith("documents/"));
      assert.ok(!capturedStorageKey.includes(".."));
      assert.strictEqual(capturedFileUrl, `/uploads/${capturedStorageKey}`);
      assert.strictEqual(res.body.data.fileUrl, `/uploads/${capturedStorageKey}`);

      const uploadedPath = resolveSafeUploadPath(capturedStorageKey, env.uploadDir, { mustBeFile: true });
      await fs.promises.unlink(uploadedPath).catch(() => {});
    });

    it("gracefully deletes document even when underlying file does not exist on disk (ENOENT)", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        storageKey: "documents/non-existent-file-12345.pdf",
        verificationStatus: "PENDING",
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      stubMethod(prisma.educationDocument, "delete", async () => ({ id: DOC_ID }));

      const res = await request(app)
        .delete(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.documentId, DOC_ID);
    });

    it("cleans up uploaded file if database creation fails", async () => {
      let fileRemoved = false;
      const fakeFile = {
        filename: "temp-test-upload.pdf",
        originalname: "upload.pdf",
        path: path.join(env.uploadDir, "documents", "temp-test-upload.pdf"),
        mimetype: "application/pdf",
        size: 500
      };

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma.educationDocument, "create", async () => {
        throw new Error("Simulated database failure");
      });

      // Stub fs.promises.unlink to observe cleanup call
      stubMethod(fs.promises, "unlink", async (filePath) => {
        if (filePath === fakeFile.path) {
          fileRemoved = true;
        }
      });

      await assert.rejects(
        async () => {
          await documentService.createDocument(
            { educationId: EDUCATION_ID, documentType: "CLASS_10_MARKSHEET" },
            { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID },
            fakeFile
          );
        },
        /Simulated database failure/
      );

      assert.strictEqual(fileRemoved, true);
    });

    it("preserves omitted associations on PUT /api/documents/:id and blocks FPC mutations / cross-college reads", async () => {
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      let capturedUpdateData = null;

      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        semesterResultId: null,
        type: "CLASS_10_MARKSHEET",
        fileName: "old.pdf",
        storageKey: "documents/old.pdf",
        fileUrl: "/uploads/documents/old.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1200,
        verificationStatus: "PENDING",
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));
      stubMethod(prisma.educationDocument, "update", async ({ data }) => {
        capturedUpdateData = data;
        return {
          id: DOC_ID,
          educationId: EDUCATION_ID,
          semesterResultId: null,
          type: "CLASS_10_MARKSHEET",
          fileName: data.fileName || "old.pdf",
          storageKey: "documents/old.pdf",
          fileUrl: "/uploads/documents/old.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1200,
          verificationStatus: "PENDING",
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });

      const putRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ fileName: "renamed.pdf" });
      assert.strictEqual(putRes.status, 200);
      assert.strictEqual(capturedUpdateData.fileName, "renamed.pdf");
      assert.strictEqual(capturedUpdateData.educationId, undefined);
      assert.strictEqual(capturedUpdateData.type, undefined);

      stubMethod(prisma.educationDocument, "findMany", async () => [
        {
          id: DOC_ID,
          educationId: EDUCATION_ID,
          semesterResultId: null,
          type: "CLASS_10_MARKSHEET",
          fileName: "renamed.pdf",
          storageKey: "documents/old.pdf",
          fileUrl: "/uploads/documents/old.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1200,
          verificationStatus: "PENDING",
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        }
      ]);
      stubMethod(prisma.student, "findUnique", async () => ({
        id: STUDENT_ID,
        collegeId: COLLEGE_ID
      }));

      const byStudentRes = await request(app)
        .get(`/api/documents/student/${STUDENT_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(byStudentRes.status, 200);
      assert.strictEqual(byStudentRes.body.data.length, 1);

      const fpcToken = mockAuth("FPC", OTHER_COLLEGE_ID);
      const fpcCrossStudent = await request(app)
        .get(`/api/documents/student/${STUDENT_ID}`)
        .set("Authorization", `Bearer ${fpcToken}`);
      assert.strictEqual(fpcCrossStudent.status, 403);

      const fpcWriteForbidden = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${fpcToken}`)
        .send({ fileName: "hack.pdf" });
      assert.strictEqual(fpcWriteForbidden.status, 403);

      const adminToken = mockAuth("ADMIN", OTHER_COLLEGE_ID);
      const adminList = await request(app)
        .get(`/api/documents/student/${STUDENT_ID}`)
        .set("Authorization", `Bearer ${adminToken}`);
      assert.strictEqual(adminList.status, 200);
    });

    it("retrieves documents via GET /api/documents/education/:educationId using assertEducationAccess without referencing undefined data", async () => {
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        student: { id: STUDENT_ID, userId: STUDENT_USER_ID, collegeId: COLLEGE_ID }
      }));
      stubMethod(prisma.educationDocument, "findMany", async ({ where }) => {
        assert.strictEqual(where.educationId, EDUCATION_ID);
        return [
          {
            id: DOC_ID,
            educationId: EDUCATION_ID,
            semesterResultId: null,
            type: "CLASS_10_MARKSHEET",
            fileName: "class10.pdf",
            storageKey: "documents/class10.pdf",
            fileUrl: "/uploads/documents/class10.pdf",
            mimeType: "application/pdf",
            sizeBytes: 1024,
            verificationStatus: "PENDING",
            education: { id: EDUCATION_ID, studentId: STUDENT_ID },
            semesterResult: null
          }
        ];
      });

      const res = await request(app)
        .get(`/api/documents/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.data.length, 1);
      assert.strictEqual(res.body.data[0].educationId, EDUCATION_ID);

      // Cross-student blocked by assertEducationAccess
      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: OTHER_STUDENT_ID,
        student: { id: OTHER_STUDENT_ID, userId: "other-user", collegeId: COLLEGE_ID }
      }));
      const forbiddenRes = await request(app)
        .get(`/api/documents/education/${EDUCATION_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(forbiddenRes.status, 403);
    });

    it("validates effective educationId/semesterResultId association in PUT /api/documents/:id when educationId changes with retained semesterResultId", async () => {
      const NEW_EDU_ID = "66666666-6666-4666-8666-666666666667";
      const RETAINED_SEM_ID = "99999999-9999-4999-8999-999999999991";
      const NEW_SEM_ID = "99999999-9999-4999-8999-999999999992";
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);

      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        semesterResultId: RETAINED_SEM_ID,
        type: "SEMESTER_MARKSHEET",
        fileName: "sem.pdf",
        storageKey: "documents/sem.pdf",
        fileUrl: "/uploads/documents/sem.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1500,
        verificationStatus: "PENDING",
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, userId: STUDENT_USER_ID, collegeId: COLLEGE_ID }
        }
      }));

      stubMethod(prisma.education, "findUnique", async ({ where }) => ({
        id: where.id,
        studentId: STUDENT_ID,
        student: { id: STUDENT_ID, userId: STUDENT_USER_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma.semesterResult, "findUnique", async ({ where }) => {
        if (where.id === RETAINED_SEM_ID) {
          return { id: RETAINED_SEM_ID, educationId: EDUCATION_ID };
        }
        if (where.id === NEW_SEM_ID) {
          return { id: NEW_SEM_ID, educationId: NEW_EDU_ID };
        }
        return null;
      });

      // 1. Changing educationId while omitting semesterResultId retains RETAINED_SEM_ID (which belongs to old EDUCATION_ID) -> 400
      const mismatchRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ educationId: NEW_EDU_ID });
      assert.strictEqual(mismatchRes.status, 400);
      assert.strictEqual(mismatchRes.body.error.code, "INVALID_SEMESTER_RESULT");

      // 2. Changing educationId while explicitly updating semesterResultId to NEW_SEM_ID (belongs to NEW_EDU_ID) -> 200
      let capturedUpdate = null;
      stubMethod(prisma.educationDocument, "update", async ({ data }) => {
        capturedUpdate = data;
        return {
          id: DOC_ID,
          educationId: data.educationId ?? EDUCATION_ID,
          semesterResultId: data.semesterResultId !== undefined ? data.semesterResultId : RETAINED_SEM_ID,
          type: "SEMESTER_MARKSHEET",
          fileName: "sem.pdf",
          storageKey: "documents/sem.pdf",
          fileUrl: "/uploads/documents/sem.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1500,
          verificationStatus: "PENDING",
          education: { id: data.educationId ?? EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: data.semesterResultId ? { id: data.semesterResultId } : null
        };
      });

      const validMoveRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ educationId: NEW_EDU_ID, semesterResultId: NEW_SEM_ID });
      assert.strictEqual(validMoveRes.status, 200);
      assert.strictEqual(capturedUpdate.educationId, NEW_EDU_ID);
      assert.strictEqual(capturedUpdate.semesterResultId, NEW_SEM_ID);

      // 3. Changing educationId while explicitly clearing semesterResultId: null -> 200
      const clearSemRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ educationId: NEW_EDU_ID, semesterResultId: null });
      assert.strictEqual(clearSemRes.status, 200);
      assert.strictEqual(capturedUpdate.educationId, NEW_EDU_ID);
      assert.strictEqual(capturedUpdate.semesterResultId, null);
    });

    it("rejects explicit null file size over PUT /api/documents/:id and in service without reaching Prisma, while handling omitted, zero, and positive sizes", async () => {
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      let dbTouched = false;

      stubMethod(prisma.educationDocument, "findUnique", async () => {
        dbTouched = true;
        return {
          id: DOC_ID,
          educationId: EDUCATION_ID,
          semesterResultId: null,
          type: "CLASS_10_MARKSHEET",
          fileName: "doc.pdf",
          storageKey: "documents/doc.pdf",
          fileUrl: "/uploads/documents/doc.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1500,
          verificationStatus: "PENDING",
          education: {
            id: EDUCATION_ID,
            studentId: STUDENT_ID,
            student: { id: STUDENT_ID, userId: STUDENT_USER_ID, collegeId: COLLEGE_ID }
          }
        };
      });

      // Explicit null across all aliases rejects with 400 before hitting Prisma
      for (const aliasKey of ["fileSize", "file_size", "sizeBytes"]) {
        dbTouched = false;
        const nullRes = await request(app)
          .put(`/api/documents/${DOC_ID}`)
          .set("Authorization", `Bearer ${studentToken}`)
          .send({ [aliasKey]: null });
        assert.strictEqual(nullRes.status, 400);
        assert.strictEqual(nullRes.body.error.code, "VALIDATION_ERROR");
        assert.ok(nullRes.body.errors.includes("file_size / fileSize cannot be null during update"));
        assert.strictEqual(dbTouched, false);
      }

      // Direct service defense-in-depth check rejects explicit null before Prisma update
      let updateCalled = false;
      let capturedUpdate = null;
      stubMethod(prisma.educationDocument, "update", async ({ data }) => {
        updateCalled = true;
        capturedUpdate = data;
        return {
          id: DOC_ID,
          educationId: EDUCATION_ID,
          semesterResultId: null,
          type: "CLASS_10_MARKSHEET",
          fileName: data.fileName || "doc.pdf",
          storageKey: "documents/doc.pdf",
          fileUrl: "/uploads/documents/doc.pdf",
          mimeType: "application/pdf",
          sizeBytes: data.sizeBytes !== undefined ? data.sizeBytes : 1500,
          verificationStatus: "PENDING",
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });

      await assert.rejects(
        () =>
          documentService.updateDocument(
            DOC_ID,
            { fileSize: null },
            { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID }
          ),
        (err) => err.statusCode === 400 && err.message.includes("cannot be null during update")
      );
      assert.strictEqual(updateCalled, false);

      // Omitted size preserves existing sizeBytes
      const omittedRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ fileName: "renamed.pdf" });
      assert.strictEqual(omittedRes.status, 200);
      assert.strictEqual("sizeBytes" in capturedUpdate, false);

      // Valid zero sets sizeBytes: 0
      const zeroRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ fileSize: 0 });
      assert.strictEqual(zeroRes.status, 200);
      assert.strictEqual(capturedUpdate.sizeBytes, 0);

      // Valid positive number sets sizeBytes
      const posRes = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ sizeBytes: 2048 });
      assert.strictEqual(posRes.status, 200);
      assert.strictEqual(capturedUpdate.sizeBytes, 2048);
    });

    it("blocks JSON POST without file and PUT with fileUrl before Prisma while preserving existing fileUrl/storageKey and multipart flow", async () => {
      const studentToken = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      let prismaEduCalled = false;
      let prismaCreateCalled = false;
      let prismaFindDocCalled = false;
      let prismaUpdateCalled = false;
      let capturedUpdatePayload = null;

      stubMethod(prisma.education, "findUnique", async () => {
        prismaEduCalled = true;
        return {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, userId: STUDENT_USER_ID, collegeId: COLLEGE_ID }
        };
      });
      stubMethod(prisma.educationDocument, "create", async ({ data }) => {
        prismaCreateCalled = true;
        return {
          id: DOC_ID,
          educationId: data.educationId,
          semesterResultId: null,
          type: data.type,
          fileName: data.fileName,
          storageKey: data.storageKey,
          fileUrl: data.fileUrl,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          verificationStatus: "PENDING",
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });
      stubMethod(prisma.educationDocument, "findUnique", async () => {
        prismaFindDocCalled = true;
        return {
          id: DOC_ID,
          educationId: EDUCATION_ID,
          semesterResultId: null,
          type: "CLASS_10_MARKSHEET",
          fileName: "doc.pdf",
          storageKey: "documents/server-123.pdf",
          fileUrl: "/uploads/documents/server-123.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1500,
          verificationStatus: "PENDING",
          education: {
            id: EDUCATION_ID,
            studentId: STUDENT_ID,
            student: { id: STUDENT_ID, userId: STUDENT_USER_ID, collegeId: COLLEGE_ID }
          }
        };
      });
      stubMethod(prisma.educationDocument, "update", async ({ data }) => {
        prismaUpdateCalled = true;
        capturedUpdatePayload = data;
        return {
          id: DOC_ID,
          educationId: EDUCATION_ID,
          semesterResultId: null,
          type: "CLASS_10_MARKSHEET",
          fileName: data.fileName || "doc.pdf",
          storageKey: "documents/server-123.pdf",
          fileUrl: "/uploads/documents/server-123.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1500,
          verificationStatus: "PENDING",
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });

      const unsafeUrls = [
        "javascript:alert(1)",
        "JaVaScRiPt:alert(document.cookie)",
        "  javascript:void(0)  ",
        "vbscript:msgbox(1)",
        "data:text/html,<script>alert(1)</script>",
        "DATA:application/pdf;base64,JVBERi0xLjQ=",
        "file:///etc/passwd",
        "FILE://C:/Windows/win.ini",
        "https://evil.example.com/marksheet.pdf",
        "HtTpS://storage.example.com/marksheet.pdf",
        "http://127.0.0.1:5001/health",
        "//evil.example.com/marksheet.pdf",
        "/uploads/documents/../secret.pdf",
        "/uploads/profile-photos/avatar.png",
        "ftp://files.example.com/doc.pdf"
      ];

      // Validation unit checks still reject unsafe schemes while accepting server path pattern
      assert.strictEqual(isValidServerDocumentUrl("/uploads/documents/550e8400-e29b-41d4-a716-446655440000.pdf"), true);
      for (const unsafeUrl of unsafeUrls) {
        assert.strictEqual(isValidServerDocumentUrl(unsafeUrl), false, `Expected invalid URL: ${unsafeUrl}`);
        const unitCreate = validateCreateDocument({
          fileName: "doc.pdf",
          fileUrl: unsafeUrl,
          documentType: "CLASS_10_MARKSHEET"
        });
        assert.strictEqual(unitCreate.isValid, false, `Expected create invalid for: ${unsafeUrl}`);
      }

      // JSON POST without file rejects any payload (unsafe URL OR server-like URL) with 400 before Prisma
      for (const attemptedUrl of [...unsafeUrls, "/uploads/documents/server-123.pdf"]) {
        prismaEduCalled = false;
        prismaCreateCalled = false;
        const postRes = await request(app)
          .post("/api/documents")
          .set("Authorization", `Bearer ${studentToken}`)
          .send({
            educationId: EDUCATION_ID,
            documentType: "CLASS_10_MARKSHEET",
            fileName: "doc.pdf",
            fileUrl: attemptedUrl,
            fileSize: 1024,
            mimeType: "application/pdf"
          });
        assert.strictEqual(postRes.status, 400, `Expected 400 POST for ${attemptedUrl}`);
        assert.strictEqual(postRes.body.error.code, "FILE_REQUIRED");
        assert.strictEqual(prismaEduCalled, false);
        assert.strictEqual(prismaCreateCalled, false);
      }

      // PUT rejects any client-supplied fileUrl (unsafe, external, null, or /uploads/documents/...) with 400 before Prisma
      for (const suppliedUrl of [...unsafeUrls, "/uploads/documents/550e8400-e29b-41d4-a716-446655440000.pdf", "", null]) {
        prismaFindDocCalled = false;
        prismaUpdateCalled = false;
        const unitUpdate = validateUpdateDocument({ fileUrl: suppliedUrl });
        assert.strictEqual(unitUpdate.isValid, false, `Expected update invalid for: ${String(suppliedUrl)}`);

        const putRes = await request(app)
          .put(`/api/documents/${DOC_ID}`)
          .set("Authorization", `Bearer ${studentToken}`)
          .send({ fileUrl: suppliedUrl });
        assert.strictEqual(putRes.status, 400, `Expected 400 PUT for ${String(suppliedUrl)}`);
        assert.strictEqual(putRes.body.error.code, "VALIDATION_ERROR");
        assert.strictEqual(prismaFindDocCalled, false);
        assert.strictEqual(prismaUpdateCalled, false);
      }

      // Direct service defense-in-depth check rejects fileUrl before Prisma
      prismaFindDocCalled = false;
      await assert.rejects(
        () =>
          documentService.updateDocument(
            DOC_ID,
            { fileUrl: "/uploads/documents/other.pdf" },
            { id: STUDENT_USER_ID, role: "STUDENT", studentId: STUDENT_ID }
          ),
        (err) => err.statusCode === 400 && err.code === "IMMUTABLE_FILE_URL"
      );
      assert.strictEqual(prismaFindDocCalled, false);

      // PUT with omitted fileUrl preserves existing fileUrl and storageKey
      capturedUpdatePayload = null;
      const omittedPut = await request(app)
        .put(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ fileName: "renamed.pdf" });
      assert.strictEqual(omittedPut.status, 200);
      assert.strictEqual("fileUrl" in capturedUpdatePayload, false);
      assert.strictEqual("storageKey" in capturedUpdatePayload, false);
      assert.strictEqual(omittedPut.body.data.fileUrl, "/uploads/documents/server-123.pdf");
      assert.strictEqual(omittedPut.body.data.storageKey, "documents/server-123.pdf");

      // Multipart upload uses Multer flow and generates fileUrl strictly from server storageKey
      let uploadedDocData = null;
      stubMethod(prisma.educationDocument, "create", async ({ data }) => {
        uploadedDocData = data;
        return {
          id: DOC_ID,
          educationId: data.educationId,
          semesterResultId: null,
          type: data.type,
          fileName: data.fileName,
          storageKey: data.storageKey,
          fileUrl: data.fileUrl,
          mimeType: data.mimeType,
          sizeBytes: data.sizeBytes,
          verificationStatus: "PENDING",
          education: { id: EDUCATION_ID, studentId: STUDENT_ID },
          semesterResult: null
        };
      });

      const multipartRes = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${studentToken}`)
        .field("educationId", EDUCATION_ID)
        .field("documentType", "CLASS_10_MARKSHEET")
        .field("storageKey", "../../../etc/passwd")
        .field("fileUrl", "javascript:alert(1)")
        .attach("file", Buffer.from("%PDF-1.4 valid test pdf"), "marksheet.pdf");

      assert.strictEqual(multipartRes.status, 201);
      assert.ok(uploadedDocData.storageKey.startsWith("documents/"));
      assert.notStrictEqual(uploadedDocData.storageKey, "../../../etc/passwd");
      assert.strictEqual(uploadedDocData.fileUrl, `/uploads/${uploadedDocData.storageKey}`);
      assert.strictEqual(multipartRes.body.data.fileUrl, `/uploads/${uploadedDocData.storageKey}`);

      const uploadedFilePath = resolveSafeUploadPath(uploadedDocData.storageKey, env.uploadDir, { mustBeFile: true });
      await fs.promises.unlink(uploadedFilePath).catch(() => {});
    });
  });

  describe("Document Storage Security & Path Traversal Protection", () => {
    it("resolves safe relative storage key strictly inside uploadDir", () => {
      const safeKey = "documents/valid-file.pdf";
      const resolved = resolveSafeUploadPath(safeKey);
      const expected = path.resolve(env.uploadDir, safeKey);
      assert.strictEqual(resolved, expected);
    });

    it("rejects path traversal containing forward slash ../", () => {
      assert.throws(
        () => resolveSafeUploadPath("../../../etc/passwd"),
        (err) => err.statusCode === 400 && err.code === "PATH_TRAVERSAL_DETECTED"
      );
    });

    it("rejects path traversal containing backslash ..\\", () => {
      assert.throws(
        () => resolveSafeUploadPath("..\\..\\windows\\system32"),
        (err) => err.statusCode === 400 && err.code === "PATH_TRAVERSAL_DETECTED"
      );
    });

    it("rejects absolute paths", () => {
      assert.throws(
        () => resolveSafeUploadPath("/etc/shadow"),
        (err) => err.statusCode === 400 && err.code === "PATH_TRAVERSAL_DETECTED"
      );
    });

    it("rejects Windows drive letter paths", () => {
      assert.throws(
        () => resolveSafeUploadPath("C:\\Windows\\system32\\cmd.exe"),
        (err) => err.statusCode === 400 && err.code === "PATH_TRAVERSAL_DETECTED"
      );
    });

    it("rejects null bytes in storage key", () => {
      assert.throws(
        () => resolveSafeUploadPath("documents/evil\0file.pdf"),
        (err) => err.statusCode === 400 && err.code === "PATH_TRAVERSAL_DETECTED"
      );
    });

    it("rejects empty or non-string storage key", () => {
      assert.throws(
        () => resolveSafeUploadPath(""),
        (err) => err.statusCode === 400 && err.code === "INVALID_STORAGE_KEY"
      );
      assert.throws(
        () => resolveSafeUploadPath(null),
        (err) => err.statusCode === 400 && err.code === "INVALID_STORAGE_KEY"
      );
    });

    it("rejects directory target when a regular file is required", () => {
      const tempBase = fs.mkdtempSync(path.join(env.uploadDir, "dir-test-"));
      try {
        const subDirName = "subfolder";
        fs.mkdirSync(path.join(tempBase, subDirName));

        assert.throws(
          () => resolveSafeUploadPath(subDirName, tempBase, { mustBeFile: true }),
          (err) => err.statusCode === 400 && err.code === "INVALID_FILE_TYPE"
        );
      } finally {
        fs.rmSync(tempBase, { recursive: true, force: true });
      }
    });

    it("protects external files outside the upload directory from traversal resolution", () => {
      const tempRoot = fs.mkdtempSync(path.join(env.uploadDir, "ext-test-"));
      try {
        const uploadFolder = path.join(tempRoot, "uploads");
        const outsideFolder = path.join(tempRoot, "outside");
        fs.mkdirSync(uploadFolder);
        fs.mkdirSync(outsideFolder);

        const secretFile = path.join(outsideFolder, "secret.txt");
        fs.writeFileSync(secretFile, "TOP_SECRET_DATA", "utf8");

        assert.throws(
          () => resolveSafeUploadPath("../outside/secret.txt", uploadFolder),
          (err) => err.statusCode === 400 && err.code === "PATH_TRAVERSAL_DETECTED"
        );

        // Verify the external file was never touched
        assert.strictEqual(fs.existsSync(secretFile), true);
        assert.strictEqual(fs.readFileSync(secretFile, "utf8"), "TOP_SECRET_DATA");
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    });

    it("detects and rejects symbolic links pointing outside the upload directory if OS permits symlinks", () => {
      const tempRoot = fs.mkdtempSync(path.join(env.uploadDir, "sym-test-"));
      try {
        const uploadFolder = path.join(tempRoot, "uploads");
        const outsideFolder = path.join(tempRoot, "outside");
        fs.mkdirSync(uploadFolder);
        fs.mkdirSync(outsideFolder);

        const targetFile = path.join(outsideFolder, "target.txt");
        fs.writeFileSync(targetFile, "OUTSIDE_CONTENT");

        let symlinkCreated = false;
        const symlinkPath = path.join(uploadFolder, "escape.lnk");
        try {
          fs.symlinkSync(targetFile, symlinkPath, "file");
          symlinkCreated = true;
        } catch {
          // On non-elevated Windows without Developer Mode, symlink creation throws EPERM
          symlinkCreated = false;
        }

        if (symlinkCreated) {
          assert.throws(
            () => resolveSafeUploadPath("escape.lnk", uploadFolder, { mustBeFile: true }),
            (err) => err.statusCode === 400 && (err.code === "PATH_TRAVERSAL_DETECTED" || err.code === "SYMLINK_NOT_PERMITTED")
          );
        }
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    });

    it("restores file from quarantine if database deletion fails", async () => {
      const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "quarantine-test-"));
      try {
        const testFileName = "test-doc.pdf";
        const testFilePath = path.join(tempUploadDir, testFileName);
        fs.writeFileSync(testFilePath, "DOCUMENT_CONTENT", "utf8");

        stubMethod(prisma.educationDocument, "findUnique", async () => ({
          id: DOC_ID,
          educationId: EDUCATION_ID,
          storageKey: testFileName,
          verificationStatus: "PENDING",
          education: {
            id: EDUCATION_ID,
            studentId: STUDENT_ID,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          }
        }));

        stubMethod(prisma.educationDocument, "delete", async () => {
          throw new Error("Simulated database failure during document deletion");
        });

        // Temporarily override env.uploadDir
        const oldUploadDir = env.uploadDir;
        env.uploadDir = tempUploadDir;

        try {
          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            /Simulated database failure during document deletion/
          );

          // Verify file was restored from quarantine to its original location!
          assert.strictEqual(fs.existsSync(testFilePath), true);
          assert.strictEqual(fs.readFileSync(testFilePath, "utf8"), "DOCUMENT_CONTENT");
        } finally {
          env.uploadDir = oldUploadDir;
        }
      } finally {
        fs.rmSync(tempUploadDir, { recursive: true, force: true });
      }
    });

    it("forbids student from deleting another student's document or a verified document", async () => {
      const studentToken = mockAuth("STUDENT");

      // 1. Another student's document
      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        storageKey: "documents/other.pdf",
        verificationStatus: "PENDING",
        education: {
          id: EDUCATION_ID,
          studentId: OTHER_STUDENT_ID, // Different student!
          student: { id: OTHER_STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      const resOther = await request(app)
        .delete(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(resOther.status, 403);
      assert.strictEqual(resOther.body.error.code, "FORBIDDEN");

      // 2. Verified document locked
      stubMethod(prisma.educationDocument, "findUnique", async () => ({
        id: DOC_ID,
        educationId: EDUCATION_ID,
        storageKey: "documents/verified.pdf",
        verificationStatus: "VERIFIED", // Locked!
        education: {
          id: EDUCATION_ID,
          studentId: STUDENT_ID,
          student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
        }
      }));

      const resVerified = await request(app)
        .delete(`/api/documents/${DOC_ID}`)
        .set("Authorization", `Bearer ${studentToken}`);
      assert.strictEqual(resVerified.status, 403);
      assert.strictEqual(resVerified.body.error.code, "DOCUMENT_LOCKED");
    });

    describe("Issue 2: Quarantine Directory Symlink Defense & Safe Operations", () => {
      it("creates and returns safe canonical quarantine directory for normal upload directory", () => {
        const tempBase = fs.mkdtempSync(path.join(env.uploadDir, "safe-q-"));
        try {
          const qDir = getSafeQuarantineDir(tempBase);
          assert.strictEqual(fs.existsSync(qDir), true);
          assert.strictEqual(fs.lstatSync(qDir).isDirectory(), true);
          assert.strictEqual(fs.lstatSync(qDir).isSymbolicLink(), false);
          assert.strictEqual(qDir, path.join(fs.realpathSync(tempBase), ".quarantine"));
        } finally {
          fs.rmSync(tempBase, { recursive: true, force: true });
        }
      });

      it("rejects quarantine directory that is a symlink to an external directory", () => {
        const tempBase = fs.mkdtempSync(path.join(env.uploadDir, "ext-sym-q-"));
        const outsideBase = fs.mkdtempSync(path.join(env.uploadDir, "outside-target-"));
        try {
          const quarantineSymlinkPath = path.join(tempBase, ".quarantine");
          let symlinkCreated = false;
          try {
            fs.symlinkSync(outsideBase, quarantineSymlinkPath, "dir");
            symlinkCreated = true;
          } catch {
            symlinkCreated = false;
          }

          if (symlinkCreated) {
            assert.throws(
              () => getSafeQuarantineDir(tempBase),
              (err) => err.statusCode === 400 && (err.code === "SYMLINK_NOT_PERMITTED" || err.code === "PATH_TRAVERSAL_DETECTED")
            );
          } else {
            // OS without symlink creation rights: stub lstatSync to verify code guard
            stubMethod(fs, "lstatSync", (targetPath) => {
              if (targetPath.endsWith(".quarantine")) {
                return {
                  isSymbolicLink: () => true,
                  isDirectory: () => true,
                  isFile: () => false
                };
              }
              return fs.statSync(targetPath);
            });
            assert.throws(
              () => getSafeQuarantineDir(tempBase),
              (err) => err.statusCode === 400 && err.code === "SYMLINK_NOT_PERMITTED"
            );
          }
        } finally {
          fs.rmSync(tempBase, { recursive: true, force: true });
          fs.rmSync(outsideBase, { recursive: true, force: true });
        }
      });

      it("rejects quarantine directory that is a symlink to another location inside uploads", () => {
        const tempBase = fs.mkdtempSync(path.join(env.uploadDir, "int-sym-q-"));
        try {
          const internalFolder = path.join(tempBase, "internal_dir");
          fs.mkdirSync(internalFolder);
          const quarantineSymlinkPath = path.join(tempBase, ".quarantine");
          let symlinkCreated = false;
          try {
            fs.symlinkSync(internalFolder, quarantineSymlinkPath, "dir");
            symlinkCreated = true;
          } catch {
            symlinkCreated = false;
          }

          if (symlinkCreated) {
            assert.throws(
              () => getSafeQuarantineDir(tempBase),
              (err) => err.statusCode === 400 && err.code === "SYMLINK_NOT_PERMITTED"
            );
          } else {
            stubMethod(fs, "lstatSync", (targetPath) => {
              if (targetPath.endsWith(".quarantine")) {
                return {
                  isSymbolicLink: () => true,
                  isDirectory: () => true,
                  isFile: () => false
                };
              }
              return fs.statSync(targetPath);
            });
            assert.throws(
              () => getSafeQuarantineDir(tempBase),
              (err) => err.statusCode === 400 && err.code === "SYMLINK_NOT_PERMITTED"
            );
          }
        } finally {
          fs.rmSync(tempBase, { recursive: true, force: true });
        }
      });

      it("ensures external file remains untouched when quarantine operations are performed", async () => {
        const tempBase = fs.mkdtempSync(path.join(env.uploadDir, "external-protect-"));
        const externalDir = fs.mkdtempSync(path.join(env.uploadDir, "outside-folder-"));
        try {
          const secretFile = path.join(externalDir, "secret_data.txt");
          fs.writeFileSync(secretFile, "HIGHLY_CONFIDENTIAL", "utf8");

          // Run safe quarantine initialization
          const qDir = getSafeQuarantineDir(tempBase);
          assert.strictEqual(fs.existsSync(qDir), true);

          // External file must remain completely untouched
          assert.strictEqual(fs.existsSync(secretFile), true);
          assert.strictEqual(fs.readFileSync(secretFile, "utf8"), "HIGHLY_CONFIDENTIAL");
        } finally {
          fs.rmSync(tempBase, { recursive: true, force: true });
          fs.rmSync(externalDir, { recursive: true, force: true });
        }
      });

      it("logs quarantine cleanup failure safely without crashing deleteDocument", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "cleanup-fail-test-"));
        try {
          const testFileName = "doc-cleanup-fail.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          fs.writeFileSync(testFilePath, "CLEANUP_FAIL_CONTENT", "utf8");

          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey: testFileName,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => ({ id: DOC_ID }));

          // Stub fs.promises.unlink to fail
          stubMethod(fs.promises, "unlink", async () => {
            throw new Error("Simulated filesystem unlink lock error EBUSY");
          });

          const oldUploadDir = env.uploadDir;
          env.uploadDir = tempUploadDir;

          try {
            const res = await documentService.deleteDocument(DOC_ID, {
              id: STUDENT_USER_ID,
              role: "STUDENT",
              studentId: STUDENT_ID
            });

            // deleteDocument should succeed even if unlinking the quarantined file logged an error
            assert.strictEqual(res.documentId, DOC_ID);
          } finally {
            env.uploadDir = oldUploadDir;
          }
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("proceeds with DB deletion when stored file is already missing (ENOENT)", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "enoent-delete-test-"));
        try {
          const storageKey = path.posix.join(path.basename(tempUploadDir), "missing-doc.pdf");
          let dbDeleteCalled = false;
          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            dbDeleteCalled = true;
            return { id: DOC_ID };
          });

          const res = await documentService.deleteDocument(DOC_ID, {
            id: STUDENT_USER_ID,
            role: "STUDENT",
            studentId: STUDENT_ID
          });

          assert.strictEqual(dbDeleteCalled, true);
          assert.deepStrictEqual(res, {
            message: "Document deleted successfully",
            documentId: DOC_ID
          });
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("aborts DB deletion when original file exists and ENOENT occurs during quarantine rename", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "rename-enoent-test-"));
        try {
          const testFileName = "doc-rename-enoent.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          const storageKey = path.posix.join(path.basename(tempUploadDir), testFileName);
          fs.writeFileSync(testFilePath, "RENAME_ENOENT_CONTENT", "utf8");

          let dbDeleteCalled = false;
          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            dbDeleteCalled = true;
            return { id: DOC_ID };
          });

          stubMethod(fs.promises, "rename", async () => {
            const err = new Error("ENOENT: quarantine directory or target missing during rename");
            err.code = "ENOENT";
            throw err;
          });

          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            (err) => err.code === "ENOENT"
          );

          assert.strictEqual(dbDeleteCalled, false);
          assert.strictEqual(fs.existsSync(testFilePath), true);
          assert.strictEqual(fs.readFileSync(testFilePath, "utf8"), "RENAME_ENOENT_CONTENT");
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("aborts DB deletion when filesystem returns EACCES during quarantine", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "eacces-delete-test-"));
        try {
          const testFileName = "doc-eacces.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          const storageKey = path.posix.join(path.basename(tempUploadDir), testFileName);
          fs.writeFileSync(testFilePath, "EACCES_CONTENT", "utf8");

          let dbDeleteCalled = false;
          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            dbDeleteCalled = true;
            return { id: DOC_ID };
          });

          stubMethod(fs.promises, "lstat", async () => {
            const err = new Error("EACCES: permission denied");
            err.code = "EACCES";
            throw err;
          });

          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            (err) => err.code === "EACCES"
          );

          assert.strictEqual(dbDeleteCalled, false);
          assert.strictEqual(fs.existsSync(testFilePath), true);
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("aborts DB deletion when moving file to quarantine fails with EBUSY", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "ebusy-delete-test-"));
        try {
          const testFileName = "doc-ebusy.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          const storageKey = path.posix.join(path.basename(tempUploadDir), testFileName);
          fs.writeFileSync(testFilePath, "EBUSY_CONTENT", "utf8");

          let dbDeleteCalled = false;
          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            dbDeleteCalled = true;
            return { id: DOC_ID };
          });

          stubMethod(fs.promises, "rename", async () => {
            const err = new Error("EBUSY: resource busy or locked");
            err.code = "EBUSY";
            throw err;
          });

          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            (err) => err.code === "EBUSY"
          );

          assert.strictEqual(dbDeleteCalled, false);
          assert.strictEqual(fs.existsSync(testFilePath), true);
          assert.strictEqual(fs.readFileSync(testFilePath, "utf8"), "EBUSY_CONTENT");
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("aborts DB deletion on quarantine directory initialization or EPERM failure", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "qfail-delete-test-"));
        try {
          const testFileName = "doc-qfail.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          const storageKey = path.posix.join(path.basename(tempUploadDir), testFileName);
          fs.writeFileSync(testFilePath, "QFAIL_CONTENT", "utf8");

          let dbDeleteCalled = false;
          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            dbDeleteCalled = true;
            return { id: DOC_ID };
          });

          // Case 1: INVALID_STORAGE_ROOT when upload root is not a directory
          const origLstatSync = fs.lstatSync;
          const resolvedUploadDir = path.resolve(env.uploadDir);
          stubMethod(fs, "lstatSync", (targetPath, ...args) => {
            if (path.resolve(targetPath) === resolvedUploadDir) {
              return {
                isDirectory: () => false,
                isSymbolicLink: () => false,
                isFile: () => true
              };
            }
            return origLstatSync.call(fs, targetPath, ...args);
          });

          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            (err) => err.code === "INVALID_STORAGE_ROOT"
          );
          assert.strictEqual(dbDeleteCalled, false);
          assert.strictEqual(fs.existsSync(testFilePath), true);

          // Case 2: EPERM while moving into quarantine
          restoreStubs();
          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));
          stubMethod(prisma.educationDocument, "delete", async () => {
            dbDeleteCalled = true;
            return { id: DOC_ID };
          });
          stubMethod(fs.promises, "rename", async () => {
            const err = new Error("EPERM: operation not permitted");
            err.code = "EPERM";
            throw err;
          });

          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            (err) => err.code === "EPERM"
          );
          assert.strictEqual(dbDeleteCalled, false);
          assert.strictEqual(fs.existsSync(testFilePath), true);
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("restores quarantined file to original path when DB deletion fails", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "restore-fail-test-"));
        const quarantineDir = path.join(env.uploadDir, ".quarantine");
        try {
          const testFileName = "doc-restore-on-db-err.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          const storageKey = path.posix.join(path.basename(tempUploadDir), testFileName);
          fs.writeFileSync(testFilePath, "RESTORE_ROLLBACK_CONTENT", "utf8");

          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            // Confirm the file is already quarantined before DB deletion runs
            assert.strictEqual(fs.existsSync(testFilePath), false);
            assert.strictEqual(
              fs.readdirSync(quarantineDir).some((name) => name.endsWith(`-${testFileName}`)),
              true
            );
            throw new Error("Simulated DB delete rollback failure");
          });

          await assert.rejects(
            async () => {
              await documentService.deleteDocument(DOC_ID, {
                id: STUDENT_USER_ID,
                role: "STUDENT",
                studentId: STUDENT_ID
              });
            },
            /Simulated DB delete rollback failure/
          );

          assert.strictEqual(fs.existsSync(testFilePath), true);
          assert.strictEqual(fs.readFileSync(testFilePath, "utf8"), "RESTORE_ROLLBACK_CONTENT");
          assert.strictEqual(
            fs.readdirSync(quarantineDir).some((name) => name.endsWith(`-${testFileName}`)),
            false
          );
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });

      it("quarantines file, deletes DB record, and removes quarantined file on success", async () => {
        const tempUploadDir = fs.mkdtempSync(path.join(env.uploadDir, "success-delete-test-"));
        const quarantineDir = path.join(env.uploadDir, ".quarantine");
        try {
          const testFileName = "doc-success-delete.pdf";
          const testFilePath = path.join(tempUploadDir, testFileName);
          const storageKey = path.posix.join(path.basename(tempUploadDir), testFileName);
          fs.writeFileSync(testFilePath, "SUCCESS_DELETE_CONTENT", "utf8");

          const events = [];

          stubMethod(prisma.educationDocument, "findUnique", async () => ({
            id: DOC_ID,
            educationId: EDUCATION_ID,
            storageKey,
            verificationStatus: "PENDING",
            education: {
              id: EDUCATION_ID,
              studentId: STUDENT_ID,
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          }));

          stubMethod(prisma.educationDocument, "delete", async () => {
            events.push("db_delete");
            // File must already be moved out of original location into .quarantine before DB delete
            assert.strictEqual(fs.existsSync(testFilePath), false);
            assert.strictEqual(
              fs.readdirSync(quarantineDir).some((name) => name.endsWith(`-${testFileName}`)),
              true
            );
            return { id: DOC_ID };
          });

          const res = await documentService.deleteDocument(DOC_ID, {
            id: STUDENT_USER_ID,
            role: "STUDENT",
            studentId: STUDENT_ID
          });

          assert.deepStrictEqual(events, ["db_delete"]);
          assert.deepStrictEqual(res, {
            message: "Document deleted successfully",
            documentId: DOC_ID
          });
          assert.strictEqual(fs.existsSync(testFilePath), false);
          assert.strictEqual(
            fs.readdirSync(quarantineDir).some((name) => name.endsWith(`-${testFileName}`)),
            false
          );
        } finally {
          fs.rmSync(tempUploadDir, { recursive: true, force: true });
        }
      });
    });
  });

  describe("Protected Document & Change-Request Download Security", () => {
    const docsDir = path.join(env.uploadDir, "documents");
    const crDir = path.join(env.uploadDir, "change-requests");

    before(() => {
      fs.mkdirSync(docsDir, { recursive: true });
      fs.mkdirSync(crDir, { recursive: true });
    });

    it("allows authorized STUDENT to download their own document", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "test-auth-doc.pdf";
      const filePath = path.join(docsDir, filename);
      fs.writeFileSync(filePath, "PDF_CONTENT_AUTHORIZED");

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/documents/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 200);
        const content = res.text || (Buffer.isBuffer(res.body) ? res.body.toString("utf8") : "");
        assert.strictEqual(content, "PDF_CONTENT_AUTHORIZED");
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("allows authorized FPC from same college to download student document", async () => {
      const token = mockAuth("FPC", COLLEGE_ID, null);
      const filename = "test-fpc-doc.pdf";
      const filePath = path.join(docsDir, filename);
      fs.writeFileSync(filePath, "FPC_AUTHORIZED_DOC");

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/documents/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 200);
        const content = res.text || (Buffer.isBuffer(res.body) ? res.body.toString("utf8") : "");
        assert.strictEqual(content, "FPC_AUTHORIZED_DOC");
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("rejects unauthorized STUDENT attempting to download another student's document with 403 FORBIDDEN", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, OTHER_STUDENT_ID);
      const filename = "other-student-doc.pdf";
      const filePath = path.join(docsDir, filename);
      fs.writeFileSync(filePath, "SECRET_STUDENT_A_DOC");

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/documents/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 403);
        assert.strictEqual(res.body.success, false);
        assert.strictEqual(res.body.error.code, "FORBIDDEN");
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("rejects cross-college FPC attempting to download student document with 403", async () => {
      const token = mockAuth("FPC", OTHER_COLLEGE_ID, null);
      const filename = "cross-college-doc.pdf";
      const filePath = path.join(docsDir, filename);
      fs.writeFileSync(filePath, "COLLEGE_A_CONTENT");

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/documents/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 403);
        assert.strictEqual(res.body.success, false);
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("returns 404 DOCUMENT_NOT_FOUND when document record does not exist in database", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);

      stubMethod(prisma.educationDocument, "findUnique", async () => null);

      const res = await request(app)
        .get("/uploads/documents/non-existent-record.pdf")
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "DOCUMENT_NOT_FOUND");
    });

    it("returns 404 FILE_NOT_FOUND when document record exists in DB but underlying file is missing from storage", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "missing-from-disk.pdf";
      const filePath = path.join(docsDir, filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      const res = await request(app)
        .get(`/uploads/documents/${filename}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FILE_NOT_FOUND");
    });

    it("rejects document download when file is an external symlink target pointing outside upload directory with 400", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "external-symlink-doc.pdf";
      const linkPath = path.join(docsDir, filename);

      const outsideDir = fs.mkdtempSync(path.join(env.uploadDir, "outside-doc-target-"));
      const outsideFile = path.join(outsideDir, "secret-outside.txt");
      fs.writeFileSync(outsideFile, "CONFIDENTIAL_EXTERNAL_DATA");

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      let symlinkCreated = false;
      try {
        fs.symlinkSync(outsideFile, linkPath, "file");
        symlinkCreated = true;
      } catch {
        symlinkCreated = false;
      }

      if (!symlinkCreated) {
        const origLstat = fs.lstatSync;
        const origRealpath = fs.realpathSync;
        stubMethod(fs, "lstatSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return {
              isSymbolicLink: () => true,
              isDirectory: () => false,
              isFile: () => true
            };
          }
          return origLstat(p);
        });
        stubMethod(fs, "realpathSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return path.resolve(outsideFile);
          }
          return origRealpath(p);
        });
      }

      try {
        const res = await request(app)
          .get(`/uploads/documents/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.body.success, false);
        assert.ok(
          res.body.error.code === "PATH_TRAVERSAL_DETECTED" ||
          res.body.error.code === "SYMLINK_NOT_PERMITTED"
        );
      } finally {
        if (fs.existsSync(linkPath)) {
          try { fs.unlinkSync(linkPath); } catch {}
        }
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("rejects document download when file is an internal symlink target pointing inside upload directory with 400", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "internal-symlink-doc.pdf";
      const targetFilename = "real-doc-target.pdf";
      const linkPath = path.join(docsDir, filename);
      const targetPath = path.join(docsDir, targetFilename);
      fs.writeFileSync(targetPath, "INTERNAL_REAL_DOC");

      stubMethod(prisma.educationDocument, "findUnique", async ({ where }) => {
        if (where.storageKey === `documents/${filename}`) {
          return {
            id: DOC_ID,
            storageKey: `documents/${filename}`,
            education: {
              student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
            }
          };
        }
        return null;
      });

      let symlinkCreated = false;
      try {
        fs.symlinkSync(targetPath, linkPath, "file");
        symlinkCreated = true;
      } catch {
        symlinkCreated = false;
      }

      if (!symlinkCreated) {
        const origLstat = fs.lstatSync;
        const origRealpath = fs.realpathSync;
        stubMethod(fs, "lstatSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return {
              isSymbolicLink: () => true,
              isDirectory: () => false,
              isFile: () => true
            };
          }
          return origLstat(p);
        });
        stubMethod(fs, "realpathSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return path.resolve(targetPath);
          }
          return origRealpath(p);
        });
      }

      try {
        const res = await request(app)
          .get(`/uploads/documents/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.body.success, false);
        assert.strictEqual(res.body.error.code, "SYMLINK_NOT_PERMITTED");
      } finally {
        if (fs.existsSync(linkPath)) {
          try { fs.unlinkSync(linkPath); } catch {}
        }
        if (fs.existsSync(targetPath)) {
          try { fs.unlinkSync(targetPath); } catch {}
        }
      }
    });

    it("allows authorized STUDENT to download their own change-request supporting document", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "test-auth-cr.pdf";
      const filePath = path.join(crDir, filename);
      fs.writeFileSync(filePath, "CHANGE_REQUEST_DOC_CONTENT");

      stubMethod(prisma.profileChangeRequest, "findFirst", async ({ where }) => {
        if (where.supportingDocumentKey === `change-requests/${filename}`) {
          return {
            id: "cr-1",
            supportingDocumentKey: `change-requests/${filename}`,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/change-requests/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 200);
        const content = res.text || (Buffer.isBuffer(res.body) ? res.body.toString("utf8") : "");
        assert.strictEqual(content, "CHANGE_REQUEST_DOC_CONTENT");
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("allows authorized FPC from same college to download change-request supporting document", async () => {
      const token = mockAuth("FPC", COLLEGE_ID, null);
      const filename = "test-fpc-cr.pdf";
      const filePath = path.join(crDir, filename);
      fs.writeFileSync(filePath, "FPC_CHANGE_REQUEST_DOC");

      stubMethod(prisma.profileChangeRequest, "findFirst", async ({ where }) => {
        if (where.supportingDocumentKey === `change-requests/${filename}`) {
          return {
            id: "cr-2",
            supportingDocumentKey: `change-requests/${filename}`,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/change-requests/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 200);
        const content = res.text || (Buffer.isBuffer(res.body) ? res.body.toString("utf8") : "");
        assert.strictEqual(content, "FPC_CHANGE_REQUEST_DOC");
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("rejects unauthorized STUDENT attempting to download another student's change-request document with 403", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, OTHER_STUDENT_ID);
      const filename = "other-student-cr.pdf";
      const filePath = path.join(crDir, filename);
      fs.writeFileSync(filePath, "OTHER_STUDENT_CR_SECRET");

      stubMethod(prisma.profileChangeRequest, "findFirst", async ({ where }) => {
        if (where.supportingDocumentKey === `change-requests/${filename}`) {
          return {
            id: "cr-3",
            supportingDocumentKey: `change-requests/${filename}`,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          };
        }
        return null;
      });

      try {
        const res = await request(app)
          .get(`/uploads/change-requests/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 403);
        assert.strictEqual(res.body.success, false);
        assert.strictEqual(res.body.error.code, "FORBIDDEN");
      } finally {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });

    it("returns 404 FILE_NOT_FOUND when change-request file is missing from storage", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "missing-cr-file.pdf";
      const filePath = path.join(crDir, filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

      stubMethod(prisma.profileChangeRequest, "findFirst", async ({ where }) => {
        if (where.supportingDocumentKey === `change-requests/${filename}`) {
          return {
            id: "cr-4",
            supportingDocumentKey: `change-requests/${filename}`,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          };
        }
        return null;
      });

      const res = await request(app)
        .get(`/uploads/change-requests/${filename}`)
        .set("Authorization", `Bearer ${token}`);

      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.error.code, "FILE_NOT_FOUND");
    });

    it("rejects change-request download when file is an external symlink target with 400", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "external-symlink-cr.pdf";
      const linkPath = path.join(crDir, filename);

      const outsideDir = fs.mkdtempSync(path.join(env.uploadDir, "outside-cr-target-"));
      const outsideFile = path.join(outsideDir, "secret-cr-outside.txt");
      fs.writeFileSync(outsideFile, "CONFIDENTIAL_CR_DATA");

      stubMethod(prisma.profileChangeRequest, "findFirst", async ({ where }) => {
        if (where.supportingDocumentKey === `change-requests/${filename}`) {
          return {
            id: "cr-5",
            supportingDocumentKey: `change-requests/${filename}`,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          };
        }
        return null;
      });

      let symlinkCreated = false;
      try {
        fs.symlinkSync(outsideFile, linkPath, "file");
        symlinkCreated = true;
      } catch {
        symlinkCreated = false;
      }

      if (!symlinkCreated) {
        const origLstat = fs.lstatSync;
        const origRealpath = fs.realpathSync;
        stubMethod(fs, "lstatSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return {
              isSymbolicLink: () => true,
              isDirectory: () => false,
              isFile: () => true
            };
          }
          return origLstat(p);
        });
        stubMethod(fs, "realpathSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return path.resolve(outsideFile);
          }
          return origRealpath(p);
        });
      }

      try {
        const res = await request(app)
          .get(`/uploads/change-requests/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.body.success, false);
        assert.ok(
          res.body.error.code === "PATH_TRAVERSAL_DETECTED" ||
          res.body.error.code === "SYMLINK_NOT_PERMITTED"
        );
      } finally {
        if (fs.existsSync(linkPath)) {
          try { fs.unlinkSync(linkPath); } catch {}
        }
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("rejects change-request download when file is an internal symlink target with 400", async () => {
      const token = mockAuth("STUDENT", COLLEGE_ID, STUDENT_ID);
      const filename = "internal-symlink-cr.pdf";
      const targetFilename = "real-cr-target.pdf";
      const linkPath = path.join(crDir, filename);
      const targetPath = path.join(crDir, targetFilename);
      fs.writeFileSync(targetPath, "INTERNAL_REAL_CR_DOC");

      stubMethod(prisma.profileChangeRequest, "findFirst", async ({ where }) => {
        if (where.supportingDocumentKey === `change-requests/${filename}`) {
          return {
            id: "cr-6",
            supportingDocumentKey: `change-requests/${filename}`,
            student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
          };
        }
        return null;
      });

      let symlinkCreated = false;
      try {
        fs.symlinkSync(targetPath, linkPath, "file");
        symlinkCreated = true;
      } catch {
        symlinkCreated = false;
      }

      if (!symlinkCreated) {
        const origLstat = fs.lstatSync;
        const origRealpath = fs.realpathSync;
        stubMethod(fs, "lstatSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return {
              isSymbolicLink: () => true,
              isDirectory: () => false,
              isFile: () => true
            };
          }
          return origLstat(p);
        });
        stubMethod(fs, "realpathSync", (p) => {
          if (path.resolve(p) === path.resolve(linkPath)) {
            return path.resolve(targetPath);
          }
          return origRealpath(p);
        });
      }

      try {
        const res = await request(app)
          .get(`/uploads/change-requests/${filename}`)
          .set("Authorization", `Bearer ${token}`);

        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.body.success, false);
        assert.strictEqual(res.body.error.code, "SYMLINK_NOT_PERMITTED");
      } finally {
        if (fs.existsSync(linkPath)) {
          try { fs.unlinkSync(linkPath); } catch {}
        }
        if (fs.existsSync(targetPath)) {
          try { fs.unlinkSync(targetPath); } catch {}
        }
      }
    });
  });
});
