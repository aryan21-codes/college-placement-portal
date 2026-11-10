const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");

const prisma = new PrismaClient();

const SALT_ROUNDS = 12;

async function getOrCreateCompany(data) {
  const existingCompany = await prisma.company.findFirst({
    where: { name: data.name }
  });

  if (existingCompany) {
    return prisma.company.update({
      where: { id: existingCompany.id },
      data
    });
  }

  return prisma.company.create({ data });
}

async function getOrCreateDrive(data) {
  const existingDrive = await prisma.placementDrive.findFirst({
    where: {
      companyId: data.companyId,
      title: data.title
    }
  });

  if (existingDrive) {
    return prisma.placementDrive.update({
      where: { id: existingDrive.id },
      data
    });
  }

  return prisma.placementDrive.create({ data });
}

async function upsertFpcUser({ email, demoPassword, collegeId }) {
  const existingUser = await prisma.user.findUnique({
    where: { email }
  });

  const passwordHash =
    existingUser?.passwordHash || (await bcrypt.hash(demoPassword, SALT_ROUNDS));

  return prisma.user.upsert({
    where: { email },
    update: {
      password: passwordHash,
      passwordHash,
      role: "FPC",
      isActive: true,
      collegeId
    },
    create: {
      email,
      password: passwordHash,
      passwordHash,
      role: "FPC",
      isActive: true,
      collegeId
    }
  });
}

async function upsertStudent(studentData) {
  const existingUser = await prisma.user.findUnique({
    where: { email: studentData.email }
  });

  // Preserve an existing bcrypt hash instead of resetting passwords
  // every time the seed script runs.
  const passwordHash =
    existingUser?.passwordHash ||
    (await bcrypt.hash(studentData.demoPassword, SALT_ROUNDS));

  const user = await prisma.user.upsert({
    where: { email: studentData.email },

    update: {
      password: passwordHash,
      passwordHash,
      role: "STUDENT",
      isActive: true,
      collegeId: studentData.collegeId
    },

    create: {
      email: studentData.email,
      password: passwordHash,
      passwordHash,
      role: "STUDENT",
      isActive: true,
      collegeId: studentData.collegeId
    }
  });

  const student = await prisma.student.upsert({
    where: { usn: studentData.usn },

    update: {
      userId: user.id,
      name: studentData.name,
      branch: "ISE",
      department: "ISE",
      batch: 2028,
      cgpa: studentData.cgpa,
      collegeId: studentData.collegeId,
      dateOfBirth: studentData.dateOfBirth,
      gender: studentData.gender,
      phoneNumber: studentData.phoneNumber,
      personalEmail: studentData.personalEmail,
      admissionYear: 2024,
      currentSemester: 4
    },

    create: {
      userId: user.id,
      usn: studentData.usn,
      name: studentData.name,
      branch: "ISE",
      department: "ISE",
      batch: 2028,
      cgpa: studentData.cgpa,
      collegeId: studentData.collegeId,
      dateOfBirth: studentData.dateOfBirth,
      gender: studentData.gender,
      phoneNumber: studentData.phoneNumber,
      personalEmail: studentData.personalEmail,
      admissionYear: 2024,
      currentSemester: 4
    }
  });

  const defaultFieldStatuses = [
    {
      fieldName: "FULL_NAME",
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: true
    },
    {
      fieldName: "DATE_OF_BIRTH",
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: true
    },
    {
      fieldName: "GENDER",
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: true
    },
    {
      fieldName: "COLLEGE",
      isVerified: true,
      isLocked: true,
      verificationSource: "COLLEGE_POLICY",
      allowChangeRequest: false
    },
    {
      fieldName: "PHONE_NUMBER",
      isVerified: true,
      isLocked: false,
      verificationSource: "PHONE_OTP",
      allowChangeRequest: false
    },
    {
      fieldName: "PRIMARY_EMAIL",
      isVerified: true,
      isLocked: true,
      verificationSource: "COLLEGE_POLICY",
      allowChangeRequest: false
    },
    {
      fieldName: "PERSONAL_EMAIL",
      isVerified: true,
      isLocked: false,
      verificationSource: "EMAIL_OTP",
      allowChangeRequest: false
    },
    {
      fieldName: "PROFILE_PHOTO",
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: false
    }
  ];

  for (const status of defaultFieldStatuses) {
    await prisma.profileFieldStatus.upsert({
      where: {
        studentId_fieldName: {
          studentId: student.id,
          fieldName: status.fieldName
        }
      },
      update: {},
      create: {
        studentId: student.id,
        ...status,
        verifiedAt: status.isVerified ? new Date() : null
      }
    });
  }

  return student;
}

async function upsertEducation(studentId, data) {
  return prisma.education.upsert({
    where: {
      studentId_type: {
        studentId,
        type: data.type
      }
    },

    update: data,

    create: {
      studentId,
      ...data
    }
  });
}

async function upsertSemesterResult(educationId, data) {
  return prisma.semesterResult.upsert({
    where: {
      educationId_semesterNumber: {
        educationId,
        semesterNumber: data.semesterNumber
      }
    },

    update: data,

    create: {
      educationId,
      ...data
    }
  });
}

