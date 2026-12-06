const KNOWN_COURSES = [
  { key: "CSE", label: "B.E. Computer Science & Engineering (CSE)", patterns: [/\bCSE\b/i, /Computer Science/i] },
  { key: "ISE", label: "B.E. Information Science & Engineering (ISE)", patterns: [/\bISE\b/i, /Information Science/i] },
  { key: "IT", label: "B.Tech Information Technology (IT)", patterns: [/\bIT\b/, /Information Technology/i] },
  { key: "ECE", label: "B.E. Electronics & Communication Engineering (ECE)", patterns: [/\bECE\b/i, /Electronics\s*(?:&|and)\s*Communication/i] },
  { key: "EEE", label: "B.E. Electrical & Electronics Engineering (EEE)", patterns: [/\bEEE\b/i, /Electrical\s*(?:&|and)\s*Electronics/i] },
  { key: "AIML", label: "B.E. Artificial Intelligence & Machine Learning (AIML)", patterns: [/\bAI\s*\/?\s*ML\b/i, /Artificial Intelligence\s*(?:&|and)\s*Machine Learning/i] },
  { key: "AIDS", label: "B.E. Artificial Intelligence & Data Science (AI/DS)", patterns: [/\bAI\s*\/?\s*DS\b/i, /Artificial Intelligence\s*(?:&|and)\s*Data Science/i] },
  { key: "ME", label: "B.E. Mechanical Engineering (ME)", patterns: [/\bME\b/, /Mechanical Engineering/i] },
  { key: "CIVIL", label: "B.E. Civil Engineering", patterns: [/Civil Engineering/i] },
  { key: "MTECH", label: "M.Tech", patterns: [/\bM\.?\s*Tech\b/i] },
  { key: "MCA", label: "MCA", patterns: [/\bMCA\b/] },
  { key: "MBA", label: "MBA", patterns: [/\bMBA\b/] }
];

const SKILL_KEYWORDS = [
  "JavaScript", "TypeScript", "React", "Node.js", "Express", "Python", "Java", "C++", "C#", "Go",
  "SQL", "PostgreSQL", "MySQL", "MongoDB", "REST", "GraphQL", "DSA", "Data Structures",
  "Algorithms", "Machine Learning", "ML", "Deep Learning", "Docker", "Kubernetes", "AWS",
  "Azure", "GCP", "Linux", "Git", "CI/CD", "Selenium", "Test Automation", "Spring Boot",
  "HTML", "CSS", "System Design", "OOP", "DBMS", "OS", "Networking", "Analytics", "Tableau",
  "Power BI", "Excel", "Statistics"
];

const KNOWN_CITIES = [
  "Bengaluru", "Bangalore", "Hyderabad", "Pune", "Mumbai", "Chennai", "Delhi", "NCR",
  "Noida", "Gurugram", "Gurgaon", "Kolkata", "Ahmedabad", "Kochi", "Coimbatore",
  "Mysuru", "Mysore", "Jaipur", "Chandigarh", "Pan India"
];

function cleanLine(str) {
  return (str || "").replace(/\s+/g, " ").replace(/^[:\-–—•·\s]+/, "").trim();
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractLabeledValue(lines, labels) {
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    for (const label of labels) {
      // Standard "Label: Value" or "Label - Value"
      const colonRegex = new RegExp(`^(?:[•\\-*\\d.)]+\\s*)?${escapeRegExp(label)}\\s*[:\\-–—]\\s*(.+)$`, "i");
      const colonMatch = line.match(colonRegex);
      if (colonMatch && cleanLine(colonMatch[1])) {
        return { value: cleanLine(colonMatch[1]), confidence: "high", sourceHint: line.slice(0, 120) };
      }

      // Table-style PDF extraction where pdf-parse glues "LabelValue" without delimiter
      const gluedRegex = new RegExp(`^${escapeRegExp(label)}\\s+(.+)$`, "i");
      const gluedMatch = line.match(gluedRegex);
      if (gluedMatch && cleanLine(gluedMatch[1])) {
        return { value: cleanLine(gluedMatch[1]), confidence: "medium", sourceHint: line.slice(0, 120) };
      }

      const tightGluedRegex = new RegExp(`^${escapeRegExp(label)}([A-Z0-9₹].+)$`);
      const tightMatch = line.match(tightGluedRegex);
      if (tightMatch && cleanLine(tightMatch[1])) {
        return { value: cleanLine(tightMatch[1]), confidence: "medium", sourceHint: line.slice(0, 120) };
      }
    }
  }
  return null;
}

