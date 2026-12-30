import api from './client.js'

// Blocked words (Settings → Listing words): what each marketplace may refuse, and what to write instead.
export const wordRulesApi = {
  list: (params = {}) => api.get('/word-rules', { params }).then((r) => r.data.rules),
  create: (rule) => api.post('/word-rules', rule).then((r) => r.data.rule),
  update: (id, rule) => api.put(`/word-rules/${id}`, rule).then((r) => r.data.rule),
  setActive: (id, isActive) => api.patch(`/word-rules/${id}`, { isActive }).then((r) => r.data.rule),
  remove: (id) => api.delete(`/word-rules/${id}`).then((r) => r.data),
  exportUrl: (format, params = {}) => `/api/word-rules/export?${new URLSearchParams({ format, ...params })}`,
  importFile: (file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post('/word-rules/import', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 }).then((r) => r.data)
  },
}
