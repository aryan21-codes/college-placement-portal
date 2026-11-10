const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const env = require("./config/env");
const prisma = require("./config/prisma");
const apiRouter = require("./routes");
const authenticate = require("./middleware/auth.middleware");
const { assertCollegeAccess } = require("./middleware/role.middleware");
const notFoundMiddleware = require("./middleware/not-found.middleware");
const errorMiddleware = require("./middleware/error.middleware");
const ApiError = require("./utils/ApiError");
const asyncHandler = require("./utils/asyncHandler");

function createApp({ trustProxy = env.trustProxy } = {}) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy);
  app.use(
    cors({
      origin: env.corsOrigin === "*" ? true : env.corsOrigin.split(",").map((item) => item.trim()),
      credentials: true
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  // Public static serving only for profile photos
  app.use(
    "/uploads/profile-photos",
    express.static(path.join(env.uploadDir, "profile-photos"))
  );

  // Protected file downloads for PII documents
  app.get(
    "/uploads/documents/:filename",
    authenticate,
    createProtectedUploadHandler({
      subdir: "documents",
      lookupStudentScope: async (storageKey) => {
        const doc = await prisma.educationDocument.findUnique({
          where: { storageKey },
          include: {
            education: {
              include: { student: { select: { id: true, collegeId: true } } }
            }
          }
        });
        return doc?.education?.student ?? null;
      }
    })
  );

  app.get(
    "/uploads/change-requests/:filename",
    authenticate,
    createProtectedUploadHandler({
      subdir: "change-requests",
      lookupStudentScope: async (storageKey) => {
        const request = await prisma.profileChangeRequest.findFirst({
          where: { supportingDocumentKey: storageKey },
          include: { student: { select: { id: true, collegeId: true } } }
        });
        return request?.student ?? null;
      }
    })
  );

  app.use("/api", apiRouter);

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}

function createProtectedUploadHandler({ subdir, lookupStudentScope }) {
  return asyncHandler(async (req, res) => {
    const safeFilename = path.basename(req.params.filename);
    const storageKey = `${subdir}/${safeFilename}`;
    const student = await lookupStudentScope(storageKey);

    if (!student) {
      throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (req.user.role === "STUDENT") {
      if (student.id !== req.user.studentId) {
        throw ApiError.forbidden("You can only access your own documents", "FORBIDDEN");
      }
    } else {
      assertCollegeAccess(req.user, student.collegeId);
    }

    const filePath = path.join(env.uploadDir, subdir, safeFilename);
    if (!fs.existsSync(filePath)) {
      throw ApiError.notFound("Document file missing from storage", "FILE_NOT_FOUND");
    }

    res.sendFile(filePath);
  });
}

const app = createApp();
app.createApp = createApp;

module.exports = app;
