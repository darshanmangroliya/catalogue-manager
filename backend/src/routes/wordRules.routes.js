import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import { uploadWordList } from '../middleware/upload.js'
import ApiError from '../utils/ApiError.js'
import * as wordRules from '../controllers/wordRules.controller.js'
import { wordRuleActiveSchema, wordRuleSchema } from '../validators/wordRule.schemas.js'

const router = Router()
router.use(requireAuth)
router.param('id', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('This word is no longer in the list.'))))
router.get('/', wordRules.list)
router.post('/', validate({ body: wordRuleSchema }), wordRules.create)
router.get('/export', wordRules.exportFile)
router.post('/import', uploadWordList, wordRules.importFile)
router.put('/:id', validate({ body: wordRuleSchema }), wordRules.update)
router.patch('/:id', validate({ body: wordRuleActiveSchema }), wordRules.setActive)
router.delete('/:id', wordRules.remove)

export default router
