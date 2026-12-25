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
router.post('/analyse', validate({ body: analyseSchema }), ai.analyse)
router.post('/analyse/prompt', validate({ body: analyseSchema }), ai.analysePrompt)
router.get('/:id', ai.getOne)
router.post('/:id/generate', validate({ body: generateSchema }), ai.generate)
router.post('/:id/generate/prompt', validate({ body: generateSchema }), ai.generatePrompt)
router.put('/:id', validate({ body: saveSchema }), ai.save)

export default router