function extractSectionBlock(lines, headingPatterns, stopHeadingPatterns, maxLines = 12) {
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (headingPatterns.some((re) => re.test(line))) {
      startIdx = i + 1;
      break;
    }
  }
  if (startIdx === -1) return null;

  const collected = [];
  for (let i = startIdx; i < lines.length && collected.length < maxLines; i++) {
    const line = lines[i].trim();
    if (!line) {
      if (collected.length > 0) break;
      continue;
    }
    if (/^Page\s+\d+$/i.test(line) || /Page\s+\d+$/i.test(line)) continue;
    if (stopHeadingPatterns.some((re) => re.test(line))) break;
    collected.push(line);
  }

  const text = collected.join("\n").trim();
  return text ? { value: text, confidence: "medium" } : null;
}

function parseDateStringToIso(raw) {
  if (!raw) return "";
  const cleaned = raw.replace(/(st|nd|rd|th)\b/gi, "").trim();

  // YYYY-MM-DD
  const isoMatch = cleaned.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = cleaned.match(/\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](20\d{2})\b/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  // Month DD, YYYY or DD Month YYYY
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2020 && parsed.getFullYear() <= 2035) {
    return parsed.toISOString().slice(0, 10);
  }

  return "";
}

function extractCtcInfo(text, lines) {
  const labeled = extractLabeledValue(lines, [
    "CTC",
    "Package",
    "Compensation",
    "Salary",
    "Annual CTC",
    "CTC / Package",
    "Package Range",
    "Stipend"
  ]);

  let ctcRange = "";
  let packageLPA = "";
  let confidence = "none";

  if (labeled && /\d/.test(labeled.value)) {
    ctcRange = labeled.value;
    confidence = labeled.confidence;
  } else {
    // Match explicit LPA or INR currency ranges
    const lpaMatch = text.match(/(?:₹|INR|Rs\.?)?\s*(\d+(?:\.\d+)?)\s*(?:[-–—to]+\s*(?:₹|INR|Rs\.?)?\s*(\d+(?:\.\d+)?))?\s*(?:LPA|Lakhs?\s*(?:per\s*annum|p\.a\.)?)/i);
    if (lpaMatch) {
      ctcRange = lpaMatch[2]
        ? `₹ ${lpaMatch[1]} - ${lpaMatch[2]} LPA`
        : `₹ ${lpaMatch[1]} LPA`;
      packageLPA = lpaMatch[2]
        ? Number(((parseFloat(lpaMatch[1]) + parseFloat(lpaMatch[2])) / 2).toFixed(2))
        : parseFloat(lpaMatch[1]);
      confidence = "high";
    } else {
      // Table row like "Software Engineer18...8 – 12" under "CTC (LPA)"
      const hasCtcLpaHeader = /CTC\s*\(\s*LPA\s*\)/i.test(text);
      if (hasCtcLpaHeader) {
        const tableRanges = [];
        for (const line of lines) {
          const m = line.match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*$/);
          if (m) {
            const lo = parseFloat(m[1]);
            const hi = parseFloat(m[2]);
            if (lo >= 2 && hi <= 100 && hi >= lo) {
              tableRanges.push([lo, hi]);
            }
          }
        }
        if (tableRanges.length > 0) {
          const minVal = Math.min(...tableRanges.map((r) => r[0]));
          const maxVal = Math.max(...tableRanges.map((r) => r[1]));
          ctcRange = `₹ ${minVal} - ${maxVal} LPA`;
          packageLPA = Number(((minVal + maxVal) / 2).toFixed(2));
          confidence = "medium";
        }
      }
    }
  }

  if (ctcRange && packageLPA === "") {
    const nums = ctcRange.match(/\d+(?:\.\d+)?/g);
    if (nums && nums.length > 0) {
      const first = parseFloat(nums[0]);
      if (/lpa|lakh/i.test(ctcRange) && first > 0 && first <= 200) {
        const second = nums[1] ? parseFloat(nums[1]) : first;
        packageLPA = Number(((first + second) / 2).toFixed(2));
      } else if (first >= 100000) {
        packageLPA = Number((first / 100000).toFixed(2));
      }
    }
  }

  return { ctcRange, packageLPA, confidence };
}

