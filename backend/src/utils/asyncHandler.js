/**
 * Wraps an async Express route handler so rejected promises forward to error middleware.
 */
function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    return Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
