const multer = require("multer");
const path = require("path");

const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function isPdfMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return false;
  }
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

const pdfUploader = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_SIZE_BYTES,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();

    if (mime !== "application/pdf" || ext !== ".pdf") {
      const err = new Error("Only valid PDF files (.pdf) are allowed.");
      err.code = "INVALID_FILE_TYPE";
      return cb(err);
    }

    return cb(null, true);
  }
});

function uploadPdfSingle(fieldName = "file", { required = false } = {}) {
  return function handlePdfUpload(req, res, next) {
    const contentType = (req.headers["content-type"] || "").toLowerCase();

    if (!contentType.includes("multipart/form-data")) {
      if (required) {
        return res.status(400).json({
          message: "Please upload a PDF file using multipart/form-data."
        });
      }
      return next();
    }

    pdfUploader.single(fieldName)(req, res, (err) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            message: "PDF file is too large. Maximum allowed size is 10 MB."
          });
        }
        if (err.code === "INVALID_FILE_TYPE") {
          return res.status(400).json({ message: err.message });
        }
        return res.status(400).json({
          message: err.message || "Invalid file upload."
        });
      }

      if (required && !req.file) {
        return res.status(400).json({
          message: "Please select a PDF file to upload."
        });
      }

      if (req.file && !isPdfMagicBytes(req.file.buffer)) {
        return res.status(400).json({
          message: "The uploaded file does not appear to be a valid PDF document."
        });
      }

      return next();
    });
  };
}

module.exports = {
  MAX_PDF_SIZE_BYTES,
  isPdfMagicBytes,
  uploadPdfSingle
};
