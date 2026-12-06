const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");
const {
  uploadEducationDocument,
  uploadProfilePhoto
} = require("../../middleware/upload.middleware");
const { createSectionRouter } = require("../profile-sections/profile-sections.routes");
const studentController = require("./student.controller");
const workExperienceRoutes = require("../work-experience/work-experience.routes");
const {
  studentIdParamSchema,
  uploadDocumentValidationSchema,
  verifyEducationValidationSchema,
  verifyDocumentValidationSchema,
  listStudentsQuerySchema,
  updateOwnProfileSchema,
  createStudentSchema,
  restrictedEditSchema,
  updateFieldPolicySchema,
  requestContactVerificationSchema,
  resendContactVerificationSchema,
  confirmContactVerificationSchema,
  getContactVerificationStatusSchema
} = require("./student.validation");

const router = express.Router();

router.use(authenticate);

// Student self-service routes (must come before /:id parameter routes)
router.get("/me", requireRoles("STUDENT"), studentController.getOwnProfile);

router.patch(
  "/me/profile",
  requireRoles("STUDENT"),
  validate(updateOwnProfileSchema),
  studentController.updateOwnProfile
);

router.post(
  "/me/photo",
  requireRoles("STUDENT"),
  uploadProfilePhoto,
  studentController.uploadOwnPhoto
);

router.get(
  "/me/verification/status",
  requireRoles("STUDENT"),
  validate(getContactVerificationStatusSchema),
  studentController.getContactVerificationStatus
);

router.post(
  "/me/verification/request",
  requireRoles("STUDENT"),
  validate(requestContactVerificationSchema),
  studentController.requestContactVerification
);

router.post(
  "/me/verification/resend",
  requireRoles("STUDENT"),
  validate(resendContactVerificationSchema),
  studentController.resendContactVerification
);

router.post(
  "/me/verification/confirm",
  requireRoles("STUDENT"),
  validate(confirmContactVerificationSchema),
  studentController.confirmContactVerification
);

router.get("/me/education", requireRoles("STUDENT"), studentController.getOwnEducation);

// Student self-service internship & work experience routes
router.use("/me/experience", workExperienceRoutes);
router.use("/me/work-experience", workExperienceRoutes);

router.post(
  "/me/education/:educationId/documents",
  requireRoles("STUDENT"),
  uploadEducationDocument,
  validate(uploadDocumentValidationSchema),
  studentController.uploadOwnEducationDocument
);

// Student Profile Sections: Technical Skills, Languages & Subjects
router.use("/me/skills", createSectionRouter("skills"));
router.use("/me/languages", createSectionRouter("languages"));
router.use("/me/subjects", createSectionRouter("subjects"));

// FPC / Admin routes
router.get(
  "/",
  requireRoles("FPC", "ADMIN"),
  validate(listStudentsQuerySchema),
  studentController.listStudents
);

router.post(
  "/",
  requireRoles("FPC", "ADMIN"),
  validate(createStudentSchema),
  studentController.createStudent
);

router.get(
  "/:id",
  requireRoles("FPC", "ADMIN"),
  validate(studentIdParamSchema),
  studentController.getStudentById
);

router.patch(
  "/:id/restricted",
  requireRoles("FPC", "ADMIN"),
  validate(restrictedEditSchema),
  studentController.updateRestrictedStudentInfo
);

router.patch(
  "/:id/field-policy",
  requireRoles("FPC", "ADMIN"),
  validate(updateFieldPolicySchema),
  studentController.updateFieldPolicy
);

router.patch(
  "/:id/education/:educationId/verify",
  requireRoles("FPC", "ADMIN"),
  validate(verifyEducationValidationSchema),
  studentController.verifyStudentEducation
);

router.patch(
  "/:id/documents/:documentId/verify",
  requireRoles("FPC", "ADMIN"),
  validate(verifyDocumentValidationSchema),
  studentController.verifyStudentDocument
);

router.get(
  "/:id/audit-logs",
  requireRoles("FPC", "ADMIN"),
  validate(studentIdParamSchema),
  studentController.getStudentAuditLogs
);

module.exports = router;
