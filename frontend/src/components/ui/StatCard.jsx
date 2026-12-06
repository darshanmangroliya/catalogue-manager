const toneMap = {
  indigo: 'bg-indigo-50 text-indigo-600',
  sky: 'bg-sky-50 text-sky-600',
  violet: 'bg-violet-50 text-violet-600',
  green: 'bg-green-50 text-green-600',
  red: 'bg-red-50 text-red-600',
  yellow: 'bg-yellow-50 text-yellow-700',
  amber: 'bg-amber-50 text-amber-700',
}

export default function StatCard({ icon: Icon, label, value, hint, tone = 'indigo', onClick }) {
  return (
    <button
      onClick={onClick}
      className="card flex items-center gap-4 p-4 text-left transition hover:border-indigo-200 hover:shadow-md"
    >
      <div className={`rounded-xl p-3 ${toneMap[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
        <p className="text-2xl font-semibold text-slate-900 tabular-nums">{value}</p>
        {hint && <p className="truncate text-xs text-slate-400">{hint}</p>}
      </div>
    </button>
  )
}
