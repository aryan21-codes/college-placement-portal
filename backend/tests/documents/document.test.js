const { describe, it, afterEach, before } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");

const {
  normalizeDocumentType,
  normalizeDocumentInput,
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
        file_url: "https://storage.example.com/documents/10th_marks.pdf",
        uploaded_by: "Rahul Sharma",
        file_size: 312000,
        mime_type: "application/pdf"
      };

      const res = validateCreateDocument(payload);
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.errors.length, 0);
      assert.strictEqual(res.data.fileName, "10TH MARKS CARD_co....pdf");
      assert.strictEqual(res.data.fileUrl, "https://storage.example.com/documents/10th_marks.pdf");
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
        file_url: "https://example.com/test.pdf",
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

    it("creates document metadata for authenticated student using prisma.educationDocument", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      stubMethod(prisma.educationDocument, "create", async ({ data }) => ({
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
      }));

      const res = await request(app)
        .post("/api/documents")
        .set("Authorization", `Bearer ${token}`)
        .send({
          educationId: EDUCATION_ID,
          documentType: "CLASS_10_MARKSHEET",
          fileName: "marksheet.pdf",
          fileUrl: "https://storage.example.com/marksheet.pdf",
          fileSize: 204800,
          mimeType: "application/pdf"
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.id, DOC_ID);
      assert.strictEqual(res.body.data.documentType, "CLASS_10_MARKSHEET");
      assert.strictEqual(res.body.data.studentId, STUDENT_ID);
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

    it("strictly ignores client-supplied storageKey and generates server-side UUID key", async () => {
      const token = mockAuth("STUDENT");

      stubMethod(prisma.education, "findUnique", async () => ({
        id: EDUCATION_ID,
        studentId: STUDENT_ID,
        student: { id: STUDENT_ID, collegeId: COLLEGE_ID }
      }));

      let capturedStorageKey = null;
      stubMethod(prisma.educationDocument, "create", async ({ data }) => {
        capturedStorageKey = data.storageKey;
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
        .send({
          educationId: EDUCATION_ID,
          documentType: "CLASS_10_MARKSHEET",
          fileName: "marksheet.pdf",
          fileUrl: "https://storage.example.com/marksheet.pdf",
          storageKey: "../../../etc/shadow", // Client-supplied malicious storageKey
          fileSize: 1024,
          mimeType: "application/pdf"
        });

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      // Malicious client storage key must be ignored completely
      assert.notStrictEqual(capturedStorageKey, "../../../etc/shadow");
      assert.ok(capturedStorageKey.startsWith("documents/"));
      assert.ok(!capturedStorageKey.includes(".."));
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
