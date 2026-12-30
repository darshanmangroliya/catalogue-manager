import api from './client.js'

export const templatesApi = {
  list: () => api.get('/templates').then((r) => r.data.templates),
  upload: (file, marketplace) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post(`/templates${marketplace ? `?marketplace=${marketplace}` : ''}`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }).then((r) => r.data)
  },
  update: (id, data) => api.patch(`/templates/${id}`, data).then((r) => r.data.template),
  remove: (id) => api.delete(`/templates/${id}`).then((r) => r.data),
  fileUrl: (id) => `/api/templates/${id}/file`,
  saveAccountValues: (id, accountId, values) => api.put(`/templates/${id}/accounts/${accountId}`, { values }).then((r) => r.data.account),
  accountFiles: (id) => api.get(`/templates/${id}/account-files`).then((r) => r.data.files),
  uploadAccountFile: (id, accountId, file) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.put(`/templates/${id}/accounts/${accountId}/file`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }).then((r) => r.data)
  },
  removeAccountFile: (id, accountId) => api.delete(`/templates/${id}/accounts/${accountId}/file`).then((r) => r.data),
  saveCategoryValues: (id, categoryId, values) => api.put(`/templates/${id}/categories/${categoryId}`, { values }).then((r) => r.data.category),
}

export const builderApi = {
  check: (data) => api.post('/catalogue-builder/check', data).then((r) => r.data),
  checkAll: (data) => api.post('/catalogue-builder/check-all', data).then((r) => r.data),
  // The blocked words of every file these sarees would make: [{ marketplace, critical, warnings, issues }].
  checkWords: (data) => api.post('/catalogue-builder/check-words', data, { timeout: 60000 }).then((r) => r.data.wordReports),
  generateAll: (data) => api.post('/catalogue-builder/generate-all', data, { timeout: 180000 }).then((r) => r.data.batches),
  generateMulti: (data) => api.post('/catalogue-builder/generate-multi', data, { timeout: 300000 }).then((r) => r.data.batches),
  // The SKUs that already exist in any account: [{ sku, accounts, confirm, message }].
  skuCheck: (skus, accountIds) => api.post('/catalogue-builder/sku-check', { skus, accountIds }).then((r) => r.data.taken),
  zipUrl: (ids) => `/api/catalogue-builder/batches/zip?ids=${ids.join(',')}`,
  generate: (data) => api.post('/catalogue-builder/generate', data, { timeout: 120000 }).then((r) => r.data.batch),
  uploadImages: (files) => {
    const fd = new FormData()
    for (const f of files) fd.append('images', f)
    return api.post('/catalogue-builder/images', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180000 }).then((r) => r.data.images)
  },
  batches: () => api.get('/catalogue-builder/batches').then((r) => r.data.batches),
  remakeBatch: (id, body = {}) => api.post(`/catalogue-builder/batches/${id}/remake`, body, { timeout: 120000 }).then((r) => r.data.batch),
  leaveOut: (id, skus) => api.post(`/catalogue-builder/batches/${id}/leave-out`, { skus }).then((r) => r.data.batch),
  // One saree that failed or QC refused, taken out of its catalogue on its own (its SKU is freed on the account).
  release: (id, sku) => api.post(`/catalogue-builder/batches/${id}/release`, { sku }).then((r) => r.data.batch),
  markLive: (id, skus) => api.post(`/catalogue-builder/batches/${id}/live`, { skus }).then((r) => r.data.batch),
  removeBatch: (id) => api.delete(`/catalogue-builder/batches/${id}`).then((r) => r.data),
  batchFileUrl: (id) => `/api/catalogue-builder/batches/${id}/file`,
  // Upload History (Phase 5): you upload each file on the seller panel, then record it here.
  uploads: (params = {}) => api.get('/catalogue-builder/uploads', { params }).then((r) => r.data),
  markUploaded: (id, requestId) => api.post(`/catalogue-builder/batches/${id}/uploaded`, { requestId }).then((r) => r.data.batch),
  markNotUploaded: (id) => api.post(`/catalogue-builder/batches/${id}/not-uploaded`).then((r) => r.data.batch),
  // The QC result file from the seller panel: dryRun shows what it found, without it the result is saved.
  qcResult: (id, file, dryRun) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post(`/catalogue-builder/batches/${id}/qc-result${dryRun ? '?dryRun=true' : ''}`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }).then((r) => r.data)
  },
  fixRow: (id, row) => api.patch(`/catalogue-builder/batches/${id}/rows`, row).then((r) => r.data.batch),
  retry: (id, body = {}) => api.post(`/catalogue-builder/batches/${id}/retry`, body, { timeout: 120000 }).then((r) => r.data),
}

export const photoHostingApi = {
  get: () => api.get('/settings/photo-hosting').then((r) => r.data.photoHosting),
  save: (data) => api.put('/settings/photo-hosting', data, { timeout: 30000 }).then((r) => r.data.photoHosting),
  remove: () => api.delete('/settings/photo-hosting').then((r) => r.data.photoHosting),
}

// Flipkart rate card for the bank settlement estimate on New Catalogue (null until saved).
export const flipkartFeesApi = {
  get: () => api.get('/settings/flipkart-fees').then((r) => r.data.fees),
  save: (fees) => api.put('/settings/flipkart-fees', fees).then((r) => r.data.fees),
}

// Words Meesho's QC refuses in names and descriptions, each with what the Meesho file gets instead.
export const meeshoWordsApi = {
  get: () => api.get('/settings/meesho-words').then((r) => r.data.words),
  save: (words) => api.put('/settings/meesho-words', { words }).then((r) => r.data.words),
  // Adds to the list as it is now, so words added on another computer stay.
  add: async (words) => {
    const now = await meeshoWordsApi.get()
    return meeshoWordsApi.save([...now.filter((w) => !words.some((x) => x.word.toLowerCase() === w.word.toLowerCase())), ...words])
  },
}

// Titles of listings that sell well, for "Best seller style" on New Catalogue.
export const bestSellerTitlesApi = {
  get: () => api.get('/settings/best-seller-titles').then((r) => r.data.titles),
  save: (titles) => api.put('/settings/best-seller-titles', { titles }).then((r) => r.data.titles),
}
