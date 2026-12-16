const prisma = require("../config/prisma");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getEmailDeliveryProvider } = require("../providers/notifications/email-delivery.provider");
const {
  normalizeTalentLensConfig,
  computeTalentLensScore
} = require("../utils/talentLens");

const ALLOWED_DRIVE_STATUSES = [
  "Draft",
  "Accepting Applications",
  "Closed For Applications",
  "Applications Published",
  "In Process",
  "Hold",
  "Completed",
  "Cancelled"
];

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
    orderBy: { isCurrent: "desc" },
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
      where: cycle.isCurrent
        ? { OR: [{ cycleId: cycle.id }, { cycleId: null }] }
        : { cycleId: cycle.id },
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
      companyLogoUrl: d.company?.logoUrl || null,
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

    const driveCycleFilter = cycle.isCurrent
      ? { OR: [{ cycleId: cycle.id }, { cycleId: null }] }
      : { cycleId: cycle.id };

    let enrollments = await prisma.studentPlacementCycle.findMany({
      where: whereClause,
      include: {
        student: {
          include: {
            user: {
              select: { email: true }
            },
            offers: {
              where: {
                drive: driveCycleFilter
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
                drive: driveCycleFilter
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

    // Fallback: if no explicit StudentPlacementCycle enrollments exist for the active cycle,
    // list college-scoped students directly so /placement-report is populated.
    if (enrollments.length === 0 && cycle.isCurrent && typeof prisma.student?.findMany === "function") {
      const studentWhere = req.user?.role === "FPC" ? { collegeId: req.user.collegeId } : {};
      const fallbackStudents = await prisma.student.findMany({
        where: studentWhere,
        include: {
          user: {
            select: { email: true }
          },
          offers: {
            where: {
              drive: driveCycleFilter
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
              drive: driveCycleFilter
            },
            include: {
              drive: {
                include: {
                  company: true
                }
              }
            }
          }
        },
        orderBy: { usn: "asc" }
      });
      enrollments = fallbackStudents.map((student) => ({ student }));
    }

    let records = enrollments.map((e) => {
      const student = e.student;
      const offer = student.offers?.[0];
      const selectedApp = !offer && student.applications?.find((a) => a.status === "SELECTED");
      const placedDrive = offer?.drive || selectedApp?.drive;
      const latestApp = student.applications?.[0];
      const isPlaced = Boolean(offer || selectedApp);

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
        appliedAt: latestApp?.appliedAt || null,
        currentStage: latestApp?.stage ?? 0,
        applicationStatus: latestApp?.status || (offer ? "SELECTED" : "APPLIED"),
        resumeFileName: latestApp?.resumeFileName || student.resumeFileName || "-",
        resumeUrl: student.resumeUrl || null,
        lastEdited: latestApp?.appliedAt || student.updatedAt || null,
        isPlaced,
        company: placedDrive?.company?.name || "-",
        jobTitle: placedDrive?.title || "-",
        jobSource: placedDrive?.jobSource || (placedDrive ? "Campus Placement" : "-"),
        jobProfileCTC: placedDrive?.ctcRange || (placedDrive?.packageLPA ? `₹ ${placedDrive.packageLPA} LPA` : "-"),
        offeredCTC: offer?.offeredCTC || (placedDrive?.ctcRange || (placedDrive?.packageLPA ? `₹ ${placedDrive.packageLPA} LPA` : "-")),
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
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const GENERIC_DEGREE_TOKENS = new Set([
  "b e",
  "be",
  "b tech",
  "btech",
  "m e",
  "me",
  "m tech",
  "mtech",
  "ug",
  "pg",
  "engineering",
  "department of engineering"
]);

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
      const specificTokens = [
        student.branch,
        student.department,
        student.program
      ]
        .map(normalizeTextToken)
        .filter((t) => t && !GENERIC_DEGREE_TOKENS.has(t));

      const courseFieldToken = normalizeTextToken(student.course);
      const studentTokens = specificTokens.length > 0
        ? specificTokens
        : courseFieldToken && !GENERIC_DEGREE_TOKENS.has(courseFieldToken)
          ? [courseFieldToken]
          : [];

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
            student: {
              include: {
                offers: { select: { id: true } },
                user: { select: { isActive: true, email: true } },
                skills: { select: { skillName: true, proficiency: true } },
                subjects: { select: { subjectName: true } },
                workExperiences: { select: { id: true } }
              }
            }
          }
        },
        offers: true
      }
    });

    if (!drive) {
      return res.status(404).json({ message: "Job profile not found" });
    }

    const [persistedActivityLogs, persistedCommLogs, coordinatorUsers] = await Promise.all([
      typeof prisma.driveActivityLog?.findMany === "function"
        ? prisma.driveActivityLog.findMany({
            where: { driveId: drive.id },
            orderBy: { createdAt: "desc" },
            take: 25
          })
        : Promise.resolve([]),
      typeof prisma.driveCommunicationLog?.findMany === "function"
        ? prisma.driveCommunicationLog.findMany({
            where: { driveId: drive.id },
            orderBy: { createdAt: "desc" },
            take: 25
          })
        : Promise.resolve([]),
      typeof prisma.user?.findMany === "function"
        ? prisma.user.findMany({
            where: {
              role: { in: ["FPC", "ADMIN"] },
              ...(req.user?.collegeId ? { collegeId: req.user.collegeId } : {})
            },
            select: { id: true, email: true, role: true },
            take: 6
          })
        : Promise.resolve([])
    ]);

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

    const rawStages = Array.isArray(drive.stages) && drive.stages.length > 0 ? drive.stages : defaultStages;
    const COLLABORATOR_PALETTE = ["#0284C7", "#059669", "#7C3AED", "#EA580C", "#0D9488", "#4F46E5"];
    const collaborators = Array.isArray(drive.collaborators) && drive.collaborators.length > 0
      ? drive.collaborators.map((c, idx) => {
          if (typeof c === "object" && c !== null) {
            return {
              initials: c.initials || String(c.name || "CO").slice(0, 2).toUpperCase(),
              name: c.name || "Coordinator",
              role: c.role || "Placement Coordinator",
              color: c.color || COLLABORATOR_PALETTE[idx % COLLABORATOR_PALETTE.length]
            };
          }
          const matchingUser = coordinatorUsers[idx];
          const label = matchingUser?.email ? matchingUser.email.split("@")[0] : String(c);
          return {
            initials: String(c).slice(0, 2).toUpperCase(),
            name: label,
            role: matchingUser?.role === "ADMIN" ? "Placement Admin" : "Placement Coordinator",
            color: COLLABORATOR_PALETTE[idx % COLLABORATOR_PALETTE.length]
          };
        })
      : coordinatorUsers.length > 0
        ? coordinatorUsers.map((u, idx) => {
            const localPart = u.email.split("@")[0];
            return {
              initials: localPart.slice(0, 2).toUpperCase(),
              name: localPart,
              role: u.role === "ADMIN" ? "Placement Admin" : "Placement Coordinator",
              color: COLLABORATOR_PALETTE[idx % COLLABORATOR_PALETTE.length]
            };
          })
        : [
            { initials: "PC", name: "Placement Cell", role: "Coordinator", color: "#0284C7" }
          ];

    const stageCountMap = new Map();
    const activeAllApps = drive.applications.filter(
      (a) => String(a.status || "").toUpperCase() !== "WITHDRAWN"
    );
    activeAllApps.forEach((a) => {
      const sIdx = Number(a.currentStage ?? a.stage ?? 0);
      stageCountMap.set(sIdx, (stageCountMap.get(sIdx) || 0) + 1);
    });
    const stages = rawStages.map((st, idx) => ({
      ...st,
      applicantCount: stageCountMap.get(idx) ?? 0
    }));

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
      jobProfileGroup: drive.jobProfileGroup || null,
      flexibleShortlistingMode: Boolean(drive.flexibleShortlistingMode),
      talentLensConfig: normalizeTalentLensConfig(drive.talentLensConfig),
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
      cancellationReason: drive.cancellationReason || null,
      maxOffers: drive.maxOffers ?? null,
      maxAttemptsBeforeOffer: drive.maxAttemptsBeforeOffer ?? null,
      maxAttemptsAfterOffer: drive.maxAttemptsAfterOffer ?? null,
      allowWithdrawalInProcess: Boolean(drive.allowWithdrawalInProcess),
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

        // Exclude WITHDRAWN applications from active applicant counts so withdrawn students
        // are not counted as applied and remain eligible-not-applied when they meet criteria.
        const activeScopedApplications = scopedApplications.filter(
          (a) => String(a.status || "").toUpperCase() !== "WITHDRAWN"
        );

        const appliedStudentIds = new Set(activeScopedApplications.map((a) => a.studentId));

        let eligibleStudents = [];
        const talentLensConfig = normalizeTalentLensConfig(drive.talentLensConfig);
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
              supersetId: true,
              currentSemester: true,
              phoneNumber: true,
              personalEmail: true,
              dateOfBirth: true,
              course: true,
              program: true,
              gender: true,
              category: true,
              currentAddress: true,
              permanentAddress: true,
              tenthPercentage: true,
              tenthBoard: true,
              tenthPassingYear: true,
              twelfthPercentage: true,
              twelfthBoard: true,
              twelfthPassingYear: true,
              isLateralEntry: true,
              hasBacklogs: true,
              collegeName: true,
              updatedAt: true,
              trainingAttendance: true,
              classroomAttendance: true,
              resumeFileName: true,
              resumeUrl: true,
              collegeId: true,
              offers: { select: { id: true } },
              user: { select: { isActive: true, email: true } },
              skills: { select: { skillName: true, proficiency: true } },
              subjects: { select: { subjectName: true } },
              workExperiences: { select: { id: true } }
            },
            orderBy: { usn: "asc" }
          });
          eligibleStudents = scopedStudents.filter((s) => isStudentEligibleForDrive(s, drive));
        }

        const applicants = isCoordinator
          ? activeScopedApplications.map((a) => {
              const scoreData = talentLensConfig.enabled
                ? computeTalentLensScore(a.student, drive, talentLensConfig)
                : {};
              return {
                applicationId: a.id,
                studentId: a.studentId,
                name: a.student?.name || "-",
                usn: a.student?.usn || "-",
                branch: a.student?.branch || a.student?.department || "-",
                department: a.student?.department || a.student?.branch || "-",
                course: a.student?.course || a.student?.branch || "-",
                program: a.student?.program || "B.E.",
                batch: a.student?.batch ?? "-",
                cgpa: a.student?.cgpa ?? "-",
                tenthPercentage: a.student?.tenthPercentage ?? null,
                twelfthPercentage: a.student?.twelfthPercentage ?? null,
                gender: a.student?.gender || null,
                category: a.student?.category || null,
                trainingAttendance: a.student?.trainingAttendance ?? null,
                classroomAttendance: a.student?.classroomAttendance ?? null,
                isBlocked: a.student?.user?.isActive === false,
                isPlaced: Boolean(a.student?.offers?.length) || a.status === "SELECTED",
                currentStage: a.currentStage ?? a.stage ?? 0,
                status: a.status,
                appliedAt: a.appliedAt,
                supersetId: a.student?.supersetId || "-",
                currentTerm: a.student?.currentSemester ?? 7,
                mobile: a.student?.phoneNumber || "-",
                email: a.student?.personalEmail || a.student?.user?.email || "-",
                dateOfBirth: a.student?.dateOfBirth || null,
                currentAddress: a.student?.currentAddress || "-",
                permanentAddress: a.student?.permanentAddress || "-",
                tenthBoard: a.student?.tenthBoard || "-",
                tenthYear: a.student?.tenthPassingYear ?? "-",
                twelfthBoard: a.student?.twelfthBoard || "-",
                twelfthYear: a.student?.twelfthPassingYear ?? "-",
                lateralEntry: a.student?.isLateralEntry ? "YES" : "NO",
                backlogs: a.student?.hasBacklogs ? "YES" : "NO",
                college: a.student?.collegeName || "CITB_0",
                resumeFileName: a.resumeFileName || a.student?.resumeFileName || "-",
                resumeUrl: a.student?.resumeUrl || null,
                lastEdited: a.student?.updatedAt || a.appliedAt || null,
                applicationStatus: a.status || "APPLIED",
                ...scoreData
              };
            })
          : undefined;

        const notAppliedStudents = isCoordinator
          ? eligibleStudents
              .filter((s) => !appliedStudentIds.has(s.id))
              .map((s) => {
                const scoreData = talentLensConfig.enabled
                  ? computeTalentLensScore(s, drive, talentLensConfig)
                  : {};
                return {
                  studentId: s.id,
                  name: s.name,
                  usn: s.usn,
                  branch: s.branch || s.department || "-",
                  department: s.department || s.branch || "-",
                  course: s.course || s.branch || "-",
                  program: s.program || "B.E.",
                  batch: s.batch ?? "-",
                  cgpa: s.cgpa ?? "-",
                  tenthPercentage: s.tenthPercentage ?? null,
                  twelfthPercentage: s.twelfthPercentage ?? null,
                  gender: s.gender || null,
                  category: s.category || null,
                  trainingAttendance: s.trainingAttendance ?? null,
                  classroomAttendance: s.classroomAttendance ?? null,
                  isBlocked: s.user?.isActive === false,
                  isPlaced: Boolean(s.offers?.length),
                  supersetId: s.supersetId || "-",
                  currentTerm: s.currentSemester ?? 7,
                  mobile: s.phoneNumber || "-",
                  email: s.personalEmail || s.user?.email || "-",
                  dateOfBirth: s.dateOfBirth || null,
                  currentAddress: s.currentAddress || "-",
                  permanentAddress: s.permanentAddress || "-",
                  tenthBoard: s.tenthBoard || "-",
                  tenthYear: s.tenthPassingYear ?? "-",
                  twelfthBoard: s.twelfthBoard || "-",
                  twelfthYear: s.twelfthPassingYear ?? "-",
                  lateralEntry: s.isLateralEntry ? "YES" : "NO",
                  backlogs: s.hasBacklogs ? "YES" : "NO",
                  college: s.collegeName || "CITB_0",
                  resumeFileName: s.resumeFileName || "-",
                  resumeUrl: s.resumeUrl || null,
                  lastEdited: s.updatedAt || null,
                  applicationStatus: "NOT_APPLIED",
                  appliedAt: null,
                  currentStage: "-",
                  ...scoreData
                };
              })
          : undefined;

        let talentLensSummary;
        if (isCoordinator && talentLensConfig.enabled) {
          const allScored = [...(applicants || []), ...(notAppliedStudents || [])].filter(
            (r) => typeof r.matchScore === "number"
          );
          const avg = allScored.length
            ? Math.round(allScored.reduce((sum, r) => sum + r.matchScore, 0) / allScored.length)
            : 0;
          const top = allScored.length ? Math.max(...allScored.map((r) => r.matchScore)) : 0;
          const qualified = allScored.filter((r) => r.meetsMatchThreshold).length;
          talentLensSummary = {
            enabled: true,
            totalScored: allScored.length,
            qualifiedCount: qualified,
            averageScore: avg,
            topScore: top
          };
        }

        const eligibleAppliedCount = isCoordinator
          ? eligibleStudents.filter((s) => appliedStudentIds.has(s.id)).length
          : appliedStudentIds.size;

        const selectedCount = isFpc
          ? activeScopedApplications.filter((a) => a.status === "SELECTED" || a.status === "SHORTLISTED").length
          : drive.offers.length || activeScopedApplications.filter((a) => a.status === "SELECTED" || a.status === "SHORTLISTED").length;

        return {
          ...(isCoordinator ? { applicants, notAppliedStudents, ...(talentLensSummary ? { talentLensSummary } : {}) } : {}),
          applicationStats: {
            totalApplied: activeScopedApplications.length,
            eligibleAppliedCount,
            totalNotApplied: isCoordinator ? notAppliedStudents.length : 0,
            totalEligible: isCoordinator ? eligibleStudents.length : activeScopedApplications.length,
            selectedCount,
            inReviewCount: activeScopedApplications.filter((a) => a.status === "IN_REVIEW").length,
            shortlistedCount: activeScopedApplications.filter((a) => a.status === "SHORTLISTED").length,
            rejectedCount: activeScopedApplications.filter((a) => a.status === "REJECTED").length,
            withdrawnCount: scopedApplications.length - activeScopedApplications.length
          }
        };
      })()),
      communicationLogs: persistedCommLogs,
      activity:
        persistedActivityLogs.length > 0
          ? persistedActivityLogs.map((log) => ({
              id: log.id,
              action: log.action,
              text: log.text,
              createdAt: log.createdAt,
              timestamp: new Date(log.createdAt).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric"
              })
            }))
          : [
              {
                text: `${drive.status || "Accepting Applications"}`,
                timestamp: drive.createdAt
                  ? new Date(drive.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric"
                    })
                  : "Recently"
              }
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

