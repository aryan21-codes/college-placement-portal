const prisma = require("../config/prisma");

exports.getCompanies = async (req, res) => {
  try {
    const companies = await prisma.company.findMany({
      include: {
        drives: true
      }
    });

    res.json(companies);
  } catch (error) {
    console.error("Error fetching companies:", error);
    res.status(500).json({
      message: "Error fetching companies"
    });
  }
};

exports.getCompanyById = async (req, res) => {
  try {
    const company = await prisma.company.findUnique({
      where: {
        id: req.params.id
      },
      include: {
        drives: true
      }
    });

    if (!company) {
      return res.status(404).json({
        message: "Company not found"
      });
    }

    res.json(company);
  } catch (error) {
    console.error("Error fetching company:", error);
    res.status(500).json({
      message: "Error fetching company"
    });
  }
};