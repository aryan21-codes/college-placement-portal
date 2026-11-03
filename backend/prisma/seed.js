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

  console.log("Sample data created successfully!");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });