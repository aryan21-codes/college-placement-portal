const prisma = require("../config/prisma");
const ApiResponse = require("../utils/ApiResponse");
const asyncHandler = require("../utils/asyncHandler");

function formatDateRange(startDate, endDate) {
  if (!startDate || !endDate) return "";
  const startMonth = startDate.toLocaleDateString("en-US", { month: "long" });
  const startYear = startDate.getFullYear();
  const endMonth = endDate.toLocaleDateString("en-US", { month: "long" });
  const endYear = endDate.getFullYear();
  return `${startMonth} ${startYear} - ${endMonth} ${endYear}`;
}

function formatShortDateRange(startDate, endDate) {
  if (!startDate || !endDate) return "";
  const startMonth = startDate.toLocaleDateString("en-US", { month: "short" });
  const startYear = startDate.getFullYear();
  const endMonth = endDate.toLocaleDateString("en-US", { month: "short" });
  const endYear = endDate.getFullYear();
  return `${startMonth} ${startYear} - ${endMonth} ${endYear}`;
}

// Helper to resolve cycle by id or slug or partial slug
async function findCycle(identifier) {
  let cycle = await prisma.placementCycle.findFirst({
    where: {
      OR: [
        { id: identifier },
        { slug: identifier },
        { slug: { contains: identifier } }
      ]
    },
    include: {
      drives: {
        include: {
          company: true,
          offers: true,
          applications: true
        }
      },
      enrollments: {
        include: {
          student: true
        }
      }
    }
  });

  if (!cycle) {
    // If identifier is 2026-27 or similar, try finding by title or fallback to first
    cycle = await prisma.placementCycle.findFirst({
      where: {
        OR: [
          { title: { contains: identifier, mode: "insensitive" } },
          { isCurrent: true }
        ]
      },
      include: {
        drives: {
          include: {
            company: true,
            offers: true,
            applications: true
          }
        },
        enrollments: {
          include: {
            student: true
          }
        }
      }
    });
  }

  return cycle;
}

// 1. Get all placement cycles
exports.getPlacementCycles = async (req, res) => {
  try {
    const cycles = await prisma.placementCycle.findMany({
      orderBy: [
        { isCurrent: "desc" },
        { startDate: "desc" }
      ],
      include: {
        drives: {
          select: {
            id: true,
            companyId: true
          }
        },
        enrollments: {
          select: {
            id: true
          }
        }
      }
    });

    const formattedCycles = cycles.map((c) => {
      const uniqueCompanyIds = new Set(c.drives.map((d) => d.companyId));
      return {
        id: c.id,
        title: c.title,
        slug: c.slug,
        startDate: c.startDate,
        endDate: c.endDate,
        dateRange: formatDateRange(c.startDate, c.endDate),
        shortDateRange: formatShortDateRange(c.startDate, c.endDate),
        isCurrent: c.isCurrent,
        description: c.description,
        totalCompanies: uniqueCompanyIds.size,
        totalDrives: c.drives.length,
        totalEnrolledStudents: c.enrollments.length
      };
    });

    res.json(formattedCycles);
  } catch (error) {
    console.error("Error fetching placement cycles:", error);
    res.status(500).json({ message: "Error fetching placement cycles" });
  }
};

// 2. Create placement cycle
exports.createPlacementCycle = async (req, res) => {
  try {
    const { title, slug, startDate, endDate, description, isCurrent } = req.body;
    if (!title || !startDate || !endDate) {
      return res.status(400).json({ message: "Title, start date, and end date are required" });
    }

    const generatedSlug = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

    const newCycle = await prisma.placementCycle.create({
      data: {
        title,
        slug: generatedSlug,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        description: description || null,
        isCurrent: Boolean(isCurrent)
      }
    });

    res.status(201).json(newCycle);
  } catch (error) {
    console.error("Error creating placement cycle:", error);
    res.status(500).json({ message: "Error creating placement cycle" });
  }
};

