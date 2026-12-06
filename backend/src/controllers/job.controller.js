const prisma = require("../config/prisma");
const { extractJobDraftFromPdf } = require("../services/pdf-extractor");
const { isPdfMagicBytes } = require("../middleware/upload.middleware");

const ALLOWED_STATUSES = ["Draft", "Accepting Applications"];

function toNullableString(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toNullableFloat(value) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function toNullableInt(value) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function toNullableDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "INVALID" : d;
}

function normalizeStringArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeStages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((stage, idx) => ({
      id: stage?.id || `stage-${idx + 1}`,
      name: typeof stage?.name === "string" ? stage.name.trim() : "",
      type: typeof stage?.type === "string" && stage.type.trim() ? stage.type.trim() : "other",
      dateTime: typeof stage?.dateTime === "string" ? stage.dateTime.trim() : "",
      venue: typeof stage?.venue === "string" ? stage.venue.trim() : "",
      notes: typeof stage?.notes === "string" ? stage.notes.trim() : ""
    }))
    .filter((stage) => stage.name.length > 0);
}

function normalizeScreeningQuestions(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string") {
        const q = item.trim();
        return q ? { question: q, type: "Short Text", required: true } : null;
      }
      const q = typeof item?.question === "string" ? item.question.trim() : "";
      if (!q) return null;
      return {
        question: q,
        type: typeof item?.type === "string" && item.type.trim() ? item.type.trim() : "Short Text",
        required: item?.required !== false
      };
    })
    .filter(Boolean);
}

function derivePackageLpa(packageLPA, ctcRange) {
  if (packageLPA !== null && !Number.isNaN(packageLPA) && packageLPA >= 0) {
    return packageLPA;
  }
  if (typeof ctcRange === "string" && ctcRange.trim()) {
    const nums = ctcRange.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length > 0) {
      const first = parseFloat(nums[0]);
      if (/lpa|lakh/i.test(ctcRange) && first > 0 && first <= 200) {
        const second = nums[1] ? parseFloat(nums[1]) : first;
        return Number(((first + second) / 2).toFixed(2));
      }
      if (first >= 100000) {
        return Number((first / 100000).toFixed(2));
      }
    }
  }
  return 0;
}

async function resolveCycleForJob(cycleIdentifier) {
  if (cycleIdentifier) {
    const exact = await prisma.placementCycle.findFirst({
      where: {
        OR: [
          { id: cycleIdentifier },
          { slug: cycleIdentifier },
          { slug: { contains: cycleIdentifier } }
        ]
      }
    });
    if (exact) return exact;
  }

  return prisma.placementCycle.findFirst({
    orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }]
  });
}

// POST /api/jobs/extract-pdf (Admin only)
exports.extractJobFromPdf = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Please upload a PDF file." });
    }

    const result = await extractJobDraftFromPdf(req.file.buffer, req.file.originalname);

    return res.status(200).json({
      file: {
        fileName: req.file.originalname,
        fileType: req.file.mimetype || "application/pdf",
        fileSize: req.file.size
      },
      ...result
    });
  } catch (error) {
    console.error("PDF extraction error:", error);
    return res.status(422).json({
      message:
        "We could not parse this PDF automatically. It may be corrupted, encrypted, or image-only. You can still attach it and enter the job details manually."
    });
  }
};

