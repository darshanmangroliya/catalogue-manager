import api from './client.js'

// A fresh key per click. Sending it again (a retry after a timeout, a double click) returns the same run.
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

export const duplicatesApi = {
  // { check: { id, results, skipped, summary }, repeated }
  check: (catalogueIds, accountIds, key = newKey()) =>
    api.post('/duplicates/check', { catalogueIds, accountIds }, { headers: { 'Idempotency-Key': key }, timeout: 60000 }).then((r) => r.data.check),
  getCheck: (id) => api.get(`/duplicates/checks/${id}`).then((r) => r.data.check),
  // decision: 'same' | 'different' → the pair's new result
  decide: (data) => api.post('/duplicates/decisions', data).then((r) => r.data.result),
  undo: (decisionId) => api.delete(`/duplicates/decisions/${decisionId}`).then((r) => r.data.result),
  newKey,
}
