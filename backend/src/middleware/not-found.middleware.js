const ApiError = require("../utils/ApiError");

function notFoundMiddleware(req, _res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`, "ROUTE_NOT_FOUND"));
}

module.exports = notFoundMiddleware;
