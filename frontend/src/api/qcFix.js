import api from './client.js'

// Failed QC: the result file goes up with each call and is not kept on the server.
const send = (path, file, fields) => {
  const fd = new FormData()
  fd.append('file', file)
  for (const [k, v] of Object.entries(fields)) if (v) fd.append(k, v)
  return api.post(`/qc-fix/${path}`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180000 }).then((r) => r.data)
}

export const qcFixApi = {
  // Why each saree was refused and what can be done. Changes nothing.
  analyse: (file, accountId) => send('analyse', file, { accountId }),
  // sarees: [{ row, values: { header: value }, confirmed }] to send again → the corrected file.
  // full: with the other sarees of the file, unchanged.
  fix: (file, accountId, sarees, full = false) => send('fix', file, { accountId, plan: JSON.stringify({ sarees, full }) }),
}
