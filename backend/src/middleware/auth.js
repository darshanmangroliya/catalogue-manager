import jwt from 'jsonwebtoken'
import env from '../config/env.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'

export const COOKIE_NAME = 'cm_token'

// Accepts the httpOnly cookie set at login, or an "Authorization: Bearer <token>" header (handy for scripts).
function readToken(req) {
  const header = req.get('authorization')
  if (header?.startsWith('Bearer ')) return header.slice(7)
  return req.cookies?.[COOKIE_NAME] || null
}

export async function requireAuth(req, _res, next) {
  const token = readToken(req)
  if (!token) return next(ApiError.unauthorized())

  let payload
  try {
    payload = jwt.verify(token, env.JWT_SECRET)
  } catch {
    return next(ApiError.unauthorized('Your session has expired. Please sign in again.'))
  }

  const user = await User.findById(payload.sub)
  if (!user || user.tokenVersion !== payload.tv) {
    return next(ApiError.unauthorized('Your session has expired. Please sign in again.'))
  }
  req.user = user
  next()
}