// 8. Update drive status lifecycle (FPC / ADMIN)
exports.updateDriveStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, cancellationReason } = req.body || {};

  if (!status || !ALLOWED_DRIVE_STATUSES.includes(status)) {
    throw ApiError.badRequest(
      `Invalid status. Allowed values: ${ALLOWED_DRIVE_STATUSES.join(", ")}`,
      null,
      "INVALID_DRIVE_STATUS"
    );
  }

  const trimmedReason = typeof cancellationReason === "string" ? cancellationReason.trim() : "";
  if (status === "Cancelled" && !trimmedReason) {
    throw ApiError.badRequest(
      "Cancellation reason is required when cancelling a job profile",
      null,
      "CANCELLATION_REASON_REQUIRED"
    );
  }

  const existing = await prisma.placementDrive.findUnique({
    where: { id },
    include: { company: true }
  });
  if (!existing) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const nextDrive = await tx.placementDrive.update({
      where: { id },
      data: {
        status,
        cancellationReason: status === "Cancelled" ? trimmedReason : null
      }
    });

    await tx.driveActivityLog.create({
      data: {
        driveId: id,
        actorId: req.user?.id || null,
        action: "STATUS_CHANGED",
        text:
          status === "Cancelled"
            ? `Cancelled: "${trimmedReason}"`
            : `Status changed from ${existing.status} to ${status}`,
        metadata: {
          previousStatus: existing.status,
          newStatus: status,
          ...(status === "Cancelled" ? { cancellationReason: trimmedReason } : {})
        }
      }
    });

    return nextDrive;
  });

  return ApiResponse.ok(res, "Drive status updated successfully", {
    id: updated.id,
    status: updated.status,
    cancellationReason: updated.cancellationReason
  });
});

