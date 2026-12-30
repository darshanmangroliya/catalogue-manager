import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import { uploadImages, uploadResultFile } from '../middleware/upload.js'
import ApiError from '../utils/ApiError.js'
import * as builder from '../controllers/catalogueBuilder.controller.js'
import * as photoHosting from '../controllers/photoHosting.controller.js'
import * as flipkartFees from '../controllers/flipkartFees.controller.js'
import * as meeshoWords from '../controllers/meeshoWords.controller.js'
import * as bestSellerTitles from '../controllers/bestSellerTitles.controller.js'
import { builderSchema, builderAllSchema, builderMultiSchema, cloudinarySchema, flipkartFeesSchema, meeshoWordsSchema, bestSellerTitlesSchema, fixRowSchema, skuCheckSchema } from '../validators/builder.schemas.js'

export const builderRouter = Router()
builderRouter.use(requireAuth)
builderRouter.param('id', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('Catalogue not found.'))))
builderRouter.post('/check', validate({ body: builderSchema }), builder.check)
builderRouter.post('/generate', validate({ body: builderSchema }), builder.generate)
builderRouter.post('/sku-check', validate({ body: skuCheckSchema }), builder.skuCheck)
builderRouter.post('/images', uploadImages, builder.uploadImages)
builderRouter.post('/check-all', validate({ body: builderAllSchema }), builder.checkAll)
builderRouter.post('/generate-all', validate({ body: builderAllSchema }), builder.generateAll)
builderRouter.post('/check-words', validate({ body: builderMultiSchema }), builder.checkWords)
builderRouter.post('/check-multi', validate({ body: builderMultiSchema }), builder.checkMulti)
builderRouter.post('/generate-multi', validate({ body: builderMultiSchema }), builder.generateMulti)
builderRouter.get('/batches', builder.listBatches)
builderRouter.get('/batches/zip', builder.downloadZip)
builderRouter.get('/batches/:id/file', builder.downloadBatch)
builderRouter.delete('/batches/:id', builder.removeBatch)
builderRouter.post('/batches/:id/remake', builder.remakeBatch)
builderRouter.post('/batches/:id/live', builder.markLive)
builderRouter.post('/batches/:id/leave-out', builder.leaveOutRows)
builderRouter.post('/batches/:id/release', builder.releaseRow)
builderRouter.post('/batches/:id/uploaded', builder.markUploaded)
builderRouter.post('/batches/:id/not-uploaded', builder.markNotUploaded)
builderRouter.get('/uploads', builder.uploads)
builderRouter.post('/batches/:id/qc-result', uploadResultFile, builder.importQcResult)
builderRouter.patch('/batches/:id/rows', validate({ body: fixRowSchema }), builder.fixRow)
builderRouter.post('/batches/:id/retry', builder.retryRejected)

export const settingsRouter = Router()
settingsRouter.use(requireAuth)
settingsRouter.get('/photo-hosting', photoHosting.get)
settingsRouter.put('/photo-hosting', validate({ body: cloudinarySchema }), photoHosting.save)
settingsRouter.delete('/photo-hosting', photoHosting.remove)
settingsRouter.get('/flipkart-fees', flipkartFees.get)
settingsRouter.put('/flipkart-fees', validate({ body: flipkartFeesSchema }), flipkartFees.save)
settingsRouter.get('/meesho-words', meeshoWords.get)
settingsRouter.put('/meesho-words', validate({ body: meeshoWordsSchema }), meeshoWords.save)
settingsRouter.get('/best-seller-titles', bestSellerTitles.get)
settingsRouter.put('/best-seller-titles', validate({ body: bestSellerTitlesSchema }), bestSellerTitles.save)
