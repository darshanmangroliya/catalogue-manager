import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as drafts from '../controllers/drafts.controller.js'
import { draftSchema } from '../validators/draft.schemas.js'

// New Catalogue drafts ("Save as draft" on the wizard).
const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('Draft not found.'))))

router.get('/', drafts.list)
router.post('/', validate({ body: draftSchema }), drafts.create)
router.get('/:id', drafts.getOne)
router.put('/:id', validate({ body: draftSchema }), drafts.update)
router.delete('/:id', drafts.remove)

export default router
