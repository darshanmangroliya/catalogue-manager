import { AlertCircle, CheckCircle2 } from 'lucide-react'

/**
 * A card that can be picked (marketplace, account, New / Existing, an existing catalogue). Picked: brand border,
 * soft tint and a tick in the corner. Works as a toggle button, so the keyboard and screen readers can use it.
 */
export function SelectCard({ selected, onClick, disabled, icon: Icon, title, subtitle, children, className = '', label, multi = false }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected} aria-label={label}
      className={`group relative flex w-full flex-col rounded-lg border p-4 text-left transition-[border-color,box-shadow,background-color] disabled:cursor-not-allowed disabled:opacity-50 ${
        selected ? 'border-indigo-600 bg-indigo-50/40 shadow-[0_0_0_1px_var(--color-indigo-600)]' : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-[0_1px_3px_rgb(38_25_44/0.08)]'} ${className}`}>
      <span aria-hidden="true" className={`absolute top-3 right-3 flex h-5 w-5 items-center justify-center ${multi ? 'rounded' : 'rounded-full'} border-2 transition-colors ${
        selected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
        {selected && <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M2.5 6.2 5 8.6l4.6-5" /></svg>}
      </span>
      <span className="flex items-start gap-3 pr-7">
        {Icon && (
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
            <Icon className="h-5 w-5" />
          </span>
        )}
        <span className="min-w-0">
          <span className="block text-[15px] leading-snug font-semibold text-slate-900">{title}</span>
          {subtitle && <span className="mt-0.5 block text-sm leading-snug text-slate-500">{subtitle}</span>}
        </span>
      </span>
      {children && <span className="mt-3 block text-sm text-slate-600">{children}</span>}
    </button>
  )
}

/** One block of a step: a heading, a short hint and its content. */
export function StepSection({ title, hint, action, children, className = '' }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title && <h3 className="text-base font-semibold text-slate-900">{title}</h3>}
            {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

/** The heading of the step on screen. */
export function StepHeading({ n, title, hint }) {
  return (
    <div className="mb-5">
      <p className="text-xs font-semibold tracking-wide text-indigo-700 uppercase">Step {n}</p>
      <h2 className="text-xl leading-tight font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
      {hint && <p className="mt-1 max-w-3xl text-sm text-slate-500">{hint}</p>}
    </div>
  )
}

/**
 * What the step still needs before Continue opens, or a green line when it is complete.
 *   issues: [{ message }], max: how many to list before "and N more".
 */
export function StepChecklist({ issues, doneText = 'Everything this step needs is filled in.', max = 6, id }) {
  if (!issues.length) {
    return (
      <p id={id} className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        <CheckCircle2 className="h-4 w-4 shrink-0" /> {doneText}
      </p>
    )
  }
  const shown = issues.slice(0, max)
  return (
    <div id={id} role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <p className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4 shrink-0" /> To continue, {issues.length === 1 ? 'one thing is' : `${issues.length} things are`} still needed</p>
      <ul className="mt-1 space-y-0.5 pl-6">
        {shown.map((x, k) => <li key={k} className="list-disc">{x.message}</li>)}
        {issues.length > max && <li className="list-none text-amber-800">and {issues.length - max} more</li>}
      </ul>
    </div>
  )
}

/** "New catalogue" / "Existing catalogue" as a small label, used wherever a marketplace is named with its type. */
export function TypeTag({ type }) {
  if (!type) return null
  const isNew = type === 'new'
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${isNew ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-sky-50 text-sky-800 ring-sky-200'}`}>
      {isNew ? 'New catalogue' : 'Existing catalogue'}
    </span>
  )
}
