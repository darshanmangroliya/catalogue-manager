import { Router } from 'express'
import mongoose from 'mongoose'
import authRoutes from './auth.routes.js'
import accountRoutes from './accounts.routes.js'

const router = Router()

router.get('/health', (_req, res) => {
  const db = ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown'
  res.json({ ok: true, db, time: new Date().toISOString() })
})

router.use('/auth', authRoutes)
router.use('/accounts', accountRoutes)

export default router
