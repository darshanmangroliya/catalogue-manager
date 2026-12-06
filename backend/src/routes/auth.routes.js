import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import * as auth from '../controllers/auth.controller.js'
import { setupSchema, loginSchema, updateProfileSchema, changePasswordSchema } from '../validators/auth.schemas.js'

const router = Router()

// Slows down password guessing: 10 attempts per 15 minutes per IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req, res) =>
    res.status(429).json({ error: { message: 'Too many sign-in attempts. Wait 15 minutes and try again.' } }),
})

router.get('/status', auth.status)
router.post('/setup', loginLimiter, validate({ body: setupSchema }), auth.setup)
router.post('/login', loginLimiter, validate({ body: loginSchema }), auth.login)
router.post('/logout', auth.logout)
router.get('/me', requireAuth, auth.me)
router.patch('/me', requireAuth, validate({ body: updateProfileSchema }), auth.updateProfile)
router.post('/change-password', requireAuth, loginLimiter, validate({ body: changePasswordSchema }), auth.changePassword)

export default router
