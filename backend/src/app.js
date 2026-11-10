const express = require("express");
const cors = require("cors");
require("dotenv").config();
const prisma = require("./config/prisma");
const studentRoutes = require("./routes/student.routes");
const placementRoutes = require("./routes/placement.routes");
const companyRoutes = require("./routes/company.routes");
const educationRoutes = require("./modules/education/education.routes");
const semesterRoutes = require("./modules/semester-results/semester.routes");
const documentRoutes = require("./modules/documents/document.routes");

const app = express();

app.use(cors());
app.use(express.json());
app.use("/api/students", studentRoutes);
app.use("/api/placements", placementRoutes);
app.use("/api/companies", companyRoutes);
app.use("/api/education", educationRoutes);
app.use("/api/semester-results", semesterRoutes);
app.use("/api/documents", documentRoutes);

app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    message: "Placement Portal Backend is running"
  });
});

app.get("/api/db-test", async (req, res) => {
  try {
    const students = await prisma.student.count();

    res.json({
      database: "Connected",
      students
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      database: "Connection failed"
    });
  }
});

const PORT = process.env.PORT || 5001;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
