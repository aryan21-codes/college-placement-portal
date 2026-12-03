const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();
const prisma = require("./config/prisma");
const jobRoutes = require("./routes/job.routes");
const studentRoutes = require("./routes/student.routes");
const placementRoutes = require("./routes/placement.routes");
const companyRoutes = require("./routes/company.routes");

const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(path.join(__dirname, "../uploads")));
app.use("/api/jobs", jobRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/placements", placementRoutes);
app.use("/api/companies", companyRoutes);

app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    message: "Placement Portal Backend is running"
  });
});

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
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