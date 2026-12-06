import api from './client.js'

// File uploads: let the browser set the multipart boundary, and allow more time for big photos.
const multipart = { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }

export const cataloguesApi = {
  // { catalogues, total, page, limit, counts }
  list: (params) => api.get('/catalogues', { params }).then((r) => r.data),
  get: (id) => api.get(`/catalogues/${id}`).then((r) => r.data.catalogue),
  create: (data) => api.post('/catalogues', data).then((r) => r.data.catalogue),
  // { catalogue, note? }
  update: (id, data) => api.patch(`/catalogues/${id}`, data).then((r) => r.data),
  remove: (id) => api.delete(`/catalogues/${id}`).then((r) => r.data),
  duplicate: (id) => api.post(`/catalogues/${id}/duplicate`).then((r) => r.data.catalogue),
  // action: 'delete' | 'mark-ready' | 'mark-draft' | 'duplicate' → { done, failed, results }
  bulk: (action, ids) => api.post('/catalogues/bulk', { action, ids }).then((r) => r.data),

  // Images. Upload returns { images, added, errors } — even when some files were refused (HTTP 400).
  uploadImages: (id, files) => {
    const form = new FormData()
    files.forEach((f) => form.append('images', f))
    return api
      .post(`/catalogues/${id}/images`, form, multipart)
      .then((r) => r.data)
      .catch((err) => {
        if (err.response?.data?.images) return err.response.data
        throw err
      })
  },
  reorderImages: (id, imageIds) => api.put(`/catalogues/${id}/images/order`, { imageIds }).then((r) => r.data),
  deleteImage: (id, imageId) => api.delete(`/catalogues/${id}/images/${imageId}`).then((r) => r.data),

  // Bulk create from CSV. dryRun = only check the rows.
  bulkCreate: (file, dryRun) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/catalogues/bulk-create', form, { ...multipart, params: { dryRun: dryRun ? 'true' : undefined } }).then((r) => r.data)
  },
  templateUrl: '/api/catalogues/bulk-create/template',
}