function inferStageType(name) {
  const n = (name || "").toLowerCase();
  if (n.includes("registr") || n.includes("appli")) return "application";
  if (n.includes("talk") || n.includes("ppt") || n.includes("pre-placement")) return "ppt";
  if (n.includes("test") || n.includes("assess") || n.includes("coding") || n.includes("aptitude") || n.includes("written")) return "test";
  if (n.includes("group") || n.includes("gd")) return "group_discussion";
  if (n.includes("hr") || n.includes("managerial")) return "hr_interview";
  if (n.includes("tech") || n.includes("interview")) return "technical_interview";
  if (n.includes("offer")) return "offer";
  return "other";
}

function extractStages(text, lines) {
  const stages = [];
  const seen = new Set();

  // Pattern 1: Numbered stages inside a hiring workflow / selection process section
  const stageSection = extractSectionBlock(
    lines,
    [
      /^(?:\d+\.\s*)?hiring\s*workflow\b/i,
      /^(?:\d+\.\s*)?selection\s*process\b/i,
      /^(?:\d+\.\s*)?recruitment\s*process\b/i,
      /^(?:\d+\.\s*)?interview\s*process\b/i,
      /^(?:\d+\.\s*)?stage\s*details\b/i,
      /^(?:\d+\.\s*)?selection\s*stages\b/i
    ],
    [/^\d+\.\s*(?:expected|timeline|preparation|logistics|contact|eligibility|compensation|about)/i],
    30
  );

  if (stageSection) {
    const secLines = stageSection.value.split("\n");
    for (let i = 0; i < secLines.length; i++) {
      const line = secLines[i].trim();
      // Matches "1. Online assessment..." or "Round 1: Technical Interview" or "• Online Test"
      const m =
        line.match(/^(?:(?:Stage|Round)\s*)?(\d+)[.):\-\s]+(.+)$/i) ||
        line.match(/^[•·\-*]\s+(.+)$/);
      if (!m) continue;

      const body = cleanLine(m[2] || m[1]);
      if (!body || body.length < 3) continue;

      // Handle table rows where pdf-parse glues stage name and description like "2. Pre-placement talkLeaders present..."
      const knownStageMatch = body.match(
        /^(Registration|Pre-placement talk|Pre Placement Talk|Online assessment|Online test|Coding test|Aptitude test|Group discussion|Technical interview(?:\s*\d+)?|Managerial interview|HR interview|Final interview|Offer)(.*)$/i
      );

      let stageName = body;
      let notes = "";
      if (knownStageMatch) {
        stageName = cleanLine(knownStageMatch[1]);
        notes = cleanLine(knownStageMatch[2]);
      } else if (body.includes(":") || body.includes(" - ")) {
        const parts = body.split(/[:\-–—]/);
        stageName = cleanLine(parts[0]);
        notes = cleanLine(parts.slice(1).join(" - "));
      }

      if (stageName.length > 60) {
        notes = stageName;
        stageName = stageName.split(/[.,]/)[0].slice(0, 50);
      }

      const key = stageName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      // Attach following non-numbered line as note if notes empty
      if (!notes && i + 1 < secLines.length) {
        const nextLine = secLines[i + 1].trim();
        if (nextLine && !/^(?:(?:Stage|Round)\s*)?\d+[.):\-\s]/.test(nextLine) && !/^[•·\-*]/.test(nextLine)) {
          notes = cleanLine(nextLine);
        }
      }

      stages.push({
        id: `stage-${stages.length + 1}`,
        name: stageName,
        type: inferStageType(stageName),
        dateTime: "",
        venue: "",
        notes
      });
    }
  }

  // Try mapping venues if a Venue line mentions stage keywords (e.g. "Main Auditorium (talk), Computer Labs (test)")
  const venueLabeled = extractLabeledValue(lines, ["Venue", "Interview Venue", "Test Venue"]);
  if (venueLabeled && stages.length > 0) {
    const venueParts = venueLabeled.value.split(",").map((s) => s.trim());
    for (const part of venueParts) {
      const lower = part.toLowerCase();
      for (const st of stages) {
        if (
          (lower.includes("talk") && st.type === "ppt") ||
          ((lower.includes("test") || lower.includes("lab") || lower.includes("assess")) && st.type === "test") ||
          (lower.includes("interview") && (st.type === "technical_interview" || st.type === "hr_interview"))
        ) {
          if (!st.venue) st.venue = part;
        }
      }
    }
  }

  return stages;
}