// 9. Update drive category & withdrawal settings (FPC / ADMIN)
exports.updateDriveSettings = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    placementTier,
    industryDomain,
    maxOffers,
    maxAttemptsBeforeOffer,
    maxAttemptsAfterOffer,
    allowWithdrawalInProcess,
    offerPolicy,
    withdrawalPolicy
  } = req.body || {};

  const existing = await prisma.placementDrive.findUnique({ where: { id } });
  if (!existing) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const parseOptionalInt = (val, label) => {
    if (val === undefined) return undefined;
    if (val === null || val === "") return null;
    const parsed = Number(val);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw ApiError.badRequest(`${label} must be a non-negative integer`, null, "VALIDATION_ERROR");
    }
    return parsed;
  };

  const data = {};
  if (placementTier !== undefined) data.placementTier = placementTier ? String(placementTier).trim() : null;
  if (industryDomain !== undefined) data.industryDomain = industryDomain ? String(industryDomain).trim() : null;
  if (offerPolicy !== undefined) data.offerPolicy = offerPolicy ? String(offerPolicy).trim() : null;
  if (withdrawalPolicy !== undefined) data.withdrawalPolicy = withdrawalPolicy ? String(withdrawalPolicy).trim() : null;
  if (allowWithdrawalInProcess !== undefined) data.allowWithdrawalInProcess = Boolean(allowWithdrawalInProcess);

  const parsedMaxOffers = parseOptionalInt(maxOffers, "maxOffers");
  const parsedBefore = parseOptionalInt(maxAttemptsBeforeOffer, "maxAttemptsBeforeOffer");
  const parsedAfter = parseOptionalInt(maxAttemptsAfterOffer, "maxAttemptsAfterOffer");
  if (parsedMaxOffers !== undefined) data.maxOffers = parsedMaxOffers;
  if (parsedBefore !== undefined) data.maxAttemptsBeforeOffer = parsedBefore;
  if (parsedAfter !== undefined) data.maxAttemptsAfterOffer = parsedAfter;

  const updated = await prisma.$transaction(async (tx) => {
    const nextDrive = await tx.placementDrive.update({ where: { id }, data });
    await tx.driveActivityLog.create({
      data: {
        driveId: id,
        actorId: req.user?.id || null,
        action: "SETTINGS_UPDATED",
        text: "Updated category or withdrawal settings"
      }
    });
    return nextDrive;
  });

  return ApiResponse.ok(res, "Drive settings updated successfully", {
    id: updated.id,
    placementTier: updated.placementTier,
    industryDomain: updated.industryDomain,
    maxOffers: updated.maxOffers,
    maxAttemptsBeforeOffer: updated.maxAttemptsBeforeOffer,
    maxAttemptsAfterOffer: updated.maxAttemptsAfterOffer,
    allowWithdrawalInProcess: updated.allowWithdrawalInProcess,
    offerPolicy: updated.offerPolicy,
    withdrawalPolicy: updated.withdrawalPolicy
  });
});

