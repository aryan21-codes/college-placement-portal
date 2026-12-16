const DEFAULT_TALENTLENS_CONFIG = Object.freeze({
  enabled: false,
  minMatchScore: 50,
  weights: {
    skills: 45,
    cgpa: 25,
    academics: 15,
    experience: 15
  }
});

function normalizeTalentLensConfig(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      enabled: DEFAULT_TALENTLENS_CONFIG.enabled,
      minMatchScore: DEFAULT_TALENTLENS_CONFIG.minMatchScore,
      weights: { ...DEFAULT_TALENTLENS_CONFIG.weights }
    };
  }

  const rawWeights = raw.weights && typeof raw.weights === "object" ? raw.weights : {};
  const toWeight = (val, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
  };

  const minMatchRaw = Number(raw.minMatchScore);
  const minMatchScore = Number.isFinite(minMatchRaw)
    ? Math.max(0, Math.min(100, Math.round(minMatchRaw)))
    : DEFAULT_TALENTLENS_CONFIG.minMatchScore;

  return {
    enabled: Boolean(raw.enabled),
    minMatchScore,
    weights: {
      skills: toWeight(rawWeights.skills, DEFAULT_TALENTLENS_CONFIG.weights.skills),
      cgpa: toWeight(rawWeights.cgpa, DEFAULT_TALENTLENS_CONFIG.weights.cgpa),
      academics: toWeight(rawWeights.academics, DEFAULT_TALENTLENS_CONFIG.weights.academics),
      experience: toWeight(rawWeights.experience, DEFAULT_TALENTLENS_CONFIG.weights.experience)
    }
  };
}

function normalizeToken(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim();
}

function extractDriveSkills(drive) {
  if (Array.isArray(drive?.requiredSkills) && drive.requiredSkills.length > 0) {
    return drive.requiredSkills.map((s) => String(s || "").trim()).filter(Boolean);
  }
  const text = `${drive?.title || ""} ${drive?.roleDescription || ""}`.toLowerCase();
  const COMMON_SKILLS = [
    "JavaScript",
    "TypeScript",
    "React",
    "Node.js",
    "Python",
    "Java",
    "C++",
    "SQL",
    "PostgreSQL",
    "AWS",
    "Docker",
    "Analytics",
    "Machine Learning",
    "Data Structures"
  ];
  return COMMON_SKILLS.filter((skill) => text.includes(skill.toLowerCase()));
}

/**
 * Computes a deterministic 0-100 TalentLens profile match score for a student against a drive.
 */
function computeTalentLensScore(student, drive, rawConfig) {
  const config = normalizeTalentLensConfig(rawConfig);
  const requiredSkills = extractDriveSkills(drive);

  const studentSkillRows = Array.isArray(student?.skills) ? student.skills : [];
  const studentSubjectRows = Array.isArray(student?.subjects) ? student.subjects : [];
  const studentTokens = new Set([
    ...studentSkillRows.map((s) => normalizeToken(s.skillName || s)),
    ...studentSubjectRows.map((s) => normalizeToken(s.subjectName || s))
  ].filter(Boolean));

  const matchedSkills = [];
  const missingSkills = [];

  for (const reqSkill of requiredSkills) {
    const reqTok = normalizeToken(reqSkill);
    const isMatch = Array.from(studentTokens).some(
      (st) => st === reqTok || st.includes(reqTok) || reqTok.includes(st)
    );
    if (isMatch) {
      matchedSkills.push(reqSkill);
    } else {
      missingSkills.push(reqSkill);
    }
  }

  let skillsScore = 60;
  if (requiredSkills.length > 0) {
    skillsScore = Math.round((matchedSkills.length / requiredSkills.length) * 100);
  } else if (studentTokens.size > 0) {
    skillsScore = Math.min(100, 50 + studentTokens.size * 10);
  }

  // CGPA score
  const cgpa = typeof student?.cgpa === "number" ? student.cgpa : 0;
  const minCGPA = typeof drive?.minCGPA === "number" ? drive.minCGPA : 0;
  let cgpaScore = Math.round(Math.min(100, Math.max(0, (cgpa / 10) * 100)));
  if (minCGPA > 0) {
    if (cgpa >= minCGPA) {
      cgpaScore = Math.round(70 + ((cgpa - minCGPA) / Math.max(10 - minCGPA, 1)) * 30);
    } else {
      cgpaScore = Math.round((cgpa / minCGPA) * 65);
    }
  }
  cgpaScore = Math.min(100, Math.max(0, cgpaScore));

  // Academics score (10th, 12th, backlogs)
  const tenth = typeof student?.tenthPercentage === "number" ? student.tenthPercentage : null;
  const twelfth = typeof student?.twelfthPercentage === "number" ? student.twelfthPercentage : null;
  const academicParts = [tenth, twelfth].filter((v) => v !== null);
  const baseAcademic = academicParts.length > 0
    ? academicParts.reduce((a, b) => a + b, 0) / academicParts.length
    : 70;
  const backlogPenalty = student?.hasBacklogs === true ? 25 : 0;
  const academicsScore = Math.min(100, Math.max(0, Math.round(baseAcademic - backlogPenalty)));

  // Experience & resume score
  const expCount = Array.isArray(student?.workExperiences) ? student.workExperiences.length : 0;
  const hasResume = Boolean(student?.resumeFileName || student?.resumeUrl);
  let experienceScore = expCount >= 2 ? 90 : expCount === 1 ? 70 : 30;
  if (hasResume) experienceScore += 10;
  experienceScore = Math.min(100, experienceScore);

  const w = config.weights;
  const totalWeight = w.skills + w.cgpa + w.academics + w.experience || 100;
  const weightedTotal = Math.round(
    (skillsScore * w.skills +
      cgpaScore * w.cgpa +
      academicsScore * w.academics +
      experienceScore * w.experience) /
      totalWeight
  );

  return {
    matchScore: weightedTotal,
    meetsMatchThreshold: weightedTotal >= config.minMatchScore,
    matchBreakdown: {
      skills: skillsScore,
      cgpa: cgpaScore,
      academics: academicsScore,
      experience: experienceScore
    },
    matchedSkills,
    missingSkills
  };
}

module.exports = {
  DEFAULT_TALENTLENS_CONFIG,
  normalizeTalentLensConfig,
  computeTalentLensScore
};
