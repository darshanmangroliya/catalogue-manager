import express, { Router } from 'express'
import mongoose from 'mongoose'
import { paths } from '../config/env.js'
import { requireAuth } from '../middleware/auth.js'
import authRoutes from './auth.routes.js'
import accountRoutes from './accounts.routes.js'
import productRoutes from './products.routes.js'
import catalogueRoutes from './catalogues.routes.js'
import listingRoutes from './listings.routes.js'
import duplicateRoutes from './duplicates.routes.js'
import sareeCategoryRoutes from './sareeCategories.routes.js'
import templateRoutes from './templates.routes.js'
import reportRoutes from './reports.routes.js'
import draftRoutes from './drafts.routes.js'
import flipkartApiRoutes from '../flipkartApi/routes.js'
import qcFixRoutes from './qcFix.routes.js'
import wordRuleRoutes from './wordRules.routes.js'
import aiListingRoutes from '../aiListing/routes.js'
import { builderRouter, settingsRouter } from './catalogueBuilder.routes.js'

const router = Router()

router.get('/health', (_req, res) => {
  const db = ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown'
  res.json({ ok: true, db, time: new Date().toISOString() })
})

router.use('/auth', authRoutes)
router.use('/accounts', accountRoutes)
router.use('/products', productRoutes)
router.use('/catalogues', catalogueRoutes)
router.use('/listings', listingRoutes)
router.use('/duplicates', duplicateRoutes)
router.use('/saree-categories', sareeCategoryRoutes)
router.use('/templates', templateRoutes)
router.use('/reports', reportRoutes)
router.use('/catalogue-builder', builderRouter)
router.use('/catalogue-drafts', draftRoutes)
router.use('/qc-fix', qcFixRoutes)
router.use('/ai-listing', aiListingRoutes)
router.use('/settings', settingsRouter)
router.use('/word-rules', wordRuleRoutes)
router.use('/flipkart-api', flipkartApiRoutes)
// Product images from backend/uploads, for signed-in users only. File names are random and never reused,
// so the browser may cache them for a long time.
router.use('/uploads', requireAuth, express.static(paths.uploads, { index: false, dotfiles: 'deny', maxAge: '30d', immutable: true }))

export default router
