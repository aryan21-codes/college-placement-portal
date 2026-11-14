const express = require("express");
const authenticate = require("../middleware/auth.middleware");
const {
  getPlacementStats
} = require("../controllers/placement.controller");

const router = express.Router();

router.use(authenticate);

router.get("/stats", getPlacementStats);

module.exports = router;
