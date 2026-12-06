const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");

const DOCUMENT_MIME_EXTENSIONS = Object.freeze({
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
});

const IMAGE_MIME_EXTENSIONS = Object.freeze({
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
});

function ensureDir(dirPath) {
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  const lstat = fs.lstatSync(resolved);
  if (!lstat.isDirectory()) {
    throw ApiError.internal(`Upload target path is not a directory: ${dirPath}`, "INVALID_UPLOAD_DIRECTORY");
  }
  if (lstat.isSymbolicLink()) {
    throw ApiError.internal(`Upload target path cannot be a symbolic link: ${dirPath}`, "SYMLINK_NOT_PERMITTED");
  }

  // Ensure resolved path is strictly contained within uploadDir
  const canonicalBase = fs.realpathSync(path.resolve(env.uploadDir));
  const canonicalTarget = fs.realpathSync(resolved);
  const relative = path.relative(canonicalBase, canonicalTarget);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw ApiError.internal("Upload target escapes base upload directory", "PATH_TRAVERSAL_DETECTED");
  }
}

function createSingleUploadMiddleware({
  subdir,
  fieldName,
  allowedMimeExtensions,
  onlyMultipart = false
}) {
  const targetDir = path.join(env.uploadDir, subdir);

  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      try {
        ensureDir(targetDir);
        cb(null, targetDir);
      } catch (error) {
        cb(error);
      }
    },
    filename(_req, file, cb) {
      const ext = allowedMimeExtensions[file.mimetype] || path.extname(file.originalname).toLowerCase();
      const safeName = `${crypto.randomUUID()}${ext}`;
      cb(null, safeName);
    }
  });

  const fileFilter = (_req, file, cb) => {
    const expectedExt = allowedMimeExtensions[file.mimetype];
    if (!expectedExt) {
      return cb(
        ApiError.badRequest(
          `Unsupported file type: ${file.mimetype}. Allowed types: ${Object.keys(allowedMimeExtensions).join(", ")}`,
          null,
          "INVALID_FILE_TYPE"
        )
      );
    }

    const originalExt = path.extname(file.originalname || "").toLowerCase();
    const validJpegAliases = expectedExt === ".jpg" && originalExt === ".jpeg";
    if (originalExt && originalExt !== expectedExt && !validJpegAliases) {
      return cb(
        ApiError.badRequest(
          "File extension does not match file MIME type",
          null,
          "FILE_EXTENSION_MISMATCH"
        )
      );
    }

    return cb(null, true);
  };

  const uploader = multer({
    storage,
    fileFilter,
    limits: {
      fileSize: env.maxFileSizeBytes,
      files: 1
    }
  }).single(fieldName);

  return function uploadMiddleware(req, res, next) {
    if (onlyMultipart && !req.is("multipart/form-data")) {
      return next();
    }

    uploader(req, res, (error) => {
      if (error) {
        return next(error);
      }
      if (req.file) {
        req.file.storageKey = `${subdir}/${req.file.filename}`;
        req.file.publicUrl = `/uploads/${subdir}/${req.file.filename}`;
      }
      return next();
    });
  };
}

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

/**
 * Deletes a previously uploaded file if a downstream check or transaction fails.
 */
async function removeUploadedFileSafe(file) {
  if (!file || !file.path) {
    return;
  }
  try {
    await fs.promises.unlink(file.path);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Failed to remove orphaned upload:", error.message);
    }
  }
}

const uploadEducationDocument = createSingleUploadMiddleware({
  subdir: "documents",
  fieldName: "file",
  allowedMimeExtensions: DOCUMENT_MIME_EXTENSIONS,
  onlyMultipart: false
});

const uploadSupportingDocument = createSingleUploadMiddleware({
  subdir: "change-requests",
  fieldName: "supportingDocument",
  allowedMimeExtensions: DOCUMENT_MIME_EXTENSIONS,
  onlyMultipart: true
});

const uploadProfilePhoto = createSingleUploadMiddleware({
  subdir: "profile-photos",
  fieldName: "photo",
  allowedMimeExtensions: IMAGE_MIME_EXTENSIONS,
  onlyMultipart: false
});

module.exports = {
  uploadEducationDocument,
  uploadSupportingDocument,
  uploadProfilePhoto,
  removeUploadedFileSafe,
  DOCUMENT_MIME_EXTENSIONS,
  IMAGE_MIME_EXTENSIONS,
  MAX_PDF_SIZE_BYTES,
  isPdfMagicBytes,
  uploadPdfSingle
};
