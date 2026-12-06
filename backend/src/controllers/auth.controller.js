import jwt from 'jsonwebtoken'
import env from '../config/env.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { COOKIE_NAME } from '../middleware/auth.js'

function issueSession(res, user, remember) {
  const expiresIn = remember ? env.JWT_REMEMBER_EXPIRES_IN : env.JWT_EXPIRES_IN
  const token = jwt.sign({ sub: user._id.toString(), tv: user.tokenVersion }, env.JWT_SECRET, { expiresIn })
  const { exp } = jwt.decode(token)
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true, // JavaScript in the page can't read it, so an XSS bug can't steal the session
    sameSite: 'strict', // not sent on requests started by other websites
    secure: process.env.COOKIE_SECURE === 'true', // only set this when serving over HTTPS
    path: '/',
    // "Remember me" keeps the cookie after the browser closes; otherwise it is a session cookie.
    ...(remember ? { expires: new Date(exp * 1000) } : {}),
  })
  return new Date(exp * 1000)
}

// GET /api/auth/status — tells the login page whether to show "Create owner account".
export async function status(_req, res) {
  const count = await User.estimatedDocumentCount()
  res.json({ setupRequired: count === 0 })
}

// POST /api/auth/setup — one-time creation of the owner account on a fresh install.
export async function setup(req, res) {
  if ((await User.countDocuments()) > 0) {
    throw ApiError.forbidden('The owner account already exists. Sign in instead.')
  }
  const user = new User({ name: req.body.name, email: req.body.email })
  await user.setPassword(req.body.password)
  user.lastLoginAt = new Date()
  await user.save()
  const expiresAt = issueSession(res, user, false)
  res.status(201).json({ user: user.toPublic(), expiresAt })
}

// POST /api/auth/login
export async function login(req, res) {
  const { email, password, remember } = req.body
  const user = await User.findOne({ email }).select('+passwordHash')
  // Same message whether the email or the password is wrong, so the form doesn't reveal which emails exist.
  if (!user || !(await user.checkPassword(password))) {
    throw ApiError.unauthorized('Invalid email or password.')
  }
  user.lastLoginAt = new Date()
  await user.save()
  const expiresAt = issueSession(res, user, remember)
  res.json({ user: user.toPublic(), expiresAt })
}

// POST /api/auth/logout
export function logout(_req, res) {
  res.clearCookie(COOKIE_NAME, { path: '/' })
  res.json({ ok: true })
}

// GET /api/auth/me
export function me(req, res) {
  res.json({ user: req.user.toPublic() })
}

// PATCH /api/auth/me
export async function updateProfile(req, res) {
  if (req.body.name !== undefined) req.user.name = req.body.name
  if (req.body.email !== undefined) req.user.email = req.body.email
  await req.user.save()
  res.json({ user: req.user.toPublic() })
}

// POST /api/auth/change-password — signs out every other browser by bumping tokenVersion.
export async function changePassword(req, res) {
  const user = await User.findById(req.user._id).select('+passwordHash')
  if (!(await user.checkPassword(req.body.currentPassword))) {
    throw ApiError.badRequest('Current password is incorrect.', { currentPassword: 'Current password is incorrect.' })
  }
  await user.setPassword(req.body.newPassword)
  user.tokenVersion += 1
  await user.save()
  const expiresAt = issueSession(res, user, false)
  res.json({ ok: true, expiresAt })
}