// 3. Get single placement cycle by id or slug
exports.getPlacementCycleById = async (req, res) => {
  try {
    const { identifier } = req.params;
    const cycle = await findCycle(identifier);

    if (!cycle) {
      return res.status(404).json({ message: "Placement cycle not found" });
    }

    const uniqueCompanies = new Map();
    cycle.drives.forEach((d) => {
      if (d.company && !uniqueCompanies.has(d.company.id)) {
        uniqueCompanies.set(d.company.id, d.company);
      }
    });

    res.json({
      id: cycle.id,
      title: cycle.title,
      slug: cycle.slug,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      dateRange: formatDateRange(cycle.startDate, cycle.endDate),
      shortDateRange: formatShortDateRange(cycle.startDate, cycle.endDate),
      description: cycle.description,
      isCurrent: cycle.isCurrent,
      totalCompanies: uniqueCompanies.size,
      totalDrives: cycle.drives.length,
      totalEnrolledStudents: cycle.enrollments.length,
      companies: Array.from(uniqueCompanies.values()),
      drives: cycle.drives.map((d) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        companyName: d.company?.name,
        companyLocation: d.company?.location || d.location,
        packageLPA: d.packageLPA,
        ctcRange: d.ctcRange,
        minCGPA: d.minCGPA,
        deadline: d.deadline,
        jobType: d.jobType,
        jobSource: d.jobSource,
        collaborators: d.collaborators,
        stages: d.stages
      }))
    });
  } catch (error) {
    console.error("Error fetching placement cycle details:", error);
    res.status(500).json({ message: "Error fetching placement cycle details" });
  }
};

// 4. Get drives for a specific placement cycle
exports.getCycleDrives = async (req, res) => {
  try {
    const { identifier } = req.params;
    const { status, search } = req.query;

    const cycle = await findCycle(identifier);
    if (!cycle) {
      return res.status(404).json({ message: "Placement cycle not found" });
    }

    let drives = await prisma.placementDrive.findMany({
      where: {
        cycleId: cycle.id
      },
      include: {
        company: true
      },
      orderBy: [
        { createdAt: "desc" }
      ]
    });

    if (status && status !== "All") {
      const normalizedStatus = status.toLowerCase();
      drives = drives.filter((d) => {
        const dStatus = (d.status || "").toLowerCase();
        if (normalizedStatus === "open for applications" || normalizedStatus === "accepting applications") {
          return dStatus.includes("accepting") || dStatus.includes("open");
        }
        return dStatus.includes(normalizedStatus);
      });
    }

    if (search && search.trim()) {
      const s = search.trim().toLowerCase();
      drives = drives.filter((d) =>
        d.title.toLowerCase().includes(s) ||
        (d.company?.name || "").toLowerCase().includes(s)
      );
    }

    res.json(drives.map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      companyId: d.companyId,
      companyName: d.company?.name,
      companyLocation: d.company?.location || d.location,
      companyWebsite: d.company?.website,
      packageLPA: d.packageLPA,
      ctcRange: d.ctcRange,
      minCGPA: d.minCGPA,
      deadline: d.deadline,
      jobType: d.jobType,
      jobSource: d.jobSource,
      dateOfVisit: d.dateOfVisit,
      collaborators: d.collaborators,
      stages: d.stages
    })));
  } catch (error) {
    console.error("Error fetching cycle drives:", error);
    res.status(500).json({ message: "Error fetching cycle drives" });
  }
};

