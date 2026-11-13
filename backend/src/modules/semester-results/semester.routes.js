const express = require("express");
const router = express.Router();
const authenticate = require("../../middleware/auth.middleware");

// Optional auth middleware: attach req.user if Authorization header is present
function optionalAuth(req, res, next) {
  if (req.user) return next();
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authenticate(req, res, next);
  }
  next();
}

router.use(optionalAuth);

const {
  createSemesterResult,
  bulkUpsertSemesterResults,
  getSemesterResultsByEducation,
  getSemesterResultById,
  updateSemesterResult,
  deleteSemesterResult
} = require("./semester.controller");

router.post("/", createSemesterResult);
router.post("/bulk", bulkUpsertSemesterResults);
router.get("/education/:educationId", getSemesterResultsByEducation);
router.get("/:id", getSemesterResultById);
router.put("/:id", updateSemesterResult);
router.delete("/:id", deleteSemesterResult);

module.exports = router;

