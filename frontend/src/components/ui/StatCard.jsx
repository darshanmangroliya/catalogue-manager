const toneMap = {
  indigo: 'text-indigo-600',
  plum: 'text-slate-700',
  sky: 'text-sky-600',
  violet: 'text-violet-600',
  green: 'text-green-600',
  red: 'text-red-600',
  yellow: 'text-amber-600',
  amber: 'text-amber-600',
}

export default function StatCard({ icon: Icon, label, value, hint, tone = 'indigo', onClick }) {
  return (
    <button onClick={onClick} className="card flex cursor-pointer items-start justify-between gap-3 p-5 text-left transition-colors hover:bg-slate-50">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-600">{label}</p>
        <p className="mt-2 text-3xl leading-9 font-semibold tracking-[-0.01em] text-slate-900 tabular-nums">{value}</p>
        <p className="mt-1 min-h-5 text-sm text-slate-500">{hint}</p>
      </div>
      <div className={`rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs ${toneMap[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
    </button>
  )
}
