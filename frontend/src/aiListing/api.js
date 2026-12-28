import api from '../api/client.js'

// The AI can take a minute or more (a model on your own computer: a few minutes), so these calls wait longer.
const SLOW = { timeout: 300000 }

export const aiListingApi = {
  status: () => api.get('/ai-listing/status').then((r) => r.data.status),
  get: (id) => api.get(`/ai-listing/${id}`).then((r) => r.data.listing),
  analyse: (data) => api.post('/ai-listing/analyse', data, SLOW).then((r) => r.data.listing),
  generate: (id, data) => api.post(`/ai-listing/${id}/generate`, data, SLOW).then((r) => r.data.listing),
  // The same requests as text, to paste into another AI.
  analysePrompt: (data) => api.post('/ai-listing/analyse/prompt', data).then((r) => r.data.prompt),
  generatePrompt: (id, data) => api.post(`/ai-listing/${id}/generate/prompt`, data).then((r) => r.data.prompt),
  save: (id, data) => api.put(`/ai-listing/${id}`, data).then((r) => r.data.listing),
}
