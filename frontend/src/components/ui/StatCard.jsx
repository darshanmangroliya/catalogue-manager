import { Link } from 'react-router-dom'

/**
 * One number in a row of numbers. Put several inside <StatRow>, so they share one surface instead of a box each.
 *   to: opens the page behind the number. tone: only for a number that needs a look ('red' or 'amber').
 */
export default function StatCard({ label, value, hint, tone, to }) {
  const color = { red: 'text-red-700', amber: 'text-amber-800' }[tone] || 'text-slate-900'
  const body = (
    <>
      <span className="block text-sm font-medium text-slate-600">{label}</span>
      <span className={`mt-1 block text-2xl leading-8 font-semibold ${color}`}>{value}</span>
      {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
    </>
  )
  const cls = 'block bg-white px-4 py-3.5'
  return to ? <Link to={to} className={`${cls} transition-colors hover:bg-slate-50`}>{body}</Link> : <div className={cls}>{body}</div>
}

export function StatRow({ children, className = '' }) {
  return <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 ${className}`}>{children}</div>
}
