const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  normalizeDocumentType,
  normalizeDocumentInput,
  formatDocumentResponse,
  validateCreateDocument,
  validateUpdateDocument,
  VALID_DOCUMENT_TYPES
} = require("../../src/modules/documents/document.validation");

describe("Module 6: Document Management Tests", () => {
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
});

