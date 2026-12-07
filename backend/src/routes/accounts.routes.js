import { Router } from 'express'
import mongoose from 'mongoose'
import validate from '../middleware/validate.js'
import { requireAuth } from '../middleware/auth.js'
import ApiError from '../utils/ApiError.js'
import * as accounts from '../controllers/accounts.controller.js'
import {
  createAccountSchema,
  updateAccountSchema,
  statusSchema,
  credentialsSchema,
  listQuerySchema,
} from '../validators/account.schemas.js'

const router = Router()
router.use(requireAuth)

router.param('id', (_req, _res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return next(ApiError.notFound('Seller account not found.'))
  next()
})

router.get('/', validate({ query: listQuerySchema }), accounts.list)
router.post('/', validate({ body: createAccountSchema }), accounts.create)
router.get('/:id', accounts.getOne)
router.patch('/:id', validate({ body: updateAccountSchema }), accounts.update)
router.get('/:id/usage', accounts.usage)
router.delete('/:id', accounts.remove)
router.patch('/:id/status', validate({ body: statusSchema }), accounts.setStatus)
router.put('/:id/credentials', validate({ body: credentialsSchema }), accounts.saveCredentials)
router.delete('/:id/credentials', accounts.removeCredentials)
router.post('/:id/check-connection', accounts.checkConnection)

export default router
