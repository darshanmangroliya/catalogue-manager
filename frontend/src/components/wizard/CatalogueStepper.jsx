import { Check, Lock } from 'lucide-react'

/**
 * The New Catalogue steps across the top. Each step is complete (green tick), current (brand colour), upcoming
 * (grey, open to go to) or locked (an earlier step isn't complete yet; it can't be clicked).
 *   steps: [{ title, short, description }], current: index shown, status: (i) => 'complete' | 'current' | 'upcoming' | 'locked'
 *   onSelect(i): go to a step (only called for a step that isn't locked).
 * On a phone it becomes one line: "Step 2 of 5 · Catalogue type", with a progress bar.
 */
export default function CatalogueStepper({ steps, current, status, onSelect }) {
  const done = steps.filter((_, i) => status(i) === 'complete').length
  const pct = Math.round((done / steps.length) * 100)
  return (
    <nav aria-label="New catalogue steps" className="card mb-6 px-4 py-4 shadow-[0_1px_2px_rgb(38_25_44/0.04)] sm:px-6">
      {/* Phone and small tablet: the current step and the progress. */}
      <div className="md:hidden">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Step {current + 1} of {steps.length}</p>
          <p className="text-xs font-medium text-slate-500">{done} of {steps.length} complete</p>
        </div>
        <p className="mt-0.5 text-base font-bold text-slate-900">{steps[current].title}</p>
        <p className="text-sm text-slate-500">{steps[current].description}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progress">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.max(pct, 4)}%` }} />
        </div>
        <ol className="mt-3 flex gap-1.5">
          {steps.map((s, i) => {
            const st = status(i)
            return (
              <li key={s.title} className="flex-1">
                <button type="button" disabled={st === 'locked' || st === 'current'} onClick={() => onSelect(i)} aria-label={`${s.title}: ${st}`}
                  className={`block h-1.5 w-full rounded-full ${st === 'complete' ? 'bg-emerald-500' : st === 'current' ? 'bg-indigo-600' : st === 'locked' ? 'bg-slate-100' : 'bg-slate-300'}`} />
              </li>
            )
          })}
        </ol>
      </div>

      {/* Desktop: every step in a row, joined by a line that turns green as steps are completed. */}
      <ol className="hidden md:flex md:items-start">
        {steps.map((s, i) => {
          const st = status(i)
          const last = i === steps.length - 1
          const clickable = st !== 'locked' && st !== 'current'
          return (
            <li key={s.title} className={`relative flex min-w-0 flex-1 ${last ? 'flex-none md:w-40 lg:w-44' : ''}`}>
              {!last && (
                <span aria-hidden="true" className={`absolute top-[1.0625rem] right-3 left-12 h-0.5 rounded-full ${st === 'complete' ? 'bg-emerald-500' : 'bg-slate-200'}`} />
              )}
              <button type="button" onClick={() => clickable && onSelect(i)} disabled={!clickable}
                aria-current={st === 'current' ? 'step' : undefined}
                aria-label={`Step ${i + 1}, ${s.title}: ${st === 'complete' ? 'complete' : st === 'current' ? 'current step' : st === 'locked' ? 'locked until the steps before it are complete' : 'not started'}`}
                className={`group relative z-[1] flex min-w-0 flex-col items-start gap-2 pr-4 text-left ${clickable ? 'cursor-pointer' : 'cursor-default'} ${st === 'locked' ? 'opacity-55' : ''}`}>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold transition-colors ${
                  st === 'complete' ? 'border-emerald-500 bg-emerald-500 text-white group-hover:bg-emerald-600'
                    : st === 'current' ? 'border-indigo-600 bg-indigo-600 text-white shadow-[0_0_0_4px_var(--color-indigo-100)]'
                      : st === 'locked' ? 'border-slate-200 bg-white text-slate-400'
                        : 'border-slate-300 bg-white text-slate-500 group-hover:border-slate-400'}`}>
                  {st === 'complete' ? <Check className="h-4.5 w-4.5" strokeWidth={3} /> : st === 'locked' ? <Lock className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={`block text-[11px] font-semibold tracking-wide uppercase ${st === 'current' ? 'text-indigo-700' : st === 'complete' ? 'text-emerald-700' : 'text-slate-400'}`}>
                    Step {i + 1}{st === 'complete' ? ' · Done' : ''}
                  </span>
                  <span className={`block text-sm leading-snug font-semibold ${st === 'locked' ? 'text-slate-400' : 'text-slate-900'}`}>{s.title}</span>
                  <span className="hidden text-xs leading-snug text-slate-500 lg:block">{s.description}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
