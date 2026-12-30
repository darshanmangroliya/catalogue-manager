import { Check, Lock } from 'lucide-react'

const LOOK = {
  complete: { bg: 'bg-indigo-100 group-enabled:group-hover:bg-indigo-200', title: 'text-indigo-900', note: 'text-indigo-800', mark: 'bg-indigo-600 text-white' },
  current: { bg: 'bg-indigo-600', title: 'text-white', note: 'text-indigo-100', mark: 'bg-white text-indigo-700' },
  upcoming: { bg: 'bg-white group-enabled:group-hover:bg-indigo-50', title: 'text-slate-800', note: 'text-slate-500', mark: 'bg-slate-100 text-slate-700' },
  locked: { bg: 'bg-slate-200/60', title: 'text-slate-600', note: 'text-slate-500', mark: 'text-slate-500' },
}
const SAY = { complete: 'complete', current: 'current step', upcoming: 'not started', locked: 'locked until the steps before it are complete' }

/**
 * The steps of a longer job as one pointed ribbon. A finished step has a tick and shows what was chosen in it.
 *   steps: [{ title, short, note }], current: index shown, status: (i) => 'complete' | 'current' | 'upcoming' | 'locked'
 *   onSelect(i): go to a step that isn't locked. Leave it out when steps can't be opened from here.
 * On a small laptop or a tablet it uses the short names. On a phone the ribbon shows only the numbers, with the current step's name under it.
 */
export default function StepBar({ steps, current, status, onSelect, label }) {
  return (
    <nav aria-label={label} className="mb-6">
      <ol className="flex">
        {steps.map((s, i) => {
          const st = status(i)
          const look = LOOK[st]
          const open = !!onSelect && st !== 'locked' && st !== 'current'
          const shape = i === 0 ? 'step-first' : i === steps.length - 1 ? 'step-last' : 'step-middle'
          return (
            <li key={s.title} className={`min-w-0 flex-1 ${i ? '-ml-2' : ''}`}>
              <button type="button" disabled={!open} onClick={() => onSelect(i)} aria-current={st === 'current' ? 'step' : undefined}
                aria-label={`Step ${i + 1}, ${s.title}: ${SAY[st]}`}
                className={`group relative flex h-11 w-full items-center justify-center gap-2.5 rounded-lg text-left md:h-16 md:justify-start ${i ? 'md:pl-6' : 'md:pl-4'} ${i < steps.length - 1 ? 'md:pr-4' : 'md:pr-3'} ${open ? 'cursor-pointer' : 'cursor-default'}`}>
                <span aria-hidden="true" className={`absolute inset-0 transition-colors ${shape} ${look.bg}`} />
                <span className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${look.mark}`}>
                  {st === 'complete' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : st === 'locked' ? <Lock className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="relative hidden min-w-0 md:block">
                  <span className={`block truncate text-sm leading-5 font-semibold ${look.title}`}><span className="min-[1360px]:hidden">{s.short || s.title}</span><span className="max-[1359px]:hidden">{s.title}</span></span>
                  {s.note && <span title={s.note} className={`hidden truncate text-xs min-[1360px]:block leading-4 ${look.note}`}>{s.note}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <p className="mt-2.5 text-sm text-slate-500 md:hidden" aria-hidden="true">Step {current + 1} of {steps.length}: <span className="font-semibold text-slate-900">{steps[current].title}</span></p>
    </nav>
  )
}
