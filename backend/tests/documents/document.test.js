const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");

const prisma = require("../../src/config/prisma");
const documentService = require("../../src/modules/documents/document.service");
const documentController = require("../../src/modules/documents/document.controller");
const {
  normalizeDocumentType,
  normalizeDocumentInput,
  normalizeDocumentUpdateInput,
  formatDocumentResponse,
  validateCreateDocument,
  validateUpdateDocument,
  VALID_DOCUMENT_TYPES
} = require("../../src/modules/documents/document.validation");

// Helper to mock Express req and res objects
function mockReqRes(reqOptions = {}) {
  const req = {
    params: {},
    query: {},
    body: {},
    headers: {},
    user: null,
    ...reqOptions
  };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
  return { req, res };
}

// Stub management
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

  describe("Scenario 16: Create document metadata linked to education and semester result", () => {
    it("should create document metadata and return 201 with linked education and semester result", async () => {
      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-1",
        studentId: "student-1"
      }));

      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: "sem-1",
        educationId: "edu-1",
        education: { id: "edu-1", studentId: "student-1" }
      }));

      stubMethod(prisma.document, "create", async ({ data }) => ({
        id: "doc-uuid-1",
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
        education: { id: "edu-1", institutionName: "CMRIT" },
        semesterResult: { id: "sem-1", semester: 1 }
      }));

      const { req, res } = mockReqRes({
        body: {
          education_id: "edu-1",
          semester_result_id: "sem-1",
          student_id: "student-1",
          document_type: "SEMESTER_MARKSHEET",
          file_name: "sem1_marksheet.pdf",
          file_url: "https://storage.example.com/sem1.pdf"
        }
      });

      await documentController.createDocument(req, res);

      assert.strictEqual(res.statusCode, 201);
      assert.strictEqual(res.body.education_id, "edu-1");
      assert.strictEqual(res.body.semester_result_id, "sem-1");
      assert.strictEqual(res.body.document_type, "SEMESTER_MARKSHEET");
      assert.strictEqual(res.body.file_name, "sem1_marksheet.pdf");
    });
  });

  describe("Scenario 17: Update document metadata preserving existing relationships when omitted", () => {
    it("should preserve existing educationId and semesterResultId in normalizeDocumentUpdateInput when omitted", () => {
      const updatePayload = {
        file_name: "renamed_marksheet.pdf"
      };

      const normalized = normalizeDocumentUpdateInput(updatePayload);
      assert.strictEqual(normalized.fileName, "renamed_marksheet.pdf");
      assert.strictEqual(normalized.educationId, undefined);
      assert.strictEqual(normalized.semesterResultId, undefined);
      assert.strictEqual(normalized.studentId, undefined);
    });

    it("should update document metadata in database without clearing omitted associations", async () => {
      let passedUpdatePayload = null;

      stubMethod(prisma.document, "findUnique", async () => ({
        id: "doc-uuid-1",
        educationId: "edu-existing-1",
        semesterResultId: "sem-existing-1",
        studentId: "student-existing-1",
        fileName: "old_name.pdf",
        documentType: "SEMESTER_MARKSHEET"
      }));

      stubMethod(prisma.document, "update", async ({ data }) => {
        passedUpdatePayload = data;
        return {
          id: "doc-uuid-1",
          educationId: "edu-existing-1",
          semesterResultId: "sem-existing-1",
          studentId: "student-existing-1",
          fileName: data.fileName,
          documentType: "SEMESTER_MARKSHEET",
          createdAt: new Date(),
          updatedAt: new Date()
        };
      });

      const { req, res } = mockReqRes({
        params: { id: "doc-uuid-1" },
        body: { fileName: "new_name.pdf" }
      });

      await documentController.updateDocument(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(passedUpdatePayload.fileName, "new_name.pdf");
      assert.strictEqual(passedUpdatePayload.educationId, undefined);
      assert.strictEqual(passedUpdatePayload.semesterResultId, undefined);
      assert.strictEqual(res.body.education_id, "edu-existing-1");
      assert.strictEqual(res.body.semester_result_id, "sem-existing-1");
    });
  });

  describe("Scenario 18: Reject document update with non-existent educationId (404)", () => {
    it("should return 404 when updating with a non-existent educationId", async () => {
      stubMethod(prisma.document, "findUnique", async () => ({
        id: "doc-uuid-1",
        educationId: "edu-1",
        semesterResultId: null,
        studentId: null
      }));

      stubMethod(prisma.education, "findUnique", async () => null); // not found

      const { req, res } = mockReqRes({
        params: { id: "doc-uuid-1" },
        body: { educationId: "nonexistent-edu-id" }
      });

      await documentController.updateDocument(req, res);

      assert.strictEqual(res.statusCode, 404);
      assert.ok(res.body.message.includes("education record not found"));
    });
  });

  describe("Scenario 19: Reject document update with non-existent semesterResultId (404)", () => {
    it("should return 404 when updating with a non-existent semesterResultId", async () => {
      stubMethod(prisma.document, "findUnique", async () => ({
        id: "doc-uuid-1",
        educationId: "edu-1",
        semesterResultId: null,
        studentId: null
      }));

      stubMethod(prisma.semesterResult, "findUnique", async () => null); // not found

      const { req, res } = mockReqRes({
        params: { id: "doc-uuid-1" },
        body: { semesterResultId: "nonexistent-sem-id" }
      });

      await documentController.updateDocument(req, res);

      assert.strictEqual(res.statusCode, 404);
      assert.ok(res.body.message.includes("semester result not found"));
    });
  });

  describe("Scenario 20: Reject document update with inconsistent student/education/semester associations (400)", () => {
    it("should return 400 when semester result does not belong to the specified education record", async () => {
      stubMethod(prisma.document, "findUnique", async () => ({
        id: "doc-uuid-1",
        educationId: "edu-1",
        semesterResultId: "sem-1",
        studentId: "student-1"
      }));

      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-TARGET-1",
        studentId: "student-1"
      }));

      // Semester result belongs to a different education record edu-OTHER-2
      stubMethod(prisma.semesterResult, "findUnique", async () => ({
        id: "sem-TARGET-2",
        educationId: "edu-OTHER-2",
        education: { id: "edu-OTHER-2", studentId: "student-1" }
      }));

      const { req, res } = mockReqRes({
        params: { id: "doc-uuid-1" },
        body: {
          educationId: "edu-TARGET-1",
          semesterResultId: "sem-TARGET-2"
        }
      });

      await documentController.updateDocument(req, res);

      assert.strictEqual(res.statusCode, 400);
      assert.ok(
        res.body.message.includes("does not belong to the specified education record")
      );
    });

    it("should return 400 when education record does not belong to the specified student", async () => {
      stubMethod(prisma.document, "findUnique", async () => ({
        id: "doc-uuid-1",
        educationId: "edu-1",
        semesterResultId: null,
        studentId: null
      }));

      stubMethod(prisma.education, "findUnique", async () => ({
        id: "edu-1",
        studentId: "student-OWNER-1"
      }));

      stubMethod(prisma.student, "findUnique", async () => ({
        id: "student-DIFFERENT-2"
      }));

      const { req, res } = mockReqRes({
        params: { id: "doc-uuid-1" },
        body: {
          educationId: "edu-1",
          studentId: "student-DIFFERENT-2"
        }
      });

      await documentController.updateDocument(req, res);

      assert.strictEqual(res.statusCode, 400);
      assert.ok(
        res.body.message.includes("does not belong to the specified student")
      );
    });
  });

  describe("Scenario 21: GET /api/documents/student/:studentId returns documents for valid student and 404 for non-existent student", () => {
    it("should return 200 with formatted documents list when student exists", async () => {
      stubMethod(prisma.student, "findUnique", async () => ({
        id: "student-123",
        name: "Rahul Sharma",
        usn: "1CR23IS058"
      }));

      stubMethod(prisma.document, "findMany", async () => [
        {
          id: "doc-1",
          studentId: "student-123",
          educationId: "edu-1",
          semesterResultId: "sem-1",
          documentType: "CLASS_10_MARKSHEET",
          fileName: "10th.pdf",
          fileUrl: "https://storage.com/10th.pdf",
          fileSize: 1024,
          mimeType: "application/pdf",
          uploadedBy: "Rahul",
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: "doc-2",
          studentId: "student-123",
          educationId: "edu-2",
          semesterResultId: null,
          documentType: "CLASS_12_MARKSHEET",
          fileName: "12th.pdf",
          fileUrl: "https://storage.com/12th.pdf",
          fileSize: 2048,
          mimeType: "application/pdf",
          uploadedBy: "Rahul",
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ]);

      const { req, res } = mockReqRes({
        params: { studentId: "student-123" }
      });

      await documentController.getDocumentsByStudent(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(Array.isArray(res.body), true);
      assert.strictEqual(res.body.length, 2);
      assert.strictEqual(res.body[0].file_name, "10th.pdf");
      assert.strictEqual(res.body[0].fileName, "10th.pdf");
      assert.strictEqual(res.body[1].file_name, "12th.pdf");
      assert.strictEqual(res.body[1].fileName, "12th.pdf");
    });

    it("should return 200 with empty array [] when student exists but has no documents", async () => {
      stubMethod(prisma.student, "findUnique", async () => ({
        id: "student-456",
        name: "Anita",
        usn: "1CR23IS059"
      }));

      stubMethod(prisma.document, "findMany", async () => []);

      const { req, res } = mockReqRes({
        params: { studentId: "student-456" }
      });

      await documentController.getDocumentsByStudent(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(Array.isArray(res.body), true);
      assert.strictEqual(res.body.length, 0);
    });

    it("should return 404 Not Found when student does not exist", async () => {
      stubMethod(prisma.student, "findUnique", async () => null);

      const { req, res } = mockReqRes({
        params: { studentId: "nonexistent-student-uuid" }
      });

      await documentController.getDocumentsByStudent(req, res);

      assert.strictEqual(res.statusCode, 404);
      assert.ok(res.body.message.includes("Student not found"));
    });
  });

  describe("Physical File Protection on Metadata Deletion", () => {
    it("should delete metadata from database without deleting physical binary files", async () => {
      stubMethod(prisma.document, "findUnique", async () => ({
        id: "doc-1",
        fileName: "marksheet.pdf",
        fileUrl: "https://storage.example.com/marksheet.pdf"
      }));

      let dbDeleteCalled = false;
      stubMethod(prisma.document, "delete", async ({ where }) => {
        dbDeleteCalled = true;
        return { id: where.id };
      });

      const { req, res } = mockReqRes({
        params: { id: "doc-1" }
      });

      await documentController.deleteDocument(req, res);

      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(dbDeleteCalled, true);
      assert.strictEqual(res.body.documentId, "doc-1");
      assert.ok(res.body.message.includes("Document metadata deleted successfully"));
    });
  });
});
