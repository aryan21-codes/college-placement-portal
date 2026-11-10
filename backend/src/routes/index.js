const express = require("express");
const healthRoutes = require("../modules/health/health.routes");
const authRoutes = require("../modules/auth/auth.routes");
const studentRoutes = require("../modules/students/student.routes");
const profileRequestRoutes = require("../modules/profile-requests/request.routes");
const identityVerificationRoutes = require("../modules/identity-verification/identity-verification.routes");
const companyRoutes = require("./company.routes");
const placementRoutes = require("./placement.routes");

const router = express.Router();

router.use("/", healthRoutes);
router.use("/auth", authRoutes);
router.use("/students", studentRoutes);
router.use("/profile-requests", profileRequestRoutes);
router.use("/identity-verification", identityVerificationRoutes);
router.use("/companies", companyRoutes);
router.use("/placements", placementRoutes);

module.exports = router;