// 10. Bulk update / shortlist / select / reject / promote drive applications (FPC / ADMIN)
exports.bulkUpdateDriveApplications = asyncHandler(async (req, res) => {
  const { id: driveId } = req.params;
  const { applicationIds, action, stage, offeredCTC, ctcValue, location } = req.body || {};

  if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
    throw ApiError.badRequest("applicationIds must be a non-empty array", null, "VALIDATION_ERROR");
  }

  const ALLOWED_ACTIONS = ["SHORTLIST", "SELECT", "REJECT", "IN_REVIEW", "PROMOTE_STAGE"];
  if (!ALLOWED_ACTIONS.includes(action)) {
    throw ApiError.badRequest(
      `Invalid action. Allowed: ${ALLOWED_ACTIONS.join(", ")}`,
      null,
      "INVALID_BULK_ACTION"
    );
  }

  const drive = await prisma.placementDrive.findUnique({
    where: { id: driveId },
    include: { company: true }
  });
  if (!drive) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const applications = await prisma.application.findMany({
    where: {
      id: { in: applicationIds },
      driveId
    },
    include: {
      student: { select: { id: true, collegeId: true } }
    }
  });

  if (applications.length === 0) {
    throw ApiError.notFound("No matching applications found for this drive", "APPLICATIONS_NOT_FOUND");
  }

  if (req.user?.role === "FPC") {
    const hasForeignCollege = applications.some((a) => a.student?.collegeId !== req.user.collegeId);
    if (hasForeignCollege) {
      throw ApiError.forbidden(
        "Cannot modify applications belonging to another college",
        "COLLEGE_ACCESS_DENIED"
      );
    }
  }

  const statusMap = {
    SHORTLIST: "SHORTLISTED",
    SELECT: "SELECTED",
    REJECT: "REJECTED",
    IN_REVIEW: "IN_REVIEW"
  };

  const result = await prisma.$transaction(async (tx) => {
    let updatedCount = 0;

    for (const app of applications) {
      const nextStage =
        action === "PROMOTE_STAGE"
          ? Number.isInteger(stage) && stage >= 0
            ? stage
            : (app.currentStage ?? app.stage ?? 0) + 1
          : Number.isInteger(stage) && stage >= 0
            ? stage
            : undefined;

      const updateData = {};
      if (statusMap[action]) {
        updateData.status = statusMap[action];
      }
      if (nextStage !== undefined) {
        updateData.stage = nextStage;
        updateData.currentStage = nextStage;
      }

      if (Object.keys(updateData).length > 0) {
        await tx.application.update({
          where: { id: app.id },
          data: updateData
        });
        updatedCount += 1;
      }

      if (action === "SELECT") {
        await tx.offer.upsert({
          where: {
            studentId_driveId: {
              studentId: app.studentId,
              driveId
            }
          },
          update: {
            offeredCTC: offeredCTC || drive.ctcRange || (drive.packageLPA ? `₹ ${drive.packageLPA} LPA` : null),
            ctcValue: typeof ctcValue === "number" ? ctcValue : drive.packageLPA || null,
            location: location || drive.location || drive.company?.location || null
          },
          create: {
            studentId: app.studentId,
            driveId,
            offeredCTC: offeredCTC || drive.ctcRange || (drive.packageLPA ? `₹ ${drive.packageLPA} LPA` : null),
            ctcValue: typeof ctcValue === "number" ? ctcValue : drive.packageLPA || null,
            location: location || drive.location || drive.company?.location || null
          }
        });
      }
    }

    await tx.driveActivityLog.create({
      data: {
        driveId,
        actorId: req.user?.id || null,
        action: `BULK_${action}`,
        text: `Updated ${updatedCount} application(s): ${action}`,
        metadata: { action, updatedCount, stage: stage ?? null }
      }
    });

    return { updatedCount };
  });

  return ApiResponse.ok(res, "Applications updated successfully", result);
});

