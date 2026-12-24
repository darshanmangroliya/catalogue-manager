import { Router } from 'express'
import mongoose from 'mongoose'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as flipkartApi from './controller.js'

// The Flipkart API module (/api/flipkart-api). Separate from the Excel workflow, which never uses it.
// Keys are saved and removed with the existing /api/accounts/:id/credentials.
const router = Router()
router.use(requireAuth)

router.param('accountId', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('Seller account not found.'))))

router.get('/connections', flipkartApi.listConnections)
router.post('/connections/:accountId/test', flipkartApi.test)
router.post('/connections/:accountId/disconnect', flipkartApi.disconnect)

export default router
