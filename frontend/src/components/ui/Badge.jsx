const tones = {
  // catalogue / upload statuses
  Draft: 'bg-slate-100 text-slate-700 ring-slate-200',
  Ready: 'bg-sky-50 text-sky-700 ring-sky-200',
  Duplicate: 'bg-amber-50 text-amber-800 ring-amber-200',
  Pending: 'bg-yellow-50 text-yellow-800 ring-yellow-200',
  Processing: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  Uploaded: 'bg-green-50 text-green-700 ring-green-200',
  Failed: 'bg-red-50 text-red-700 ring-red-200',
  Rejected: 'bg-rose-50 text-rose-700 ring-rose-200',
  // upload history (files made on New Catalogue)
  'Not uploaded': 'bg-slate-100 text-slate-700 ring-slate-200',
  'Waiting for QC': 'bg-yellow-50 text-yellow-800 ring-yellow-200',
  'Needs fixing': 'bg-rose-50 text-rose-700 ring-rose-200',
  'Partly live': 'bg-sky-50 text-sky-700 ring-sky-200',
  Live: 'bg-green-50 text-green-700 ring-green-200',
  // duplicate check
  'Already Exists': 'bg-red-50 text-red-700 ring-red-200',
  'New Catalogue': 'bg-green-50 text-green-700 ring-green-200',
  'Possible Duplicate': 'bg-amber-50 text-amber-800 ring-amber-200',
  Block: 'bg-red-600 text-white ring-red-600',
  Allow: 'bg-green-600 text-white ring-green-600',
  Review: 'bg-amber-500 text-white ring-amber-500',
  // Meesho's own listing statuses (Existing Listings)
  Active: 'bg-green-50 text-green-700 ring-green-200',
  Inactive: 'bg-slate-100 text-slate-600 ring-slate-200',
  'In stock': 'bg-green-50 text-green-700 ring-green-200',
  'Low stock': 'bg-amber-50 text-amber-800 ring-amber-200',
  'Out of stock': 'bg-amber-50 text-amber-800 ring-amber-200',
  'Activation pending': 'bg-yellow-50 text-yellow-800 ring-yellow-200',
  Paused: 'bg-slate-100 text-slate-700 ring-slate-200',
  Blocked: 'bg-red-50 text-red-700 ring-red-200',
  // blocked words
  'severity-critical': 'bg-red-50 text-red-700 ring-red-200',
  'severity-high': 'bg-amber-50 text-amber-800 ring-amber-200',
  'severity-medium': 'bg-yellow-50 text-yellow-800 ring-yellow-200',
  'severity-low': 'bg-slate-100 text-slate-700 ring-slate-200',
  // accounts and the Flipkart API pages
  active: 'bg-green-50 text-green-700 ring-green-200',
  inactive: 'bg-slate-100 text-slate-600 ring-slate-200',
  archived: 'bg-amber-50 text-amber-800 ring-amber-200',
  connected: 'bg-green-50 text-green-700 ring-green-200',
  error: 'bg-red-50 text-red-700 ring-red-200',
  not_connected: 'bg-slate-100 text-slate-600 ring-slate-200',
}

const labels = { active: 'Active', inactive: 'Inactive', archived: 'Archived', connected: 'Connected', error: 'Needs attention', not_connected: 'Not connected' }

export default function Badge({ status, children, className = '' }) {
  const tone = tones[status] || 'bg-slate-100 text-slate-700 ring-slate-200'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${tone} ${className}`}
    >
      {children || labels[status] || status}
    </span>
  )
}

export const ALL_STATUSES = ['Draft', 'Ready', 'Duplicate', 'Pending', 'Processing', 'Uploaded', 'Failed', 'Rejected']
