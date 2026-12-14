const toneMap = {
  indigo: 'bg-indigo-50 text-indigo-600',
  plum: 'bg-slate-100 text-slate-700',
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
      className="card flex items-center gap-4 p-4 text-left transition-colors hover:border-slate-400"
    >
      <div className={`rounded-md p-2.5 ${toneMap[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[13px] text-slate-500">{label}</p>
        <p className="font-bold tracking-tight text-[1.75rem] leading-tight text-slate-900 tabular-nums">{value}</p>
        {hint && <p className="truncate text-xs text-slate-400">{hint}</p>}
      </div>
    </button>
  )
}
