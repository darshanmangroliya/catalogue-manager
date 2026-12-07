import api from './client.js'

export const accountsApi = {
  list: (params) => api.get('/accounts', { params }).then((r) => r.data.accounts),
  get: (id) => api.get(`/accounts/${id}`).then((r) => r.data.account),
  create: (data) => api.post('/accounts', data).then((r) => r.data.account),
  update: (id, data) => api.patch(`/accounts/${id}`, data).then((r) => r.data.account),
  setStatus: (id, status) => api.patch(`/accounts/${id}/status`, { status }).then((r) => r.data.account),
  saveCredentials: (id, data) => api.put(`/accounts/${id}/credentials`, data).then((r) => r.data.account),
  removeCredentials: (id) => api.delete(`/accounts/${id}/credentials`).then((r) => r.data.account),
  usage: (id) => api.get(`/accounts/${id}/usage`).then((r) => r.data.usage),
  remove: (id, removeListings) => api.delete(`/accounts/${id}`, { params: removeListings ? { removeListings: 'true' } : {} }).then((r) => r.data),
  checkConnection: (id) => api.post(`/accounts/${id}/check-connection`).then((r) => r.data),
}
