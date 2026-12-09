const express = require("express");
const router = express.Router();

const {
  getPlacementStats
} = require("../controllers/placement.controller");

router.get("/stats", getPlacementStats);

module.exports = router;