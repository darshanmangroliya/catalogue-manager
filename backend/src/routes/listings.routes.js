import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import { uploadListingsCsv } from '../middleware/upload.js'
import ApiError from '../utils/ApiError.js'
import * as listings from '../controllers/listings.controller.js'
import { createListingSchema, linkSchema, listingListQuerySchema, updateListingSchema } from '../validators/duplicate.schemas.js'

const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Listing not found.'))
  next()
})

router.get('/', validate({ query: listingListQuerySchema }), listings.list)
router.post('/', validate({ body: createListingSchema }), listings.create)
router.get('/summary', listings.summary)
router.get('/import/template', listings.template)
router.post('/import', uploadListingsCsv, listings.importCsv)
router.patch('/:id', validate({ body: updateListingSchema }), listings.update)
router.delete('/:id', listings.remove)
router.post('/:id/link', validate({ body: linkSchema }), listings.link)
router.post('/:id/unlink', listings.unlink)

export default router
