const prisma = require("../config/prisma");

exports.getPlacementStats = async (req, res) => {
  try {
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

    const packages = selectedApplications.map(
      (application) => application.drive.packageLPA
    );

    const highestPackage = packages.length
      ? Math.max(...packages)
      : 0;

    const averagePackage = packages.length
      ? packages.reduce((sum, value) => sum + value, 0) / packages.length
      : 0;

    res.json({
      totalStudents,
      placedStudents: placedStudents.length,
      placementPercentage: totalStudents
        ? Number((placedStudents.length / totalStudents * 100).toFixed(2))
        : 0,
      totalCompanies,
      highestPackage,
      averagePackage: Number(averagePackage.toFixed(2))
    });
  } catch (error) {
    console.error("Error fetching placement stats:", error);

    res.status(500).json({
      message: "Error fetching placement statistics"
    });
  }
};