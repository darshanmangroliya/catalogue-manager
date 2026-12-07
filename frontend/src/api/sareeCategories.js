import api from './client.js'

export const sareeCategoriesApi = {
  list: () => api.get('/saree-categories').then((r) => r.data.categories),
  get: (id) => api.get(`/saree-categories/${id}`).then((r) => r.data.category),
  create: (data) => api.post('/saree-categories', data).then((r) => r.data.category),
  update: (id, data) => api.patch(`/saree-categories/${id}`, data).then((r) => r.data.category),
  remove: (id) => api.delete(`/saree-categories/${id}`).then((r) => r.data),
}
