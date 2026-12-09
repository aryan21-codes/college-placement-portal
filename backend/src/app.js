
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
const { resolveSafeUploadPath } = require("./utils/storage");

function createApp({ trustProxy = env.trustProxy } = {}) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy);

  // CORS configuration (supports "*", comma-separated origins, and wildcard subdomains like https://*.vercel.app)
  const rawCorsOrigin = String(env.corsOrigin || "*").trim();
  const originRules =
    rawCorsOrigin === "*"
      ? []
      : rawCorsOrigin
          .split(",")
          .map((item) => item.trim().replace(/\/+$/, ""))
          .filter(Boolean);

  const corsOriginOption =
    rawCorsOrigin === "*"
      ? true
      : (requestOrigin, callback) => {
          // Allow non-browser / same-origin requests without an Origin header (e.g. Render health checks, curl)
          if (!requestOrigin) {
            return callback(null, true);
          }
          const normalized = requestOrigin.replace(/\/+$/, "");
          const isAllowed = originRules.some((rule) => {
            if (rule === normalized) return true;
            if (rule.includes("*")) {
              const escaped = rule
                .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
                .replace(/\*/g, "[^/]+");
              return new RegExp(`^${escaped}$`).test(normalized);
            }
            return false;
          });
          return callback(null, isAllowed);
        };

  app.use(
    cors({
      origin: corsOriginOption,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "ngrok-skip-browser-warning"],
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  // Public health check
  app.get("/health", asyncHandler(async (req, res) => {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      message: "College Placement Portal backend is running",
      database: "connected",
    });
  }));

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
              include: {
                student: {
                  select: { id: true, collegeId: true },
                },
              },
            },
          },
        });

        return doc?.education?.student ?? null;
      },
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
          include: {
            student: {
              select: { id: true, collegeId: true },
            },
          },
        });

        return request?.student ?? null;
      },
    })
  );

  // Main API routes
  app.use("/api", apiRouter);

  // Integrated single-frontend serving (placement-frontend/dist at /)
  const placementDistDir = path.resolve(__dirname, "../../placement-frontend/dist");
  if (fs.existsSync(placementDistDir)) {
    app.use(express.static(placementDistDir));
    app.get(/^(?!\/(?:api|uploads|health)(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(placementDistDir, "index.html"));
    });
  }

  // 404 and global error handling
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
      throw ApiError.notFound(
        "Document not found",
        "DOCUMENT_NOT_FOUND"
      );
    }

    if (req.user.role === "STUDENT") {
      if (student.id !== req.user.studentId) {
        throw ApiError.forbidden(
          "You can only access your own documents",
          "FORBIDDEN"
        );
      }
    } else {
      assertCollegeAccess(req.user, student.collegeId);
    }

    // Secure path resolution: enforces canonical containment, rejects internal/external symlinks, and verifies regular file
    const filePath = resolveSafeUploadPath(storageKey, env.uploadDir, { mustBeFile: true });

    if (!fs.existsSync(filePath)) {
      throw ApiError.notFound(
        "Document file missing from storage",
        "FILE_NOT_FOUND"
      );
    }

    res.sendFile(filePath);
  });
}

const app = createApp();
app.createApp = createApp;

module.exports = app;