function parseWithKeywords(text, { fileName = "" } = {}) {
  const lines = (text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const genericSectionStops = [
    /^\d+\.\s+[A-Z]/,
    /^(?:Eligibility|Selection|Hiring|Compensation|Roles|Logistics|About|Perks|Benefits|Responsibilities|Requirements|Skills|Policy|Policies|Bond|Location|Timeline|Venue|Contact)\b/i
  ];

  // 1. Company Name
  let companyName = "";
  let companyNameConf = "none";
  const compLabeled = extractLabeledValue(lines, ["Company Name", "Company", "Organization", "Organisation", "Employer", "Recruiter"]);
  if (compLabeled) {
    // Strip trailing descriptors like "— 3,200 employees, offices in ..."
    companyName = compLabeled.value.split(/\s*[—–|]\s*/)[0].split(/,\s*(?:a\s+|an\s+|\d)/i)[0].trim();
    companyNameConf = compLabeled.confidence;
  } else if (lines[0]) {
    // Header like "NovaTech Solutions • Campus Recruitment 2026-27"
    const headerMatch = lines[0].match(/^([A-Za-z0-9 &.,'-]{2,60}?)\s*[•|–—-]\s*(?:Campus|Recruitment|Hiring|Job|Placement)/i);
    if (headerMatch) {
      companyName = cleanLine(headerMatch[1]);
      companyNameConf = "medium";
    }
  }

  // 2. Job Designation / Title
  let title = "";
  let titleConf = "none";
  const titleLabeled = extractLabeledValue(lines, [
    "Job Title",
    "Job Designation",
    "Designation",
    "Position",
    "Job Profile",
    "Role Title",
    "Profile",
    "Role"
  ]);
  if (titleLabeled && !/^Openings/i.test(titleLabeled.value)) {
    title = titleLabeled.value;
    titleConf = titleLabeled.confidence;
  } else {
    // Look for role table row right after "Role Openings Key skills CTC"
    const roleHeaderIdx = lines.findIndex((l) => /Role.*(?:Openings|Skills|CTC)/i.test(l));
    if (roleHeaderIdx !== -1 && lines[roleHeaderIdx + 1]) {
      const firstRoleMatch = lines[roleHeaderIdx + 1].match(/^([A-Za-z /&-]{3,45}?)(?:\s*\d+|\s{2,})/);
      if (firstRoleMatch) {
        title = cleanLine(firstRoleMatch[1]);
        titleConf = "medium";
      }
    }
  }

  // 3. Job Function
  let jobFunction = "";
  let jobFunctionConf = "none";
  const fnLabeled = extractLabeledValue(lines, ["Job Function", "Function", "Department / Function", "Domain / Function"]);
  if (fnLabeled) {
    jobFunction = fnLabeled.value;
    jobFunctionConf = fnLabeled.confidence;
  } else if (/(software engineer|developer|devops|sdet|data|ml engineer|full stack|backend|frontend)/i.test(title || text)) {
    jobFunction = "Engineering / Technology";
    jobFunctionConf = "low";
  }

  // 4. Employment Type
  let jobType = "";
  let jobTypeConf = "none";
  const empLabeled = extractLabeledValue(lines, ["Employment Type", "Job Type", "Position Type", "Engagement Type"]);
  if (empLabeled) {
    jobType = empLabeled.value;
    jobTypeConf = empLabeled.confidence;
  } else if (/internship\s*(?:\+|with|and|to)\s*(?:ppo|full[\s-]*time)/i.test(text)) {
    jobType = "Internship + Full Time";
    jobTypeConf = "medium";
  } else if (/\bfull[\s-]*time\b/i.test(text)) {
    jobType = "Full Time";
    jobTypeConf = "medium";
  } else if (/\binternship\b/i.test(text)) {
    jobType = "Internship";
    jobTypeConf = "medium";
  }

  // 5. Work Mode
  let workMode = "";
  let workModeConf = "none";
  const wmLabeled = extractLabeledValue(lines, ["Work Mode", "Working Mode", "Mode of Work"]);
  if (wmLabeled) {
    workMode = wmLabeled.value;
    workModeConf = wmLabeled.confidence;
  } else if (/\bhybrid\b/i.test(text)) {
    workMode = "Hybrid";
    workModeConf = "medium";
  } else if (/\bremote\b|\bwork from home\b|\bWFH\b/i.test(text)) {
    workMode = "Remote";
    workModeConf = "medium";
  } else if (/\bon[\s-]*site\b|\bin[\s-]*office\b|\bwork from office\b/i.test(text)) {
    workMode = "On-site";
    workModeConf = "medium";
  }

  // 6. Locations
  let location = "";
  let locationConf = "none";
  const locLabeled = extractLabeledValue(lines, ["Job Location", "Work Location", "Locations", "Location", "Office Locations", "Offices"]);
  if (locLabeled) {
    location = locLabeled.value;
    locationConf = locLabeled.confidence;
  } else {
    const officesMatch = text.match(/offices?\s+in\s+([A-Za-z, \t&/-]{3,80})/i);
    if (officesMatch) {
      location = cleanLine(officesMatch[1]).replace(/\.$/, "");
      locationConf = "medium";
    } else {
      const foundCities = KNOWN_CITIES.filter((city) => new RegExp(`\\b${escapeRegExp(city)}\\b`, "i").test(text));
      if (foundCities.length > 0) {
        location = [...new Set(foundCities)].join(", ");
        locationConf = "low";
      }
    }
  }

  // 7. CTC / Package Range & packageLPA
  const { ctcRange, packageLPA, confidence: ctcConf } = extractCtcInfo(text, lines);

  // 8. Joining Period
  let joiningPeriod = "";
  let joiningConf = "none";
  const joinLabeled = extractLabeledValue(lines, [
    "Joining Period",
    "Joining Date",
    "Date of Joining",
    "Expected Joining",
    "Joining"
  ]);
  if (joinLabeled) {
    joiningPeriod = joinLabeled.value;
    joiningConf = joinLabeled.confidence;
  }

  // 9. Bond / Service Agreement
  let bondAgreement = "";
  let bondConf = "none";
  const bondLabeled = extractLabeledValue(lines, [
    "Bond / Service Agreement",
    "Service Agreement",
    "Bond Details",
    "Bond",
    "Service Bond"
  ]);
  if (bondLabeled) {
    bondAgreement = bondLabeled.value;
    bondConf = bondLabeled.confidence;
  } else if (/\bno\s+bond\b|\bno\s+service\s+agreement\b/i.test(text)) {
    bondAgreement = "No Bond";
    bondConf = "medium";
  } else {
    const bondMatch = text.match(/(?:bond|service agreement)\s*(?:of|:)?\s*(\d+\s*(?:year|years|month|months)[^.\n]{0,60})/i);
    if (bondMatch) {
      bondAgreement = cleanLine(bondMatch[1]);
      bondConf = "medium";
    }
  }

  // 10. Company Profile
  let companyProfile = "";
  let companyProfileConf = "none";
  const cpLabeled = extractLabeledValue(lines, ["Company Profile", "About Company", "About Us", "Company Overview"]);
  if (cpLabeled && cpLabeled.value.length > 25) {
    companyProfile = cpLabeled.value;
    companyProfileConf = cpLabeled.confidence;
  } else {
    const aboutSec = extractSectionBlock(
      lines,
      [/^(?:\d+\.\s*)?About\s+(?:the\s+)?Company\b/i, /^Company\s+(?:Profile|Overview)\b/i],
      [/^Why\s+students/i, ...genericSectionStops],
      6
    );
    if (aboutSec) {
      companyProfile = aboutSec.value;
      companyProfileConf = "high";
    }
  }

  // 11. Role Description & Responsibilities
  let roleDescription = "";
  let roleDescConf = "none";
  const rdSec = extractSectionBlock(
    lines,
    [/^(?:\d+\.\s*)?(?:Job\s+Description|Role\s+Description|Roles?\s*(?:&|and)\s*Responsibilities|Key\s+Responsibilities|Responsibilities)\b/i],
    genericSectionStops,
    10
  );
  if (rdSec) {
    roleDescription = rdSec.value;
    roleDescConf = "high";
  } else {
    const rdLabeled = extractLabeledValue(lines, ["Job Description", "Role Description", "Responsibilities"]);
    if (rdLabeled) {
      roleDescription = rdLabeled.value;
      roleDescConf = rdLabeled.confidence;
    }
  }

  // 12. Required Skills
  let requiredSkills = [];
  let skillsConf = "none";
  const skillsLabeled = extractLabeledValue(lines, ["Required Skills", "Key Skills", "Technical Skills", "Skills Required", "Skills"]);
  if (skillsLabeled) {
    requiredSkills = skillsLabeled.value
      .split(/[,;/•|]+/)
      .map((s) => cleanLine(s))
      .filter((s) => s.length >= 2 && s.length <= 40);
    if (requiredSkills.length > 0) skillsConf = skillsLabeled.confidence;
  }
  if (requiredSkills.length === 0) {
    const detectedSkills = SKILL_KEYWORDS.filter((skill) => {
      const pattern = skill === "C++" || skill === "C#" || skill === "CI/CD"
        ? new RegExp(escapeRegExp(skill), "i")
        : new RegExp(`\\b${escapeRegExp(skill)}\\b`, "i");
      return pattern.test(text);
    });
    if (detectedSkills.length > 0) {
      requiredSkills = [...new Set(detectedSkills)].slice(0, 15);
      skillsConf = "medium";
    }
  }

  // 13. Perks & Benefits
  let perksAndBenefits = "";
  let perksConf = "none";
  const perksSec = extractSectionBlock(
    lines,
    [/^(?:\d+\.\s*)?(?:Perks\s*(?:&|and)\s*Benefits|Benefits|Why\s+(?:students\s+choose|join))\b/i],
    genericSectionStops,
    8
  );
  if (perksSec) {
    perksAndBenefits = perksSec.value;
    perksConf = "medium";
  } else {
    const perksLabeled = extractLabeledValue(lines, ["Perks & Benefits", "Perks and Benefits", "Perks", "Benefits"]);
    if (perksLabeled) {
      perksAndBenefits = perksLabeled.value;
      perksConf = perksLabeled.confidence;
    }
  }

  // 14. Applicable Departments / Courses
  const applicableCourses = [];
  for (const course of KNOWN_COURSES) {
    if (course.patterns.some((re) => re.test(text))) {
      applicableCourses.push(course.label);
    }
  }
  const coursesConf = applicableCourses.length > 0 ? "medium" : "none";

  // 15. Eligible Passing Batch
  let eligibleBatch = "";
  let batchConf = "none";
  const batchLabeled = extractLabeledValue(lines, ["Eligible Batch", "Passing Batch", "Graduating Batch", "Batch"]);
  if (batchLabeled && /20\d{2}/.test(batchLabeled.value)) {
    eligibleBatch = batchLabeled.value.match(/20\d{2}(?:\s*[-–]\s*\d{2,4})?/)[0];
    batchConf = batchLabeled.confidence;
  } else {
    const batchMatch = text.match(/(?:for\s+the\s+|batch\s*(?:of|:)?\s*|graduating\s+batch\s*[:\-]?\s*)(202[4-9]|203\d)/i)
      || text.match(/\b(202[5-9]|203\d)\s+(?:graduating\s+)?batch\b/i);
    if (batchMatch) {
      eligibleBatch = batchMatch[1];
      batchConf = "high";
    }
  }

  // 16. Minimum CGPA
  let minCGPA = "";
  let cgpaConf = "none";
  const cgpaMatch =
    text.match(/(?:minimum|min\.?|cut[\s-]*off)?\s*CGPA\s*(?:required|of|:|>=|≥)?\s*(\d(?:\.\d{1,2})?)/i) ||
    text.match(/(?:minimum|min\.?)\s*(\d(?:\.\d{1,2})?)\s*CGPA/i);
  if (cgpaMatch) {
    const val = parseFloat(cgpaMatch[1]);
    if (val > 0 && val <= 10) {
      minCGPA = String(val);
      cgpaConf = "high";
    }
  }

  // 17. Class 10 Percentage
  let tenthPercentage = "";
  let tenthConf = "none";
  const tenthMatch = text.match(/(?:Class\s*(?:10|X|10th)|10th|SSLC)\s*(?:marks|percentage|score|aggregate)?\s*(?:of|:|>=|≥|-)?\s*(\d{2}(?:\.\d{1,2})?)\s*%/i);
  if (tenthMatch) {
    tenthPercentage = tenthMatch[1];
    tenthConf = "high";
  }

  // 18. Class 12 / Diploma Percentage
  let twelfthPercentage = "";
  let twelfthConf = "none";
  const twelfthMatch = text.match(/(?:Class\s*(?:12|XII|12th)|12th|PUC|Diploma)\s*(?:\/\s*Diploma)?\s*(?:marks|percentage|score|aggregate)?\s*(?:of|:|>=|≥|-)?\s*(\d{2}(?:\.\d{1,2})?)\s*%/i);
  if (twelfthMatch) {
    twelfthPercentage = twelfthMatch[1];
    twelfthConf = "high";
  }

  // 19. Allowed Standing Backlogs
  let allowedBacklogs = "";
  let backlogsConf = "none";
  if (/\bno\s+(?:active|standing|current|live)?\s*backlogs?\b|\bzero\s+(?:active|standing)?\s*backlogs?\b|\b0\s+(?:active|standing)?\s*backlogs?\b/i.test(text)) {
    allowedBacklogs = "0";
    backlogsConf = "high";
  } else {
    const blMatch = text.match(/(?:allowed|maximum|max\.?)?\s*(?:active|standing)?\s*backlogs?\s*(?:allowed)?\s*[:\-–—]?\s*(\d{1,2})\b/i);
    if (blMatch) {
      allowedBacklogs = blMatch[1];
      backlogsConf = "medium";
    }
  }

  // 20. Screening Questions
  const screeningQuestions = [];
  const qSec = extractSectionBlock(
    lines,
    [/^(?:\d+\.\s*)?(?:Screening\s+Questions|Additional\s+Questions|Application\s+Questions)\b/i],
    genericSectionStops,
    8
  );
  if (qSec) {
    for (const qLine of qSec.value.split("\n")) {
      const cleaned = cleanLine(qLine.replace(/^(?:\d+[.)]|[•·\-*])\s*/, ""));
      if (cleaned.length > 8) {
        screeningQuestions.push({
          question: cleaned,
          type: /\b(?:yes\s*\/\s*no|willing|comfortable|active)\b/i.test(cleaned) ? "Yes/No" : "Short Text",
          required: true
        });
      }
    }
  }
  const questionsConf = screeningQuestions.length > 0 ? "medium" : "none";

  // 21. Hiring Stages
  const stages = extractStages(text, lines);
  const stagesConf = stages.length > 0 ? "medium" : "none";

  // 22. Placement Tier
  let placementTier = "";
  let tierConf = "none";
  const tierLabeled = extractLabeledValue(lines, ["Placement Tier", "Tier", "Category", "Offer Category"]);
  if (tierLabeled) {
    placementTier = tierLabeled.value;
    tierConf = tierLabeled.confidence;
  } else {
    const tierMatch = text.match(/\b(Tier\s*[123]|Super\s*Dream|Dream\s*Company|Dream\s*Offer|Core\s*Tier)\b/i);
    if (tierMatch) {
      placementTier = cleanLine(tierMatch[1]);
      tierConf = "medium";
    }
  }

  // 23. Industry Domain
  let industryDomain = "";
  let domainConf = "none";
  const domainLabeled = extractLabeledValue(lines, ["Industry Domain", "Industry", "Sector", "Domain"]);
  if (domainLabeled) {
    industryDomain = domainLabeled.value;
    domainConf = domainLabeled.confidence;
  } else {
    const domMatch = text.match(/\ba\s+([a-z0-9 &/-]{4,45}?)\s+company\b/i);
    if (domMatch) {
      industryDomain = cleanLine(domMatch[1]);
      domainConf = "low";
    }
  }

  // 24. Offer Policy
  let offerPolicy = "";
  let offerPolicyConf = "none";
  const offerLabeled = extractLabeledValue(lines, ["Offer Policy", "Placement Policy", "Dream Company Rule"]);
  if (offerLabeled) {
    offerPolicy = offerLabeled.value;
    offerPolicyConf = offerLabeled.confidence;
  } else {
    const offerLine = lines.find((l) => /higher-tier offer|single offer|offer policy|dream policy/i.test(l));
    if (offerLine) {
      offerPolicy = cleanLine(offerLine);
      offerPolicyConf = "low";
    }
  }

  // 25. Withdrawal Policy
  let withdrawalPolicy = "";
  let withdrawalConf = "none";
  const withdrawLabeled = extractLabeledValue(lines, ["Withdrawal Policy", "Withdrawal Options", "Opt-out Policy"]);
  if (withdrawLabeled) {
    withdrawalPolicy = withdrawLabeled.value;
    withdrawalConf = withdrawLabeled.confidence;
  } else {
    const wLine = lines.find((l) => /\bwithdraw(?:al)?\b/i.test(l));
    if (wLine) {
      withdrawalPolicy = cleanLine(wLine);
      withdrawalConf = "low";
    }
  }

  // 26. Application Start Date & Deadline
  let applicationStartDate = "";
  let startDateConf = "none";
  const startLabeled = extractLabeledValue(lines, ["Application Start Date", "Registration Start", "Applications Open", "Start Date"]);
  if (startLabeled) {
    const iso = parseDateStringToIso(startLabeled.value);
    if (iso) {
      applicationStartDate = iso;
      startDateConf = startLabeled.confidence;
    }
  }

  let deadline = "";
  let deadlineConf = "none";
  const deadlineLabeled = extractLabeledValue(lines, [
    "Application Deadline",
    "Last Date to Apply",
    "Registration Deadline",
    "Closing Date",
    "Deadline",
    "Apply By"
  ]);
  if (deadlineLabeled) {
    const iso = parseDateStringToIso(deadlineLabeled.value);
    if (iso) {
      deadline = iso;
      deadlineConf = deadlineLabeled.confidence;
    }
  }

  const draft = {
    companyName,
    title,
    jobFunction,
    jobType,
    workMode,
    location,
    ctcRange,
    packageLPA: packageLPA === "" ? "" : String(packageLPA),
    joiningPeriod,
    bondAgreement,
    companyProfile,
    roleDescription,
    requiredSkills,
    perksAndBenefits,
    applicableCourses,
    eligibleBatch,
    minCGPA,
    tenthPercentage,
    twelfthPercentage,
    allowedBacklogs,
    screeningQuestions,
    stages,
    placementTier,
    industryDomain,
    offerPolicy,
    withdrawalPolicy,
    applicationStartDate,
    deadline,
    status: "Draft"
  };

  function meta(val, confidence) {
    const isEmpty =
      val === "" ||
      val === null ||
      val === undefined ||
      (Array.isArray(val) && val.length === 0);
    return {
      confidence: isEmpty ? "none" : confidence,
      needsReview: isEmpty || confidence === "low" || confidence === "none"
    };
  }

  const fieldMeta = {
    companyName: meta(companyName, companyNameConf),
    title: meta(title, titleConf),
    jobFunction: meta(jobFunction, jobFunctionConf),
    jobType: meta(jobType, jobTypeConf),
    workMode: meta(workMode, workModeConf),
    location: meta(location, locationConf),
    ctcRange: meta(ctcRange, ctcConf),
    packageLPA: meta(draft.packageLPA, ctcConf),
    joiningPeriod: meta(joiningPeriod, joiningConf),
    bondAgreement: meta(bondAgreement, bondConf),
    companyProfile: meta(companyProfile, companyProfileConf),
    roleDescription: meta(roleDescription, roleDescConf),
    requiredSkills: meta(requiredSkills, skillsConf),
    perksAndBenefits: meta(perksAndBenefits, perksConf),
    applicableCourses: meta(applicableCourses, coursesConf),
    eligibleBatch: meta(eligibleBatch, batchConf),
    minCGPA: meta(minCGPA, cgpaConf),
    tenthPercentage: meta(tenthPercentage, tenthConf),
    twelfthPercentage: meta(twelfthPercentage, twelfthConf),
    allowedBacklogs: meta(allowedBacklogs, backlogsConf),
    screeningQuestions: meta(screeningQuestions, questionsConf),
    stages: meta(stages, stagesConf),
    placementTier: meta(placementTier, tierConf),
    industryDomain: meta(industryDomain, domainConf),
    offerPolicy: meta(offerPolicy, offerPolicyConf),
    withdrawalPolicy: meta(withdrawalPolicy, withdrawalConf),
    applicationStartDate: meta(applicationStartDate, startDateConf),
    deadline: meta(deadline, deadlineConf)
  };

  const keys = Object.keys(fieldMeta);
  const needsReviewCount = keys.filter((k) => fieldMeta[k].needsReview).length;
  const detectedCount = keys.filter((k) => fieldMeta[k].confidence !== "none").length;

  return {
    extractor: "keyword-section-v1",
    sourceFileName: fileName,
    draft,
    fieldMeta,
    summary: {
      totalFields: keys.length,
      detectedCount,
      needsReviewCount
    }
  };
}

module.exports = {
  parseWithKeywords
};
