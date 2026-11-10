const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  // Create sample companies
  const company1 = await prisma.company.create({
    data: {
      name: "Google",
      website: "https://google.com",
      location: "Bangalore"
    }
  });

  const company2 = await prisma.company.create({
    data: {
      name: "Microsoft",
      website: "https://microsoft.com",
      location: "Bangalore"
    }
  });

  // Create placement drives
  const drive1 = await prisma.placementDrive.create({
    data: {
      companyId: company1.id,
      title: "Software Engineer",
      packageLPA: 25,
      minCGPA: 7.0,
      deadline: new Date("2027-12-31")
    }
  });

  const drive2 = await prisma.placementDrive.create({
    data: {
      companyId: company2.id,
      title: "Software Development Engineer",
      packageLPA: 18,
      minCGPA: 6.5,
      deadline: new Date("2027-12-31")
    }
  });

  // Create students with user accounts
  const student1 = await prisma.student.create({
    data: {
      usn: "1CM24CS001",
      name: "Rahul Sharma",
      branch: "CSE",
      batch: 2028,
      cgpa: 8.5,
      user: {
        create: {
          email: "rahul@example.com",
          password: "demo_password_1"
        }
      }
    }
  });

  const student2 = await prisma.student.create({
    data: {
      usn: "1CM24CS002",
      name: "Priya Sharma",
      branch: "CSE",
      batch: 2028,
      cgpa: 8.2,
      user: {
        create: {
          email: "priya@example.com",
          password: "demo_password_2"
        }
      }
    }
  });

  // Create applications
  await prisma.application.create({
    data: {
      studentId: student1.id,
      driveId: drive1.id,
      status: "SELECTED"
    }
  });

  await prisma.application.create({
    data: {
      studentId: student2.id,
      driveId: drive2.id,
      status: "APPLIED"
    }
  });

  // Seed Module 4: Education Profiles for student1 (matching screenshots)
  // 1. Class 10 CBSE
  const class10Education = await prisma.education.create({
    data: {
      studentId: student1.id,
      institutionName: "NARAYANA E-TECHNO SCHOOL",
      boardOrUniversity: "CBSE",
      degreeOrProgram: "10th",
      department: null,
      branch: "NA",
      educationType: "CLASS_10",
      studyMode: "Full Time",
      startYear: 2019,
      endYear: 2020,
      marksObtained: 384,
      maxMarks: 500,
      percentage: 76.8,
      cgpa: 7.68,
      verificationStatus: "VERIFIED",
      lockStatus: "LOCKED"
    }
  });

  // 2. Class 12 CBSE (with 1 year gap to B.E.)
  const class12Education = await prisma.education.create({
    data: {
      studentId: student1.id,
      institutionName: "NARAYANA PU COLLEGE",
      boardOrUniversity: "CBSE",
      degreeOrProgram: "12th",
      department: "Science",
      branch: "PCMB",
      educationType: "CLASS_12",
      studyMode: "Full Time",
      startYear: 2020,
      endYear: 2022,
      marksObtained: 475,
      maxMarks: 500,
      percentage: 95.0,
      cgpa: 9.5,
      verificationStatus: "VERIFIED",
      lockStatus: "LOCKED"
    }
  });

  // 3. Current Degree (B.E. Information Science and Engineering)
  const currentEducation = await prisma.education.create({
    data: {
      studentId: student1.id,
      institutionName: "CMR Institute of Technology, Bangalore",
      boardOrUniversity: "VTU",
      degreeOrProgram: "B.E.",
      department: "Department of Engineering",
      branch: "Information Science and Engineering",
      educationType: "CURRENT",
      studyMode: "Full Time",
      startYear: 2023,
      endYear: 2027,
      cgpa: 8.83,
      percentage: 88.3,
      verificationStatus: "VERIFIED",
      lockStatus: "LOCKED",
      institutionalRollNo: "1CR23IS058",
      currentSemester: "7th",
      passoutBatch: 2027
    }
  });

  // Seed Module 5: Semester Results for Current Degree (Semesters 1-6 from screenshot)
  const semesterScores = [
    { semester: 1, cgpa: 8.55, sgpa: 8.55, ongoingBacklogs: 0, totalBacklogs: 0 },
    { semester: 2, cgpa: 8.68, sgpa: 8.80, ongoingBacklogs: 0, totalBacklogs: 0 },
    { semester: 3, cgpa: 8.84, sgpa: 9.14, ongoingBacklogs: 0, totalBacklogs: 0 },
    { semester: 4, cgpa: 8.83, sgpa: 8.84, ongoingBacklogs: 0, totalBacklogs: 0 },
    { semester: 5, cgpa: 8.83, sgpa: 8.82, ongoingBacklogs: 0, totalBacklogs: 0 },
    { semester: 6, cgpa: 8.83, sgpa: 8.83, ongoingBacklogs: 0, totalBacklogs: 0 }
  ];

  for (const sem of semesterScores) {
    const semRecord = await prisma.semesterResult.create({
      data: {
        educationId: currentEducation.id,
        ...sem
      }
    });

    // Seed Module 6: Semester-wise document metadata
    await prisma.document.create({
      data: {
        educationId: currentEducation.id,
        semesterResultId: semRecord.id,
        studentId: student1.id,
        documentType: "SEMESTER_MARKSHEET",
        fileName: `SEM_${sem.semester}_MARKSHEET.pdf`,
        fileUrl: `/uploads/documents/sem_${sem.semester}_marksheet.pdf`,
        fileSize: 245000,
        mimeType: "application/pdf",
        uploadedBy: student1.name
      }
    });
  }

  // Seed Module 6: Class 10 & 12 Marksheets and Current Degree Marksheet
  await prisma.document.create({
    data: {
      educationId: class10Education.id,
      studentId: student1.id,
      documentType: "CLASS_10_MARKSHEET",
      fileName: "10TH MARKS CARD_co....pdf",
      fileUrl: "/uploads/documents/10th_marks_card_rahul.pdf",
      fileSize: 312000,
      mimeType: "application/pdf",
      uploadedBy: student1.name
    }
  });

  await prisma.document.create({
    data: {
      educationId: class12Education.id,
      studentId: student1.id,
      documentType: "CLASS_12_MARKSHEET",
      fileName: "12TH MARKS CARD.pdf",
      fileUrl: "/uploads/documents/12th_marks_card_rahul.pdf",
      fileSize: 298000,
      mimeType: "application/pdf",
      uploadedBy: student1.name
    }
  });

  await prisma.document.create({
    data: {
      educationId: currentEducation.id,
      studentId: student1.id,
      documentType: "CURRENT_DEGREE_MARKSHEET",
      fileName: "BE_CONSOLIDATED_MARKSHEET.pdf",
      fileUrl: "/uploads/documents/be_consolidated_rahul.pdf",
      fileSize: 420000,
      mimeType: "application/pdf",
      uploadedBy: student1.name
    }
  });

  console.log("Sample data created successfully (including Education, Semesters, Documents)!");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });