import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { uploadReport } from '../middleware/upload.js'
import * as reports from '../controllers/reports.controller.js'

// Seller-panel reports read for analysis in the browser (Meesho returns and orders). Nothing is stored.
const router = Router()
router.use(requireAuth)
router.post('/table', uploadReport, reports.table)

export default router