// 5. Get enrolled students & placement report for a cycle (Image 5)
exports.getCycleStudents = async (req, res) => {
  try {
    const { identifier } = req.params;
    const { filter, search } = req.query;

    const cycle = await findCycle(identifier);
    if (!cycle) {
      return res.status(404).json({ message: "Placement cycle not found" });
    }

    const whereClause = { cycleId: cycle.id };
    if (req.user?.role === "FPC") {
      whereClause.student = { collegeId: req.user.collegeId };
    }

    const enrollments = await prisma.studentPlacementCycle.findMany({
      where: whereClause,
      include: {
        student: {
          include: {
            offers: {
              where: {
                drive: {
                  cycleId: cycle.id
                }
              },
              include: {
                drive: {
                  include: {
                    company: true
                  }
                }
              }
            },
            applications: {
              where: {
                drive: {
                  cycleId: cycle.id
                }
              },
              include: {
                drive: {
                  include: {
                    company: true
                  }
                }
              }
            }
          }
        }
      },
      orderBy: {
        student: {
          usn: "asc"
        }
      }
    });

    let records = enrollments.map((e) => {
      const student = e.student;
      const offer = student.offers?.[0];
      const selectedApp = !offer && student.applications?.find((a) => a.status === "SELECTED" || a.status === "SHORTLISTED");
      const placedDrive = offer?.drive;
      const latestApp = student.applications?.[0];

      return {
        id: student.id,
        name: student.name,
        rollNumber: student.usn,
        supersetId: student.supersetId || "-",
        department: student.department || "Department of Engineering",
        course: student.course || student.branch,
        program: student.program || "B.E.",
        currentTerm: student.currentSemester || 7,
        mobile: student.phoneNumber || "-",
        email: student.personalEmail || student.user?.email || "-",
        gender: student.gender || "-",
        dateOfBirth: student.dateOfBirth,
        category: student.category || "-",
        currentAddress: student.currentAddress || "-",
        permanentAddress: student.permanentAddress || "-",
        cgpa: student.cgpa,
        tenthPercentage: student.tenthPercentage,
        tenthBoard: student.tenthBoard,
        tenthYear: student.tenthPassingYear,
        twelfthPercentage: student.twelfthPercentage,
        twelfthBoard: student.twelfthBoard,
        twelfthYear: student.twelfthPassingYear,
        lateralEntry: student.isLateralEntry ? "YES" : "NO",
        backlogs: student.hasBacklogs ? "YES" : "NO",
        college: student.collegeName || "CITB_0",
        appliedAt: latestApp?.appliedAt || new Date(),
        currentStage: latestApp?.stage ?? 0,
        applicationStatus: latestApp?.status || (offer ? "SELECTED" : "APPLIED"),
        resumeFileName: latestApp?.resumeFileName || student.resumeFileName || "-",
        isPlaced: Boolean(offer),
        company: placedDrive?.company?.name || "-",
        jobTitle: placedDrive?.title || "-",
        jobSource: placedDrive?.jobSource || (placedDrive ? "Campus Placement" : "-"),
        jobProfileCTC: placedDrive?.ctcRange || (placedDrive?.packageLPA ? `₹ ${placedDrive.packageLPA} LPA` : "-"),
        offeredCTC: offer?.offeredCTC || (placedDrive?.packageLPA ? `₹ ${placedDrive.packageLPA} LPA` : "-"),
        location: offer?.location || placedDrive?.location || placedDrive?.company?.location || "-"
      };
    });

    if (filter === "placed" || filter === "offers") {
      records = records.filter((r) => r.isPlaced);
    } else if (filter === "not_placed") {
      records = records.filter((r) => !r.isPlaced);
    }

    if (search && search.trim()) {
      const s = search.trim().toLowerCase();
      records = records.filter((r) =>
        r.name.toLowerCase().includes(s) ||
        r.rollNumber.toLowerCase().includes(s) ||
        (r.company && r.company.toLowerCase().includes(s)) ||
        (r.jobTitle && r.jobTitle.toLowerCase().includes(s))
      );
    }

    const totalEnrolled = enrollments.length;
    const totalPlaced = enrollments.filter((e) => e.student.offers?.length > 0 || e.student.applications?.some((a) => a.status === "SELECTED")).length;

    res.json({
      cycle: {
        id: cycle.id,
        title: cycle.title,
        slug: cycle.slug,
        dateRange: formatDateRange(cycle.startDate, cycle.endDate)
      },
      summary: {
        totalEnrolled,
        totalPlaced,
        totalNotPlaced: totalEnrolled - totalPlaced,
        totalOffers: totalPlaced
      },
      students: records
    });
  } catch (error) {
    console.error("Error fetching cycle students:", error);
    res.status(500).json({ message: "Error fetching cycle students" });
  }
};

// 6. Get single placement drive details (Image 3 and Image 1)
function normalizeTextToken(value) {
  return String(value || "").trim().toLowerCase();
}

function isStudentEligibleForDrive(student, drive) {
  if (!student || !drive) return false;

  if (typeof drive.minCGPA === "number" && drive.minCGPA > 0) {
    if (student.cgpa === null || student.cgpa === undefined || student.cgpa < drive.minCGPA) {
      return false;
    }
  }

  if (typeof drive.tenthPercentage === "number" && drive.tenthPercentage > 0) {
    if (
      student.tenthPercentage === null ||
      student.tenthPercentage === undefined ||
      student.tenthPercentage < drive.tenthPercentage
    ) {
      return false;
    }
  }

  if (typeof drive.twelfthPercentage === "number" && drive.twelfthPercentage > 0) {
    if (
      student.twelfthPercentage === null ||
      student.twelfthPercentage === undefined ||
      student.twelfthPercentage < drive.twelfthPercentage
    ) {
      return false;
    }
  }

  if (drive.allowedBacklogs !== null && drive.allowedBacklogs !== undefined) {
    if (drive.allowedBacklogs === 0 && student.hasBacklogs === true) {
      return false;
    }
  }

  if (drive.eligibleBatch && String(drive.eligibleBatch).trim()) {
    const rawBatch = String(drive.eligibleBatch).trim();
    const yearMatches = rawBatch.match(/\b(19|20)\d{2}\b/g);
    const allowedBatches = yearMatches && yearMatches.length > 0
      ? yearMatches
      : rawBatch.split(/[,/|\s]+/).map((t) => t.trim()).filter(Boolean);

    if (allowedBatches.length > 0) {
      if (student.batch === null || student.batch === undefined) {
        return false;
      }
      if (!allowedBatches.includes(String(student.batch))) {
        return false;
      }
    }
  }

  if (Array.isArray(drive.applicableCourses) && drive.applicableCourses.length > 0) {
    const courseTokens = drive.applicableCourses.map(normalizeTextToken).filter(Boolean);
    if (courseTokens.length > 0) {
      const studentTokens = [
        student.branch,
        student.department,
        student.course,
        student.program
      ]
        .map(normalizeTextToken)
        .filter(Boolean);

      if (studentTokens.length === 0) {
        return false;
      }

      const matchesCourse = courseTokens.some((ct) =>
        studentTokens.some((st) => st === ct || st.includes(ct) || ct.includes(st))
      );
      if (!matchesCourse) {
        return false;
      }
    }
  }

  return true;
}