async function seedStudentEducation(student, sampleData) {
  const class10 = await upsertEducation(student.id, {
    type: "CLASS_10",
    status: "COMPLETED",
    institutionName: "DAV Public School",
    boardOrUniversity: "CBSE",
    startYear: 2019,
    endYear: 2021,
    percentage: 88.6,
    marksObtained: 443,
    maximumMarks: 500
  });

  const class12 = await upsertEducation(student.id, {
    type: "CLASS_12",
    status: "COMPLETED",
    institutionName: "Shanti Niketan Academy",
    boardOrUniversity: "CBSE",
    startYear: 2021,
    endYear: 2023,
    percentage: 78,
    marksObtained: 390,
    maximumMarks: 500
  });

  const undergraduate = await upsertEducation(student.id, {
    type: "UNDERGRADUATE",
    status: "PURSUING",
    institutionName: "CMR Institute of Technology",
    boardOrUniversity: "Visvesvaraya Technological University",
    degree: "B.Tech",
    department: "Information Science and Engineering",
    branch: "ISE",
    educationMode: "REGULAR",
    startYear: 2024,
    endYear: 2028,
    rollNumber: student.usn,
    cgpa: student.cgpa,
    currentSemester: 4
  });

  for (const result of sampleData.semesters) {
    await upsertSemesterResult(undergraduate.id, result);
  }

  return { class10, class12, undergraduate };
}

async function main() {
  console.log("Starting database seeding...\n");

  const college = await prisma.college.upsert({
    where: { code: "CMRIT" },

    update: {
      name: "CMR Institute of Technology",
      city: "Bengaluru",
      state: "Karnataka"
    },

    create: {
      name: "CMR Institute of Technology",
      code: "CMRIT",
      city: "Bengaluru",
      state: "Karnataka"
    }
  });

  console.log("CMRIT college created/verified.");

  await upsertFpcUser({
    email: "fpc@cmrit.ac.in",
    demoPassword: "demo_fpc_password",
    collegeId: college.id
  });

  console.log("FPC coordinator account created/verified.");

  const google = await getOrCreateCompany({
    name: "Google",
    website: "https://google.com",
    location: "Bangalore"
  });

  const microsoft = await getOrCreateCompany({
    name: "Microsoft",
    website: "https://microsoft.com",
    location: "Bangalore"
  });

  console.log("Companies created/verified.");

  const googleDrive = await getOrCreateDrive({
    companyId: google.id,
    title: "Software Engineer",
    packageLPA: 25,
    minCGPA: 7.0,
    deadline: new Date("2027-12-31")
  });

  const microsoftDrive = await getOrCreateDrive({
    companyId: microsoft.id,
    title: "Software Development Engineer",
    packageLPA: 18,
    minCGPA: 6.5,
    deadline: new Date("2027-12-31")
  });

  console.log("Placement drives created/verified.");

  const student1 = await upsertStudent({
    email: "rahul@example.com",
    demoPassword: "demo_password_1",
    usn: "1CM24CS001",
    name: "Rahul Sharma",
    cgpa: 8.5,
    collegeId: college.id,
    dateOfBirth: new Date("2004-05-12T00:00:00.000Z"),
    gender: "MALE",
    phoneNumber: "+919876543210",
    personalEmail: "rahul.personal@gmail.com"
  });

  const student2 = await upsertStudent({
    email: "priya@example.com",
    demoPassword: "demo_password_2",
    usn: "1CM24CS002",
    name: "Priya Sharma",
    cgpa: 8.2,
    collegeId: college.id,
    dateOfBirth: new Date("2004-09-20T00:00:00.000Z"),
    gender: "FEMALE",
    phoneNumber: "+919876543211",
    personalEmail: "priya.personal@gmail.com"
  });

  console.log("Student accounts and field statuses created/updated.");

  await seedStudentEducation(student1, {
    semesters: [
      { semesterNumber: 1, sgpa: 8.2, cgpa: 8.2 },
      { semesterNumber: 2, sgpa: 8.4, cgpa: 8.3 },
      { semesterNumber: 3, sgpa: 8.6, cgpa: 8.4 },
      { semesterNumber: 4, sgpa: 8.8, cgpa: 8.5 }
    ]
  });

  await seedStudentEducation(student2, {
    semesters: [
      { semesterNumber: 1, sgpa: 8.0, cgpa: 8.0 },
      { semesterNumber: 2, sgpa: 8.1, cgpa: 8.05 },
      { semesterNumber: 3, sgpa: 8.3, cgpa: 8.13 },
      { semesterNumber: 4, sgpa: 8.4, cgpa: 8.2 }
    ]
  });

  console.log("Education and semester records created/updated.");

  await prisma.application.upsert({
    where: {
      studentId_driveId: {
        studentId: student1.id,
        driveId: googleDrive.id
      }
    },
    update: { status: "SELECTED" },
    create: {
      studentId: student1.id,
      driveId: googleDrive.id,
      status: "SELECTED"
    }
  });

  await prisma.application.upsert({
    where: {
      studentId_driveId: {
        studentId: student2.id,
        driveId: microsoftDrive.id
      }
    },
    update: { status: "APPLIED" },
    create: {
      studentId: student2.id,
      driveId: microsoftDrive.id,
      status: "APPLIED"
    }
  });

  console.log("Applications created/verified.");

  console.log("\n==================================");
  console.log("DATABASE SEEDING COMPLETED");
  console.log("==================================");
  console.log("College: CMRIT");
  console.log("FPC User: fpc@cmrit.ac.in");
  console.log("Students: 2");
  console.log("Education records: 6");
  console.log("Semester results: 8");
  console.log("Companies: 2");
  console.log("Placement drives: 2");
  console.log("Applications: 2");
  console.log("==================================");
}

main()
  .catch((error) => {
    console.error("Database seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
