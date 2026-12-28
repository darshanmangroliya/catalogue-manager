import api from './client.js'

export const listingsApi = {
  // { listings, total, page, limit }
  // [{ accountId, status, count }]
  summary: () => api.get('/listings/summary').then((r) => r.data.summary),
  list: (params) => api.get('/listings', { params }).then((r) => r.data),
  create: (data) => api.post('/listings', data).then((r) => r.data.listing),
  update: (id, data) => api.patch(`/listings/${id}`, data).then((r) => r.data.listing),
  remove: (id) => api.delete(`/listings/${id}`).then((r) => r.data),
  link: (id, catalogueId) => api.post(`/listings/${id}/link`, { catalogueId }).then((r) => r.data.listing),
  unlink: (id) => api.post(`/listings/${id}/unlink`).then((r) => r.data.listing),
  // An account's existing listings: CSV, or Excel for Meesho. dryRun = preview only.
  importCsv: (accountId, file, dryRun) => {
    const form = new FormData()
    form.append('accountId', accountId)
    form.append('file', file)
    return api
      .post('/listings/import', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000, params: { dryRun: dryRun ? 'true' : undefined } })
      .then((r) => r.data)
  },
  templateUrl: '/api/listings/import/template',
}