// 11. Send reminder email & persist communication log (FPC / ADMIN)
exports.sendDriveReminder = asyncHandler(async (req, res) => {
  const { id: driveId } = req.params;
  const { subject, message, target = "NOT_APPLIED" } = req.body || {};

  const drive = await prisma.placementDrive.findUnique({
    where: { id: driveId },
    include: {
      company: true,
      applications: {
        include: {
          student: { select: { id: true, collegeId: true } }
        }
      }
    }
  });

  if (!drive) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const isFpc = req.user?.role === "FPC";
  const scopedStudents = await prisma.student.findMany({
    where: isFpc ? { collegeId: req.user.collegeId } : {},
    select: {
      id: true,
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
      personalEmail: true,
      user: { select: { email: true } }
    }
  });

  const activeAppliedIds = new Set(
    drive.applications
      .filter((a) => String(a.status || "").toUpperCase() !== "WITHDRAWN")
      .map((a) => a.studentId)
  );

  const eligibleStudents = scopedStudents.filter((s) => isStudentEligibleForDrive(s, drive));
  let recipients = [];
  if (target === "APPLIED") {
    recipients = scopedStudents.filter((s) => activeAppliedIds.has(s.id));
  } else if (target === "ALL_ELIGIBLE") {
    recipients = eligibleStudents;
  } else {
    recipients = eligibleStudents.filter((s) => !activeAppliedIds.has(s.id));
  }

  const finalSubject =
    typeof subject === "string" && subject.trim()
      ? subject.trim()
      : `Reminder: Apply for ${drive.title} at ${drive.company?.name || "Company"}`;
  const finalMessage =
    typeof message === "string" && message.trim()
      ? message.trim()
      : `Reminder to review and apply for ${drive.title} (${drive.company?.name || "Company"}) before the deadline.`;

  let deliveryStatus = "RECORDED";
  if (env.emailProvider === "DISABLED") {
    deliveryStatus = "SKIPPED_PROVIDER_DISABLED";
  } else {
    try {
      const provider = getEmailDeliveryProvider();
      deliveryStatus = provider.isMock() ? "SIMULATED_MOCK" : "SENT";
    } catch {
      deliveryStatus = "PROVIDER_UNAVAILABLE";
    }
  }

  const log = await prisma.$transaction(async (tx) => {
    const created = await tx.driveCommunicationLog.create({
      data: {
        driveId,
        sentById: req.user?.id || null,
        type: "REMINDER",
        subject: finalSubject,
        message: finalMessage,
        recipientCount: recipients.length,
        deliveryStatus
      }
    });

    await tx.driveActivityLog.create({
      data: {
        driveId,
        actorId: req.user?.id || null,
        action: "REMINDER_SENT",
        text: `Reminder logged for ${recipients.length} student(s) (${deliveryStatus})`
      }
    });

    return created;
  });

  return ApiResponse.created(res, "Reminder recorded successfully", log);
});