// POST /api/jobs (Admin only)
exports.createJobPost = async (req, res) => {
  try {
    let rawPayload = req.body;
    if (typeof req.body?.payload === "string") {
      try {
        rawPayload = JSON.parse(req.body.payload);
      } catch {
        return res.status(400).json({ message: "Invalid job post payload JSON." });
      }
    }

    const status = ALLOWED_STATUSES.includes(rawPayload.status)
      ? rawPayload.status
      : "Draft";
    const isPublishing = status === "Accepting Applications";

    const companyName = toNullableString(rawPayload.companyName);
    const title = toNullableString(rawPayload.title);
    const jobFunction = toNullableString(rawPayload.jobFunction);
    const jobType = toNullableString(rawPayload.jobType);
    const workMode = toNullableString(rawPayload.workMode);
    const location = toNullableString(rawPayload.location);
    const ctcRange = toNullableString(rawPayload.ctcRange);
    const packageLPA = toNullableFloat(rawPayload.packageLPA);
    const joiningPeriod = toNullableString(rawPayload.joiningPeriod);
    const bondAgreement = toNullableString(rawPayload.bondAgreement);
    const companyProfile = toNullableString(rawPayload.companyProfile);
    const roleDescription = toNullableString(rawPayload.roleDescription);
    const requiredSkills = normalizeStringArray(rawPayload.requiredSkills);
    const perksAndBenefits = toNullableString(rawPayload.perksAndBenefits);
    const applicableCourses = normalizeStringArray(rawPayload.applicableCourses);
    const eligibleBatch = toNullableString(rawPayload.eligibleBatch);
    const minCGPA = toNullableFloat(rawPayload.minCGPA);
    const tenthPercentage = toNullableFloat(rawPayload.tenthPercentage);
    const twelfthPercentage = toNullableFloat(rawPayload.twelfthPercentage);
    const allowedBacklogs = toNullableInt(rawPayload.allowedBacklogs);
    const screeningQuestions = normalizeScreeningQuestions(rawPayload.screeningQuestions);
    const stages = normalizeStages(rawPayload.stages);
    const placementTier = toNullableString(rawPayload.placementTier);
    const industryDomain = toNullableString(rawPayload.industryDomain);
    const offerPolicy = toNullableString(rawPayload.offerPolicy);
    const withdrawalPolicy = toNullableString(rawPayload.withdrawalPolicy);
    const applicationStartDate = toNullableDate(rawPayload.applicationStartDate);
    const deadline = toNullableDate(rawPayload.deadline);

    const fieldErrors = {};

    if (!companyName) fieldErrors.companyName = "Company name is required.";
    if (!title) fieldErrors.title = "Job designation / title is required.";

    if (Number.isNaN(packageLPA) || (packageLPA !== null && packageLPA < 0)) {
      fieldErrors.packageLPA = "Enter a valid non-negative package (LPA).";
    }
    if (Number.isNaN(minCGPA) || (minCGPA !== null && (minCGPA < 0 || minCGPA > 10))) {
      fieldErrors.minCGPA = "Minimum CGPA must be between 0 and 10.";
    }
    if (
      Number.isNaN(tenthPercentage) ||
      (tenthPercentage !== null && (tenthPercentage < 0 || tenthPercentage > 100))
    ) {
      fieldErrors.tenthPercentage = "Class 10 percentage must be between 0 and 100.";
    }
    if (
      Number.isNaN(twelfthPercentage) ||
      (twelfthPercentage !== null && (twelfthPercentage < 0 || twelfthPercentage > 100))
    ) {
      fieldErrors.twelfthPercentage = "Class 12 / diploma percentage must be between 0 and 100.";
    }
    if (Number.isNaN(allowedBacklogs) || (allowedBacklogs !== null && allowedBacklogs < 0)) {
      fieldErrors.allowedBacklogs = "Allowed backlogs must be 0 or greater.";
    }
    if (applicationStartDate === "INVALID") {
      fieldErrors.applicationStartDate = "Enter a valid application start date.";
    }
    if (deadline === "INVALID") {
      fieldErrors.deadline = "Enter a valid application deadline.";
    }
    if (
      applicationStartDate instanceof Date &&
      deadline instanceof Date &&
      deadline < applicationStartDate
    ) {
      fieldErrors.deadline = "Application deadline must be on or after the start date.";
    }

    if (isPublishing) {
      if (!jobType) fieldErrors.jobType = "Employment type is required to publish.";
      if (!location) fieldErrors.location = "Job location(s) are required to publish.";
      if (!ctcRange && (!packageLPA || packageLPA <= 0)) {
        fieldErrors.ctcRange = "CTC / package range is required to publish.";
      }
      if (minCGPA === null) {
        fieldErrors.minCGPA = "Minimum CGPA is required to publish.";
      }
      if (!deadline) {
        fieldErrors.deadline = "Application deadline is required to publish.";
      }
      if (applicableCourses.length === 0) {
        fieldErrors.applicableCourses = "Select at least one applicable department or course to publish.";
      }
      if (!eligibleBatch) {
        fieldErrors.eligibleBatch = "Eligible passing batch is required to publish.";
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      return res.status(400).json({
        message: isPublishing
          ? "Please complete the required fields before publishing the job post."
          : "Please fix the highlighted validation errors.",
        fieldErrors
      });
    }

    if (req.file && !isPdfMagicBytes(req.file.buffer)) {
      return res.status(400).json({
        message: "The attached file is not a valid PDF document."
      });
    }

    const cycle = await resolveCycleForJob(rawPayload.cycleId);
    if (!cycle) {
      return res.status(404).json({ message: "Target placement cycle not found." });
    }

    // Store only safe, review-oriented extraction metadata (never secrets or env vars)
    let safeExtractionMeta = null;
    if (rawPayload.extractionMeta && typeof rawPayload.extractionMeta === "object") {
      safeExtractionMeta = {
        sourceFileName: toNullableString(rawPayload.extractionMeta.sourceFileName),
        extractor: toNullableString(rawPayload.extractionMeta.extractor) || "keyword-section-v1",
        pageCount: Number.isFinite(Number(rawPayload.extractionMeta.pageCount))
          ? Number(rawPayload.extractionMeta.pageCount)
          : null,
        isScannedOrEmpty: Boolean(rawPayload.extractionMeta.isScannedOrEmpty),
        extractedAt: new Date().toISOString()
      };
    }

    const computedPackageLpa = derivePackageLpa(packageLPA, ctcRange);

    const createdDrive = await prisma.$transaction(async (tx) => {
      let company = await tx.company.findFirst({
        where: {
          name: {
            equals: companyName,
            mode: "insensitive"
          }
        }
      });

      if (!company) {
        company = await tx.company.create({
          data: {
            name: companyName,
            location: location || null
          }
        });
      }

      const drive = await tx.placementDrive.create({
        data: {
          companyId: company.id,
          cycleId: cycle.id,
          title,
          jobFunction,
          packageLPA: computedPackageLpa,
          ctcRange,
          minCGPA: minCGPA ?? 0,
          tenthPercentage,
          twelfthPercentage,
          allowedBacklogs,
          eligibleBatch,
          applicableCourses: applicableCourses.length > 0 ? applicableCourses : null,
          applicationStartDate: applicationStartDate instanceof Date ? applicationStartDate : null,
          deadline: deadline instanceof Date ? deadline : null,
          status,
          jobType: jobType || "Full Time",
          workMode,
          jobSource: "Campus Placement",
          location,
          joiningPeriod,
          bondAgreement,
          companyProfile,
          roleDescription,
          requiredSkills: requiredSkills.length > 0 ? requiredSkills : null,
          perksAndBenefits,
          screeningQuestions: screeningQuestions.length > 0 ? screeningQuestions : null,
          placementTier,
          industryDomain,
          offerPolicy,
          withdrawalPolicy,
          stages: stages.length > 0 ? stages : null,
          extractionMeta: safeExtractionMeta,
          createdById: req.user?.id || null
        }
      });

      if (req.file) {
        await tx.driveAttachment.create({
          data: {
            driveId: drive.id,
            fileName: req.file.originalname,
            fileType: req.file.mimetype || "application/pdf",
            fileSize: req.file.size,
            fileData: req.file.buffer
          }
        });
      }

      return tx.placementDrive.findUnique({
        where: { id: drive.id },
        include: {
          company: true,
          cycle: true,
          attachments: {
            select: {
              id: true,
              fileName: true,
              fileType: true,
              fileSize: true,
              uploadedAt: true
            }
          }
        }
      });
    });

    return res.status(201).json({
      message:
        status === "Draft"
          ? "Job post saved as draft."
          : "Job post published successfully.",
      job: {
        id: createdDrive.id,
        title: createdDrive.title,
        status: createdDrive.status,
        companyId: createdDrive.companyId,
        companyName: createdDrive.company?.name,
        companyLocation: createdDrive.location || createdDrive.company?.location,
        cycleId: createdDrive.cycleId,
        packageLPA: createdDrive.packageLPA,
        ctcRange: createdDrive.ctcRange,
        minCGPA: createdDrive.minCGPA,
        deadline: createdDrive.deadline,
        jobType: createdDrive.jobType,
        workMode: createdDrive.workMode,
        attachments: createdDrive.attachments
      }
    });
  } catch (error) {
    console.error("Error creating job post:", error);
    return res.status(500).json({ message: "Failed to save job post. Please try again." });
  }
};
