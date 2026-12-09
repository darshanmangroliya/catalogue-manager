import api from './client.js'

// Sarees saved with the old single-saree form (removed). They are still read for
// Bulk Upload, the Dashboard count, linking listings and the duplicate check.
export const cataloguesApi = {
  // { catalogues, total, page, limit, counts }
  list: (params) => api.get('/catalogues', { params }).then((r) => r.data),
  get: (id) => api.get(`/catalogues/${id}`).then((r) => r.data.catalogue),
}
