const express = require("express");
const { getHealth, getDatabaseHealth } = require("./health.controller");

const router = express.Router();

router.get("/health", getHealth);
router.get("/db-test", getDatabaseHealth);

module.exports = router;
