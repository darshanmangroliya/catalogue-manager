import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as duplicates from '../controllers/duplicates.controller.js'
import { checkSchema } from '../validators/duplicate.schemas.js'

const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Not found.'))
  next()
})

router.post('/check', validate({ body: checkSchema }), duplicates.check)
router.get('/checks/:id', duplicates.getCheck)

export default router
