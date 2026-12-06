import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as products from '../controllers/products.controller.js'
import {
  bulkProductSchema,
  createProductSchema,
  productListQuerySchema,
  updateProductSchema,
} from '../validators/catalogue.schemas.js'

const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Product not found.'))
  next()
})

router.get('/', validate({ query: productListQuerySchema }), products.list)
router.post('/', validate({ body: createProductSchema }), products.create)
router.post('/bulk', validate({ body: bulkProductSchema }), products.bulk)
router.get('/:id', products.getOne)
router.patch('/:id', validate({ body: updateProductSchema }), products.update)
router.delete('/:id', products.remove)

export default router