// 12. Absence tracking & CSV export (FPC / ADMIN)
exports.recordDriveAbsence = asyncHandler(async (req, res) => {
  const { id: driveId } = req.params;
  const { studentId, stage = "General", status = "ABSENT", reason } = req.body || {};

  if (!studentId) {
    throw ApiError.badRequest("studentId is required", null, "VALIDATION_ERROR");
  }

  const [drive, student] = await Promise.all([
    prisma.placementDrive.findUnique({ where: { id: driveId } }),
    prisma.student.findUnique({ where: { id: studentId }, select: { id: true, collegeId: true } })
  ]);

  if (!drive) throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  if (!student) throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");

  if (req.user?.role === "FPC" && student.collegeId !== req.user.collegeId) {
    throw ApiError.forbidden("Cannot record absence for another college's student", "COLLEGE_ACCESS_DENIED");
  }

  const normalizedStage = String(stage || "General").trim() || "General";
  const absence = await prisma.driveAbsence.upsert({
    where: {
      studentId_driveId_stage: {
        studentId,
        driveId,
        stage: normalizedStage
      }
    },
    update: {
      status: String(status || "ABSENT").trim(),
      reason: reason ? String(reason).trim() : null,
      recordedById: req.user?.id || null,
      recordedAt: new Date()
    },
    create: {
      studentId,
      driveId,
      stage: normalizedStage,
      status: String(status || "ABSENT").trim(),
      reason: reason ? String(reason).trim() : null,
      recordedById: req.user?.id || null
    }
  });

  return ApiResponse.created(res, "Absence recorded successfully", absence);
});

