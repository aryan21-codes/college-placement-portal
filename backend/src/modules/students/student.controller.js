const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const { removeUploadedFileSafe } = require("../../middleware/upload.middleware");
const { normalizeClientIp } = require("../contact-verification/contact-verification.constants");
const studentService = require("./student.service");

function resolveTrustedClientIp(req) {
  // Rely exclusively on Express req.ip (governed by app.set("trust proxy", env.trustProxy)),
  // never reading raw unvalidated X-Forwarded-For headers.
  return normalizeClientIp(req.ip || req.socket?.remoteAddress || null);
}

const getOwnProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.getOwnProfile(req.user.studentId);
  return ApiResponse.ok(res, "Student profile fetched", profile);
});

const updateOwnProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.updateOwnProfile(req.user.studentId, req.body);
  return ApiResponse.ok(res, "Student profile updated", profile);
});

const uploadOwnPhoto = asyncHandler(async (req, res) => {
  try {
    const profile = await studentService.updateOwnProfilePhoto(req.user.studentId, req.file);
    return ApiResponse.ok(res, "Profile photo updated", profile);
  } catch (error) {
    await removeUploadedFileSafe(req.file);
    throw error;
  }
});

const requestContactVerification = asyncHandler(async (req, res) => {
  const result = await studentService.requestContactVerification(
    req.user,
    req.validated.body.fieldName,
    { ipAddress: resolveTrustedClientIp(req) }
  );
  return ApiResponse.ok(res, "Verification challenge issued", result);
});

const resendContactVerification = asyncHandler(async (req, res) => {
  const result = await studentService.resendContactVerification(
    req.user,
    req.validated.body.fieldName,
    { ipAddress: resolveTrustedClientIp(req) }
  );
  return ApiResponse.ok(res, "Verification challenge reissued", result);
});

const confirmContactVerification = asyncHandler(async (req, res) => {
  const profile = await studentService.confirmContactVerification(
    req.user,
    req.validated.body,
    { ipAddress: resolveTrustedClientIp(req) }
  );
  return ApiResponse.ok(res, "Contact field verified", profile);
});

const getContactVerificationStatus = asyncHandler(async (req, res) => {
  const result = await studentService.getContactVerificationStatus(req.user, req.validated.query);
  return ApiResponse.ok(res, "Contact verification status fetched", result);
});

const getOwnEducation = asyncHandler(async (req, res) => {
  const records = await studentService.getOwnEducation(req.user.studentId);
  return ApiResponse.ok(res, "Education records fetched", records);
});

const uploadOwnEducationDocument = asyncHandler(async (req, res) => {
  try {
    const doc = await studentService.uploadEducationDocument(
      req.user.studentId,
      req.user.id,
      req.validated.params.educationId,
      req.validated.body,
      req.file
    );
    return ApiResponse.created(res, "Education document uploaded", doc);
  } catch (error) {
    await removeUploadedFileSafe(req.file);
    throw error;
  }
});

const listStudents = asyncHandler(async (req, res) => {
  const result = await studentService.listStudents(req.user, req.validated.query);
  return ApiResponse.ok(res, "Students fetched", result.items, result.meta);
});

const getStudentById = asyncHandler(async (req, res) => {
  const student = await studentService.getStudentDetailsForReviewer(
    req.user,
    req.validated.params.id
  );
  return ApiResponse.ok(res, "Student profile fetched", student);
});

const createStudent = asyncHandler(async (req, res) => {
  const student = await studentService.createStudent(req.user, req.validated.body);
  return ApiResponse.created(res, "Student created successfully", student);
});

const updateRestrictedStudentInfo = asyncHandler(async (req, res) => {
  const student = await studentService.updateRestrictedStudentInfo(
    req.user,
    req.validated.params.id,
    req.validated.body,
    req.ip
  );
  return ApiResponse.ok(res, "Restricted student information updated with audit log", student);
});

const updateFieldPolicy = asyncHandler(async (req, res) => {
  const student = await studentService.updateFieldPolicy(
    req.user,
    req.validated.params.id,
    req.validated.body,
    req.ip
  );
  return ApiResponse.ok(res, "Profile field policy updated", student);
});

const verifyStudentEducation = asyncHandler(async (req, res) => {
  const education = await studentService.verifyStudentEducation(
    req.user,
    req.validated.params.id,
    req.validated.params.educationId,
    req.validated.body,
    req.ip
  );
  return ApiResponse.ok(res, "Education verification status updated", education);
});

const verifyStudentDocument = asyncHandler(async (req, res) => {
  const document = await studentService.verifyStudentDocument(
    req.user,
    req.validated.params.id,
    req.validated.params.documentId,
    req.validated.body,
    req.ip
  );
  return ApiResponse.ok(res, "Document verification status updated", document);
});

const getStudentAuditLogs = asyncHandler(async (req, res) => {
  const logs = await studentService.getStudentAuditLogs(req.user, req.validated.params.id);
  return ApiResponse.ok(res, "Student audit logs fetched", logs);
});

module.exports = {
  getOwnProfile,
  updateOwnProfile,
  uploadOwnPhoto,
  requestContactVerification,
  resendContactVerification,
  confirmContactVerification,
  getContactVerificationStatus,
  getOwnEducation,
  uploadOwnEducationDocument,
  listStudents,
  getStudentById,
  createStudent,
  updateRestrictedStudentInfo,
  updateFieldPolicy,
  verifyStudentEducation,
  verifyStudentDocument,
  getStudentAuditLogs
};
