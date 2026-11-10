const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const { removeUploadedFileSafe } = require("../../middleware/upload.middleware");
const requestService = require("./request.service");

const createChangeRequest = asyncHandler(async (req, res) => {
  try {
    const created = await requestService.createChangeRequest(
      req.user.studentId,
      req.validated.body,
      req.file
    );
    return ApiResponse.created(res, "Profile change request submitted", created);
  } catch (error) {
    await removeUploadedFileSafe(req.file);
    throw error;
  }
});

const listOwnChangeRequests = asyncHandler(async (req, res) => {
  const result = await requestService.listOwnChangeRequests(
    req.user.studentId,
    req.validated.query
  );
  return ApiResponse.ok(res, "Profile change requests fetched", result.items, result.meta);
});

const listChangeRequests = asyncHandler(async (req, res) => {
  const result = await requestService.listChangeRequestsForReviewer(
    req.user,
    req.validated.query
  );
  return ApiResponse.ok(res, "Profile change requests fetched", result.items, result.meta);
});

const getChangeRequestById = asyncHandler(async (req, res) => {
  const request = await requestService.getChangeRequestById(req.user, req.validated.params.id);
  return ApiResponse.ok(res, "Profile change request fetched", request);
});

const reviewChangeRequest = asyncHandler(async (req, res) => {
  const reviewed = await requestService.reviewChangeRequest(
    req.user,
    req.validated.params.id,
    req.validated.body,
    req.ip
  );
  return ApiResponse.ok(
    res,
    `Profile change request ${reviewed.status.toLowerCase()}`,
    reviewed
  );
});

module.exports = {
  createChangeRequest,
  listOwnChangeRequests,
  listChangeRequests,
  getChangeRequestById,
  reviewChangeRequest
};
