// An error with an HTTP status that the error handler sends to the client as-is.
export default class ApiError extends Error {
  constructor(status, message, fields) {
    super(message)
    this.status = status
    if (fields) this.fields = fields
  }

  static badRequest(message, fields) {
    return new ApiError(400, message, fields)
  }
  static unauthorized(message = 'Please sign in to continue.') {
    return new ApiError(401, message)
  }
  static forbidden(message = 'You are not allowed to do this.') {
    return new ApiError(403, message)
  }
  static notFound(message = 'Not found.') {
    return new ApiError(404, message)
  }
  static conflict(message, fields) {
    return new ApiError(409, message, fields)
  }
}
