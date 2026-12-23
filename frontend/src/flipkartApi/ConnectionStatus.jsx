const STATUS = {
  connected: { label: 'Connected', cls: 'bg-green-50 text-green-700 ring-green-200' },
  error: { label: 'Needs attention', cls: 'bg-red-50 text-red-700 ring-red-200' },
  not_connected: { label: 'Not connected', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
}

export default function ConnectionStatus({ status }) {
  const s = STATUS[status] || STATUS.not_connected
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${s.cls}`}>{s.label}</span>
}
