const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const applicationService = require("./application.service");

const getDrives = asyncHandler(async (req, res) => {
  const drives = await applicationService.listAvailableDrives(req.user);
  return ApiResponse.ok(res, "Placement drives retrieved successfully", drives);
});

const createApplication = asyncHandler(async (req, res) => {
  const application = await applicationService.applyToDrive(
    req.user,
    req.validated.body.driveId
  );
  return ApiResponse.created(res, "Application submitted successfully", application);
});

const getMyApplications = asyncHandler(async (req, res) => {
  const applications = await applicationService.getMyApplications(req.user);
  return ApiResponse.ok(res, "Applications retrieved successfully", applications);
});

const withdrawApplication = asyncHandler(async (req, res) => {
  const updated = await applicationService.withdrawApplication(req.user, req.params.id);
  return ApiResponse.ok(res, "Application withdrawn successfully", updated);
});

module.exports = {
  getDrives,
  createApplication,
  getMyApplications,
  withdrawApplication
};
