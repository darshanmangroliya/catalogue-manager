import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as ai from './controller.js'
import { analyseSchema, generateSchema, saveSchema } from './schemas.js'

const router = Router()
router.use(requireAuth)
router.param('id', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('AI listing not found.'))))
router.get('/status', ai.status)
router.get('/', ai.list)
router.post('/analyse', validate({ body: analyseSchema }), ai.analyse)
router.get('/:id', ai.getOne)
router.post('/:id/generate', validate({ body: generateSchema }), ai.generate)
router.put('/:id', validate({ body: saveSchema }), ai.save)
router.delete('/:id', ai.remove)

export default router
