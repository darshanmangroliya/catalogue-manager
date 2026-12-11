import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import { uploadTemplate } from '../middleware/upload.js'
import ApiError from '../utils/ApiError.js'
import * as templates from '../controllers/templates.controller.js'
import { updateTemplateSchema, valuesSchema } from '../validators/builder.schemas.js'

const router = Router()
router.use(requireAuth)
for (const p of ['id', 'accountId', 'categoryId']) {
  router.param(p, (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('Not found.'))))
}

router.get('/', templates.list)
router.post('/', uploadTemplate, templates.upload)
router.get('/:id', templates.getOne)
router.patch('/:id', validate({ body: updateTemplateSchema }), templates.update)
router.delete('/:id', templates.remove)
router.get('/:id/file', templates.downloadOriginal)
router.put('/:id/accounts/:accountId', validate({ body: valuesSchema }), templates.saveAccountValues)
router.get('/:id/account-files', templates.listAccountFiles)
router.put('/:id/accounts/:accountId/file', uploadTemplate, templates.uploadAccountFile)
router.delete('/:id/accounts/:accountId/file', templates.removeAccountFile)
router.put('/:id/categories/:categoryId', validate({ body: valuesSchema }), templates.saveCategoryValues)

export default router
