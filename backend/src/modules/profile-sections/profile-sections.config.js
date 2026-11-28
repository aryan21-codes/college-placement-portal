/**
 * Metadata registry for Student Profile multi-item sections
 * (Technical Skills, Languages, and Subjects).
 */
const PROFILE_SECTIONS = Object.freeze({
  skills: {
    key: "skills",
    model: "studentSkill",
    nameField: "skillName",
    nameLabel: "Skill name",
    nameMaxLength: 100,
    hasProficiency: true,
    proficiencyMaxLength: 50,
    entityLabel: "Skill",
    pluralLabel: "Skills",
    notFoundCode: "SKILL_NOT_FOUND",
    duplicateCode: "DUPLICATE_SKILL",
    duplicateMessage: "Skill already exists for this student"
  },
  languages: {
    key: "languages",
    model: "studentLanguage",
    nameField: "languageName",
    nameLabel: "Language name",
    nameMaxLength: 80,
    hasProficiency: true,
    proficiencyMaxLength: 50,
    entityLabel: "Language",
    pluralLabel: "Languages",
    notFoundCode: "LANGUAGE_NOT_FOUND",
    duplicateCode: "DUPLICATE_LANGUAGE",
    duplicateMessage: "Language already exists for this student"
  },
  subjects: {
    key: "subjects",
    model: "studentSubject",
    nameField: "subjectName",
    nameLabel: "Subject name",
    nameMaxLength: 150,
    hasProficiency: false,
    entityLabel: "Subject",
    pluralLabel: "Subjects",
    notFoundCode: "SUBJECT_NOT_FOUND",
    duplicateCode: "DUPLICATE_SUBJECT",
    duplicateMessage: "Subject already exists for this student"
  }
});

function getSectionConfig(sectionKey) {
  const config = PROFILE_SECTIONS[sectionKey];
  if (!config) {
    throw new Error(`Unknown profile section: ${sectionKey}`);
  }
  return config;
}

module.exports = {
  PROFILE_SECTIONS,
  getSectionConfig
};
