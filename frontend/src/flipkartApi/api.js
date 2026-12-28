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
}
