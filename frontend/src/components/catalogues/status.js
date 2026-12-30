import { AlertTriangle, CheckCircle2, CircleCheckBig, Clock, FileSpreadsheet } from 'lucide-react'

// Where a made file is. The hint says what the status means, `todo` what the seller does about it (Dashboard).
export const STATUSES = [
  { status: 'Not uploaded', icon: FileSpreadsheet, hint: 'Made, not on the panel yet' },
  { status: 'Waiting for QC', icon: Clock, hint: 'Uploaded, QC not done' },
  { status: 'Needs fixing', icon: AlertTriangle, hint: 'QC refused some sarees' },
  { status: 'Partly live', icon: CircleCheckBig, hint: 'Some sarees passed QC' },
  { status: 'Live', icon: CheckCircle2, hint: 'Every saree is live' },
]

export const EVENT_LABELS = {
  made: 'File made',
  downloaded: 'Downloaded',
  uploaded: 'Marked uploaded',
  'not-uploaded': 'Marked not uploaded',
  remade: 'Remade',
  live: 'Live sarees updated',
  'left-out': 'Left out of the catalogue',
  released: 'Saree released',
  'qc-result': 'QC result read',
  fixed: 'Saree fixed',
  retried: 'Retry',
}

export const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

export const isRefused = (r) => r.rejected !== null && r.rejected !== undefined && !r.live

// What can be done with a file now, worked out once for the table, the phone cards and the details panel.
export function stateOf(b) {
  const total = b.rows.length
  const live = b.rows.filter((r) => r.live).length
  const refused = b.rows.filter(isRefused).length
  const uploaded = Boolean(b.uploadedAt)
  const open = live < total
  return {
    total, live, refused, uploaded, open,
    next: refused ? 'retry' : !open ? null : uploaded ? 'qc' : 'upload',
    canUndo: uploaded && !live && !refused,
  }
}

export const sarees = (n) => `${n} saree${n === 1 ? '' : 's'}`
