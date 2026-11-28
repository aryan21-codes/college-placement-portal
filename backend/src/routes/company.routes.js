const express = require("express");
const authenticate = require("../middleware/auth.middleware");
const {
  getCompanies,
  getCompanyById
} = require("../controllers/company.controller");

const router = express.Router();

router.use(authenticate);

router.get("/", getCompanies);
router.get("/:id", getCompanyById);

module.exports = router;
