import { Router } from 'express'
import mongoose from 'mongoose'
import { requireAuth } from '../middleware/auth.js'
import validate from '../middleware/validate.js'
import ApiError from '../utils/ApiError.js'
import * as flipkartApi from './controller.js'
import { allowChangesSchema, listChangesSchema, listingDetailsSchema, reviewChangesSchema, searchListingsSchema, searchOrdersSchema, searchReturnsSchema, sendChangesSchema } from './validators.js'

// The Flipkart API module (/api/flipkart-api). Separate from the Excel workflow, which never uses it.
// Keys are saved and removed with the existing /api/accounts/:id/credentials.
const router = Router()
router.use(requireAuth)

router.param('accountId', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('Seller account not found.'))))

router.param('changeId', (_req, _res, next, id) => (mongoose.isValidObjectId(id) ? next() : next(ApiError.notFound('This change is no longer in the history.'))))

router.get('/connections', flipkartApi.listConnections)
router.post('/connections/:accountId/test', flipkartApi.test)
router.post('/connections/:accountId/disconnect', flipkartApi.disconnect)
router.put('/connections/:accountId/changes', validate({ body: allowChangesSchema }), flipkartApi.allowChanges)
// Both only read. They are POST because Flipkart's page IDs and SKUs don't fit well in an address.
router.post('/accounts/:accountId/listings/search', validate({ body: searchListingsSchema }), flipkartApi.searchListings)
router.post('/accounts/:accountId/listings/details', validate({ body: listingDetailsSchema }), flipkartApi.listingDetails)
router.post('/accounts/:accountId/orders/search', validate({ body: searchOrdersSchema }), flipkartApi.searchOrders)
router.post('/accounts/:accountId/returns/search', validate({ body: searchReturnsSchema }), flipkartApi.searchReturns)
// A review only reads. Sending changes live listings, so it needs changes to be allowed for the account.
router.post('/accounts/:accountId/changes/review', validate({ body: reviewChangesSchema }), flipkartApi.reviewChanges)
router.post('/accounts/:accountId/changes', validate({ body: sendChangesSchema }), flipkartApi.sendChanges)
router.get('/changes', validate({ query: listChangesSchema }), flipkartApi.listChanges)
router.post('/changes/:changeId/check', flipkartApi.checkChange) // only reads

export default router
