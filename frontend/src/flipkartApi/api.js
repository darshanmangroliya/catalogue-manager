import api from '../api/client.js'

export const flipkartApi = {
  // { connections, hourlyLimit }
  connections: () => api.get('/flipkart-api/connections').then((r) => r.data),
  // Two calls to Flipkart, up to 15 seconds each.
  test: (accountId) => api.post(`/flipkart-api/connections/${accountId}/test`, undefined, { timeout: 45000 }).then((r) => r.data.connection),
  disconnect: (accountId) => api.post(`/flipkart-api/connections/${accountId}/disconnect`).then((r) => r.data.connection),
}
