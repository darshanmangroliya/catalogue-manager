import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { uploadResultFile } from '../middleware/upload.js'
import * as qcFix from '../controllers/qcFix.controller.js'

const router = Router()
router.use(requireAuth)
router.post('/analyse', uploadResultFile, qcFix.analyse)
router.post('/fix', uploadResultFile, qcFix.fix)

export default router
