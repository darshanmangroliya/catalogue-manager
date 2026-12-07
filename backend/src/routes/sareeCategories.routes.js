import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as categories from '../controllers/sareeCategories.controller.js'
import { createSareeCategorySchema, updateSareeCategorySchema } from '../validators/sareeCategory.schemas.js'

const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Category not found.'))
  next()
})

router.get('/', categories.list)
router.post('/', validate({ body: createSareeCategorySchema }), categories.create)
router.get('/:id', categories.getOne)
router.patch('/:id', validate({ body: updateSareeCategorySchema }), categories.update)
router.delete('/:id', categories.remove)

export default router