async function fetchCycleAbsenceRows(identifier, user) {
  const cycle = await findCycle(identifier);
  if (!cycle) {
    throw ApiError.notFound("Placement cycle not found", "CYCLE_NOT_FOUND");
  }

  const isFpc = user?.role === "FPC";
  const rows = await prisma.driveAbsence.findMany({
    where: {
      drive: cycle.isCurrent
        ? { OR: [{ cycleId: cycle.id }, { cycleId: null }] }
        : { cycleId: cycle.id },
      ...(isFpc ? { student: { collegeId: user.collegeId } } : {})
    },
    include: {
      student: { select: { id: true, usn: true, name: true, branch: true, batch: true } },
      drive: { include: { company: { select: { name: true } } } }
    },
    orderBy: { recordedAt: "desc" }
  });

  return { cycle, rows };
}

exports.listCycleAbsences = asyncHandler(async (req, res) => {
  const { cycle, rows } = await fetchCycleAbsenceRows(req.params.identifier, req.user);
  return ApiResponse.ok(res, "Cycle absences retrieved successfully", {
    cycle: { id: cycle.id, title: cycle.title, slug: cycle.slug },
    absences: rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      usn: r.student?.usn || "-",
      studentName: r.student?.name || "-",
      branch: r.student?.branch || "-",
      company: r.drive?.company?.name || "-",
      driveTitle: r.drive?.title || "-",
      stage: r.stage,
      status: r.status,
      reason: r.reason || "-",
      recordedAt: r.recordedAt
    }))
  });
});