exports.getPlacementDriveById = async (req, res) => {
  try {
    const { id } = req.params;

    const drive = await prisma.placementDrive.findUnique({
      where: { id },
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
        },
        applications: {
          include: {
            student: true
          }
        },
        offers: true
      }
    });

    if (!drive) {
      return res.status(404).json({ message: "Job profile not found" });
    }

    // Default stages if none configured
    const defaultStages = [
      {
        id: "stage-1",
        name: "Application",
        type: "application",
        statusText: "Completed",
        note: null
      },
      {
        id: "stage-2",
        name: "Online test",
        type: "test",
        statusText: "Venue and schedule not added yet",
        shortlistCount: 42
      },
      {
        id: "stage-3",
        name: "Technical interview",
        type: "interview",
        statusText: "Venue and schedule not added yet",
        shortlistCount: 15
      },
      {
        id: "stage-4",
        name: "HR interview",
        type: "interview",
        statusText: "Venue and schedule not added yet",
        shortlistCount: 6
      }
    ];

    const stages = drive.stages || defaultStages;
    const collaborators = drive.collaborators || ["PT", "MS", "PR", "PT"];

    res.json({
      id: drive.id,
      title: drive.title,
      jobFunction: drive.jobFunction || null,
      status: drive.status,
      packageLPA: drive.packageLPA,
      ctcRange: drive.ctcRange,
      minCGPA: drive.minCGPA,
      tenthPercentage: drive.tenthPercentage,
      twelfthPercentage: drive.twelfthPercentage,
      allowedBacklogs: drive.allowedBacklogs,
      eligibleBatch: drive.eligibleBatch || null,
      applicableCourses: Array.isArray(drive.applicableCourses) ? drive.applicableCourses : null,
      applicationStartDate: drive.applicationStartDate || null,
      deadline: drive.deadline,
      dateOfVisit: drive.dateOfVisit || null,
      jobType: drive.jobType || "Full Time",
      workMode: drive.workMode || null,
      jobSource: drive.jobSource || "Campus Placement",
      location: drive.location || drive.company?.location || "Bangalore",
      joiningPeriod: drive.joiningPeriod || null,
      bondAgreement: drive.bondAgreement || null,
      companyProfile: drive.companyProfile || null,
      roleDescription: drive.roleDescription || null,
      requiredSkills: Array.isArray(drive.requiredSkills) ? drive.requiredSkills : null,
      perksAndBenefits: drive.perksAndBenefits || null,
      screeningQuestions: Array.isArray(drive.screeningQuestions) ? drive.screeningQuestions : null,
      placementTier: drive.placementTier || null,
      industryDomain: drive.industryDomain || null,
      offerPolicy: drive.offerPolicy || null,
      withdrawalPolicy: drive.withdrawalPolicy || null,
      extractionMeta: drive.extractionMeta || null,
      collaborators,
      stages,
      attachments: drive.attachments || [],
      company: drive.company,
      cycle: drive.cycle,
      ...(await (async () => {
        const isCoordinator = req.user?.role === "FPC" || req.user?.role === "ADMIN";
        const isFpc = req.user?.role === "FPC";

        const scopedApplications = isFpc
          ? drive.applications.filter((a) => a.student?.collegeId === req.user.collegeId)
          : drive.applications;

        const appliedStudentIds = new Set(scopedApplications.map((a) => a.studentId));

        let eligibleStudents = [];
        if (isCoordinator) {
          const studentWhere = isFpc ? { collegeId: req.user.collegeId } : {};
          const scopedStudents = await prisma.student.findMany({
            where: studentWhere,
            select: {
              id: true,
              usn: true,
              name: true,
              branch: true,
              department: true,
              batch: true,
              cgpa: true,
              course: true,
              program: true,
              tenthPercentage: true,
              twelfthPercentage: true,
              hasBacklogs: true,
              collegeId: true
            },
            orderBy: { usn: "asc" }
          });
          eligibleStudents = scopedStudents.filter((s) => isStudentEligibleForDrive(s, drive));
        }

        const applicants = isCoordinator
          ? scopedApplications.map((a) => ({
              applicationId: a.id,
              studentId: a.studentId,
              name: a.student?.name || "-",
              usn: a.student?.usn || "-",
              branch: a.student?.branch || a.student?.department || "-",
              batch: a.student?.batch ?? "-",
              cgpa: a.student?.cgpa ?? "-",
              status: a.status,
              appliedAt: a.appliedAt
            }))
          : undefined;

        const notAppliedStudents = isCoordinator
          ? eligibleStudents
              .filter((s) => !appliedStudentIds.has(s.id))
              .map((s) => ({
                studentId: s.id,
                name: s.name,
                usn: s.usn,
                branch: s.branch || s.department || "-",
                batch: s.batch ?? "-",
                cgpa: s.cgpa ?? "-"
              }))
          : undefined;

        const selectedCount = isFpc
          ? scopedApplications.filter((a) => a.status === "SELECTED" || a.status === "SHORTLISTED").length
          : drive.offers.length || scopedApplications.filter((a) => a.status === "SELECTED" || a.status === "SHORTLISTED").length;

        return {
          ...(isCoordinator ? { applicants, notAppliedStudents } : {}),
          applicationStats: {
            totalApplied: scopedApplications.length,
            totalNotApplied: isCoordinator ? notAppliedStudents.length : 0,
            totalEligible: isCoordinator ? eligibleStudents.length : scopedApplications.length,
            selectedCount,
            inReviewCount: scopedApplications.filter((a) => a.status === "IN_REVIEW").length,
            shortlistedCount: scopedApplications.filter((a) => a.status === "SHORTLISTED").length,
            rejectedCount: scopedApplications.filter((a) => a.status === "REJECTED").length
          }
        };
      })()),
      activity: [
        { text: "In Process", timestamp: "14 days ago" },
        { text: "Applications Published", timestamp: "14 days ago" }
      ]
    });
  } catch (error) {
    console.error("Error fetching drive details:", error);
    res.status(500).json({ message: "Error fetching drive details" });
  }
};

