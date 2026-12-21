import api from './client.js'

// New Catalogue drafts ("Save as draft" on the wizard), kept in the database so they open on any computer.
export const draftsApi = {
  list: () => api.get('/catalogue-drafts').then((r) => r.data.drafts),
  get: (id) => api.get(`/catalogue-drafts/${id}`).then((r) => r.data.draft),
  create: (data) => api.post('/catalogue-drafts', data).then((r) => r.data.draft),
  update: (id, data) => api.put(`/catalogue-drafts/${id}`, data).then((r) => r.data.draft),
  remove: (id) => api.delete(`/catalogue-drafts/${id}`).then((r) => r.data),
}
