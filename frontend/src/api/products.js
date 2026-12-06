import api from './client.js'

export const productsApi = {
  // { products, total, page, limit, fabrics }
  list: (params) => api.get('/products', { params }).then((r) => r.data),
  get: (id) => api.get(`/products/${id}`).then((r) => r.data.product),
  create: (data) => api.post('/products', data).then((r) => r.data.product),
  update: (id, data) => api.patch(`/products/${id}`, data).then((r) => r.data.product),
  remove: (id) => api.delete(`/products/${id}`).then((r) => r.data),
  // { done, failed, results: [{ id, ok, message }] }
  bulk: (action, ids) => api.post('/products/bulk', { action, ids }).then((r) => r.data),
}