// 6b. Download attachment binary directly from PostgreSQL (BYTEA)
exports.downloadDriveAttachment = async (req, res) => {
  try {
    const { attachmentId } = req.params;
    const attachment = await prisma.driveAttachment.findUnique({
      where: { id: attachmentId }
    });

    if (!attachment || !attachment.fileData) {
      return res.status(404).json({ message: "Attachment not found in database" });
    }

    res.setHeader("Content-Type", attachment.fileType || "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(attachment.fileName)}"`
    );
    res.setHeader("Content-Length", attachment.fileSize);
    return res.send(Buffer.from(attachment.fileData));
  } catch (error) {
    console.error("Error downloading attachment:", error);
    res.status(500).json({ message: "Failed to download document" });
  }
};

// 7. General placement statistics
exports.getPlacementStats = asyncHandler(async (_req, res) => {
  const totalStudents = await prisma.student.count();

  const placedStudents = await prisma.application.findMany({
    where: {
      status: "SELECTED"
    },
    select: {
      studentId: true
    },
    distinct: ["studentId"]
  });

  const totalCompanies = await prisma.company.count();

  const selectedApplications = await prisma.application.findMany({
    where: {
      status: "SELECTED"
    },
    include: {
      drive: true
    }
  });

  const packages = selectedApplications
    .map((application) => application.drive?.packageLPA)
    .filter((pkg) => typeof pkg === "number");

  const highestPackage = packages.length ? Math.max(...packages) : 0;

  const averagePackage = packages.length
    ? packages.reduce((sum, value) => sum + value, 0) / packages.length
    : 0;

  const stats = {
    totalStudents,
    placedStudents: placedStudents.length,
    placementPercentage: totalStudents
      ? Number(((placedStudents.length / totalStudents) * 100).toFixed(2))
      : 0,
    totalCompanies,
    highestPackage,
    averagePackage: Number(averagePackage.toFixed(2))
  };

  return ApiResponse.ok(res, "Placement statistics retrieved successfully", stats);
});