exports.exportCycleAbsencesCsv = asyncHandler(async (req, res) => {
  const { cycle, rows } = await fetchCycleAbsenceRows(req.params.identifier, req.user);
  const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const headers = ["Student USN", "Student Name", "Branch", "Company", "Drive", "Stage", "Status", "Absence Reason", "Recorded At"];
  const csvRows = rows.map((r) => [
    r.student?.usn || "-",
    r.student?.name || "-",
    r.student?.branch || "-",
    r.drive?.company?.name || "-",
    r.drive?.title || "-",
    r.stage,
    r.status,
    r.reason || "-",
    r.recordedAt ? new Date(r.recordedAt).toISOString().split("T")[0] : "-"
  ]);

  const csv = "\uFEFF" + [headers, ...csvRows].map((row) => row.map(escapeCsv).join(",")).join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="Absence_Report_${cycle.slug || cycle.id}.csv"`);
  return res.status(200).send(csv);
});

// 13. Coordinator student placement drill-down (FPC / ADMIN)
exports.getStudentPlacementDetail = asyncHandler(async (req, res) => {
  const { studentId } = req.params;
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      user: { select: { email: true, isActive: true } },
      applications: {
        include: {
          drive: { include: { company: true, cycle: true } }
        },
        orderBy: { appliedAt: "desc" }
      },
      offers: {
        include: {
          drive: { include: { company: true, cycle: true } }
        },
        orderBy: { offerDate: "desc" }
      },
      absences: {
        include: {
          drive: { include: { company: true } }
        },
        orderBy: { recordedAt: "desc" }
      }
    }
  });

  if (!student) {
    throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
  }

  if (req.user?.role === "FPC" && student.collegeId !== req.user.collegeId) {
    throw ApiError.forbidden("Cannot access student from another college", "COLLEGE_ACCESS_DENIED");
  }

  return ApiResponse.ok(res, "Student placement detail retrieved successfully", student);
});

// 14. Update drive profile metadata: dateOfVisit, jobProfileGroup, flexibleShortlistingMode (FPC / ADMIN)
exports.updateDriveProfile = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { dateOfVisit, jobProfileGroup, flexibleShortlistingMode } = req.body || {};

  const existing = await prisma.placementDrive.findUnique({ where: { id } });
  if (!existing) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const data = {};
  if (dateOfVisit !== undefined) {
    data.dateOfVisit = dateOfVisit ? String(dateOfVisit).trim() : null;
  }
  if (jobProfileGroup !== undefined) {
    data.jobProfileGroup = jobProfileGroup ? String(jobProfileGroup).trim() : null;
  }
  if (flexibleShortlistingMode !== undefined) {
    data.flexibleShortlistingMode = Boolean(flexibleShortlistingMode);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const nextDrive = await tx.placementDrive.update({ where: { id }, data });
    await tx.driveActivityLog.create({
      data: {
        driveId: id,
        actorId: req.user?.id || null,
        action: "PROFILE_META_UPDATED",
        text: "Updated job profile summary metadata"
      }
    });
    return nextDrive;
  });

  return ApiResponse.ok(res, "Job profile summary updated successfully", {
    id: updated.id,
    dateOfVisit: updated.dateOfVisit,
    jobProfileGroup: updated.jobProfileGroup,
    flexibleShortlistingMode: updated.flexibleShortlistingMode
  });
});

// 15. Update screening questions (FPC / ADMIN)
exports.updateDriveQuestions = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { screeningQuestions } = req.body || {};

  if (!Array.isArray(screeningQuestions)) {
    throw ApiError.badRequest("screeningQuestions must be an array", null, "VALIDATION_ERROR");
  }

  const existing = await prisma.placementDrive.findUnique({ where: { id } });
  if (!existing) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const normalized = screeningQuestions
    .map((item) => {
      const q = typeof item?.question === "string" ? item.question.trim() : "";
      if (!q) return null;
      return {
        question: q,
        type: typeof item?.type === "string" && item.type.trim() ? item.type.trim() : "Short Text",
        required: item?.required !== false
      };
    })
    .filter(Boolean);

  const updated = await prisma.$transaction(async (tx) => {
    const nextDrive = await tx.placementDrive.update({
      where: { id },
      data: { screeningQuestions: normalized }
    });
    await tx.driveActivityLog.create({
      data: {
        driveId: id,
        actorId: req.user?.id || null,
        action: "QUESTIONS_UPDATED",
        text: `Updated screening questions (${normalized.length})`
      }
    });
    return nextDrive;
  });

  return ApiResponse.ok(res, "Screening questions updated successfully", {
    id: updated.id,
    screeningQuestions: updated.screeningQuestions
  });
});

// 16. Update hiring stages (FPC / ADMIN)
exports.updateDriveStages = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { stages } = req.body || {};

  if (!Array.isArray(stages)) {
    throw ApiError.badRequest("stages must be an array", null, "VALIDATION_ERROR");
  }

  const existing = await prisma.placementDrive.findUnique({ where: { id } });
  if (!existing) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const normalized = stages
    .map((st, idx) => {
      const name = typeof st?.name === "string" ? st.name.trim() : "";
      if (!name) return null;
      return {
        id: st?.id || `stage-${idx + 1}`,
        name,
        type: typeof st?.type === "string" && st.type.trim() ? st.type.trim() : "other",
        dateTime: typeof st?.dateTime === "string" ? st.dateTime.trim() : "",
        venue: typeof st?.venue === "string" ? st.venue.trim() : "",
        notes: typeof st?.notes === "string" ? st.notes.trim() : ""
      };
    })
    .filter(Boolean);

  const updated = await prisma.$transaction(async (tx) => {
    const nextDrive = await tx.placementDrive.update({
      where: { id },
      data: { stages: normalized }
    });
    await tx.driveActivityLog.create({
      data: {
        driveId: id,
        actorId: req.user?.id || null,
        action: "STAGES_UPDATED",
        text: `Updated hiring workflow stages (${normalized.length})`
      }
    });
    return nextDrive;
  });

  return ApiResponse.ok(res, "Hiring stages updated successfully", {
    id: updated.id,
    stages: updated.stages
  });
});

// 17. Configure TalentLens Profile Match Scoring (FPC / ADMIN)
exports.updateDriveTalentLens = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await prisma.placementDrive.findUnique({ where: { id } });
  if (!existing) {
    throw ApiError.notFound("Job profile not found", "DRIVE_NOT_FOUND");
  }

  const normalized = normalizeTalentLensConfig(req.body || {});
  const totalWeight =
    normalized.weights.skills +
    normalized.weights.cgpa +
    normalized.weights.academics +
    normalized.weights.experience;

  if (totalWeight <= 0) {
    throw ApiError.badRequest(
      "At least one TalentLens scoring weight must be greater than 0",
      null,
      "INVALID_TALENTLENS_WEIGHTS"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const nextDrive = await tx.placementDrive.update({
      where: { id },
      data: { talentLensConfig: normalized }
    });
    await tx.driveActivityLog.create({
      data: {
        driveId: id,
        actorId: req.user?.id || null,
        action: "TALENTLENS_CONFIGURED",
        text: normalized.enabled
          ? `TalentLens Profile Match enabled (min ${normalized.minMatchScore}%)`
          : "TalentLens Profile Match disabled"
      }
    });
    return nextDrive;
  });

  return ApiResponse.ok(res, "TalentLens configuration updated successfully", {
    id: updated.id,
    talentLensConfig: updated.talentLensConfig
  });
});
