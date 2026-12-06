
const express = require("express");
const healthRoutes = require("../modules/health/health.routes");
const authRoutes = require("../modules/auth/auth.routes");
const studentRoutes = require("../modules/students/student.routes");
const profileRequestRoutes = require("../modules/profile-requests/request.routes");
const identityVerificationRoutes = require("../modules/identity-verification/identity-verification.routes");
const companyRoutes = require("./company.routes");
const placementRoutes = require("./placement.routes");
const jobRoutes = require("./job.routes");
const documentRoutes = require("../modules/documents/document.routes");
const semesterRoutes = require("../modules/semester-results/semester.routes");
const educationRoutes = require("../modules/education/education.routes");
const workExperienceRoutes = require("../modules/work-experience/work-experience.routes");
const { createSectionRouter } = require("../modules/profile-sections/profile-sections.routes");
const applicationRoutes = require("../modules/applications/application.routes");

const router = express.Router();

router.use("/", healthRoutes);
router.use("/auth", authRoutes);
router.use("/students", studentRoutes);
router.use("/profile-requests", profileRequestRoutes);
router.use("/identity-verification", identityVerificationRoutes);
router.use("/companies", companyRoutes);
router.use("/placements", placementRoutes);
router.use("/jobs", jobRoutes);
router.use("/applications", applicationRoutes);
router.use("/documents", documentRoutes);
router.use("/semester-results", semesterRoutes);
router.use("/education", educationRoutes);
router.use("/work-experience", workExperienceRoutes);
router.use("/internships", workExperienceRoutes);
router.use("/experience", workExperienceRoutes);
router.use("/skills", createSectionRouter("skills"));
router.use("/languages", createSectionRouter("languages"));
router.use("/subjects", createSectionRouter("subjects"));

module.exports = router;
