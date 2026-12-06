import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import { uploadCsv, uploadImages } from '../middleware/upload.js'
import ApiError from '../utils/ApiError.js'
import * as catalogues from '../controllers/catalogues.controller.js'
import * as images from '../controllers/images.controller.js'
import {
  bulkCatalogueSchema,
  catalogueListQuerySchema,
  createCatalogueSchema,
  imageOrderSchema,
  updateCatalogueSchema,
} from '../validators/catalogue.schemas.js'

const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Catalogue not found.'))
  next()
})
router.param('imageId', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Image not found.'))
  next()
})

router.get('/', validate({ query: catalogueListQuerySchema }), catalogues.list)
router.post('/', validate({ body: createCatalogueSchema }), catalogues.create)
router.post('/bulk', validate({ body: bulkCatalogueSchema }), catalogues.bulk)
router.get('/bulk-create/template', catalogues.bulkTemplate)
router.post('/bulk-create', uploadCsv, catalogues.bulkCreateFromCsv)

router.get('/:id', catalogues.getOne)
router.patch('/:id', validate({ body: updateCatalogueSchema }), catalogues.update)
router.delete('/:id', catalogues.remove)
router.post('/:id/duplicate', catalogues.duplicate)

router.get('/:id/images', images.list)
router.post('/:id/images', uploadImages, images.upload)
router.put('/:id/images/order', validate({ body: imageOrderSchema }), images.reorder)
router.delete('/:id/images/:imageId', images.remove)

export default router
