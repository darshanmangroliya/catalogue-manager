import api from './client.js'

export const authApi = {
  status: () => api.get('/auth/status').then((r) => r.data),
  setup: (data) => api.post('/auth/setup', data).then((r) => r.data.user),
  login: (data) => api.post('/auth/login', data).then((r) => r.data.user),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me').then((r) => r.data.user),
  updateProfile: (data) => api.patch('/auth/me', data).then((r) => r.data.user),
  changePassword: (data) => api.post('/auth/change-password', data).then((r) => r.data),
}
