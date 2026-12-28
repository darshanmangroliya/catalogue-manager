import api from '../api/client.js'

export const flipkartApi = {
  // { connections, hourlyLimit }
  connections: () => api.get('/flipkart-api/connections').then((r) => r.data),
  // Two calls to Flipkart, up to 15 seconds each.
  test: (accountId) => api.post(`/flipkart-api/connections/${accountId}/test`, undefined, { timeout: 45000 }).then((r) => r.data.connection),
  disconnect: (accountId) => api.post(`/flipkart-api/connections/${accountId}/disconnect`).then((r) => r.data.connection),
  // One page of up to 500 listings: { listings: [{ sku, fsn, listingId }], nextPageId }
  searchListings: (accountId, body) => api.post(`/flipkart-api/accounts/${accountId}/listings/search`, body).then((r) => r.data),
  // Up to 20 SKUs, two calls to Flipkart: [{ sku, title, mrp, sellingPrice, stock, status }]
  listingDetails: (accountId, skus) => api.post(`/flipkart-api/accounts/${accountId}/listings/details`, { skus }, { timeout: 45000 }).then((r) => r.data.details),
  // Read only. `next` is null, or the `next` of the last answer. Up to 5 pages from Flipkart for each kind of order.
  // { orders: [{ id, orderId, orderedAt, sku, quantity, price, status, dispatchBy, cancelledBy, reason }], next, problem }. `problem` says why a page failed; `next` then starts there.
  searchOrders: (accountId, body) => api.post(`/flipkart-api/accounts/${accountId}/orders/search`, body, { timeout: 90000 }).then((r) => r.data),
  // { returns: [{ id, orderId, sku, quantity, source, returnedAt, reason, detail, trackingId, courier, status, shipmentStatus }], skusMissing, next, problem }
  searchReturns: (accountId, body) => api.post(`/flipkart-api/accounts/${accountId}/returns/search`, body, { timeout: 120000 }).then((r) => r.data),
  allowChanges: (accountId, allowed) => api.put(`/flipkart-api/connections/${accountId}/changes`, { allowed }).then((r) => r.data.connection),
  // Changes nothing: { batch, items: [{ sku, problem, now: { mrp, sellingPrice, stock }, changes: [{ field, from, to, warning }] }] }
  reviewChanges: (accountId, items) => api.post(`/flipkart-api/accounts/${accountId}/changes/review`, { items }, { timeout: 45000 }).then((r) => r.data),
  // Changes live listings: [{ sku, kind, mrp, sellingPrice, stock, result, message }]. Up to 10 calls to Flipkart.
  sendChanges: (accountId, body) => api.post(`/flipkart-api/accounts/${accountId}/changes`, body, { timeout: 180000 }).then((r) => r.data.results),
  // Looks at Flipkart again, sends nothing: { result, message }
  checkChange: (id) => api.post(`/flipkart-api/changes/${id}/check`, undefined, { timeout: 45000 }).then((r) => r.data),
  // { changes, total }
  changes: (page, limit) => api.get('/flipkart-api/changes', { params: { page, limit } }).then((r) => r.data),
}
