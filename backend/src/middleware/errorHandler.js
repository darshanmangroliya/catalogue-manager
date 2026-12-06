import mongoose from 'mongoose'
import ApiError from '../utils/ApiError.js'

export function notFound(req, _res, next) {
  next(ApiError.notFound(`No API route for ${req.method} ${req.originalUrl}`))
}

// Every error leaves the API as: { error: { message, fields? } }
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500
  let message = err.message
  let fields = err.fields

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400
    fields = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]))
    message = Object.values(fields)[0]
  } else if (err instanceof mongoose.Error.CastError) {
    status = 404
    message = 'Not found.'
  } else if (err?.code === 11000) {
    status = 409
    const key = Object.keys(err.keyPattern || err.keyValue || {}).pop() || 'value'
    message = `This ${key} is already in use.`
    fields = { [key]: message }
  } else if (err?.type === 'entity.parse.failed') {
    status = 400
    message = 'Request body is not valid JSON.'
  }

  if (status >= 500) {
    console.error(err)
    if (!(err instanceof ApiError)) message = 'Something went wrong on the server. Check the backend terminal for details.'
  }

  res.status(status).json({ error: { message, ...(fields ? { fields } : {}) } })
}
