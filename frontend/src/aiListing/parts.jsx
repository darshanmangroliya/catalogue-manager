import { useState } from 'react'
import { AlertTriangle, Check, Copy, RefreshCw } from 'lucide-react'
import Spinner from '../components/ui/Spinner.jsx'
import { useToast } from '../context/ToastContext.jsx'

export function CopyButton({ text, label }) {
  const toast = useToast()
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    } catch {
      toast('Could not copy. Select the text and press Ctrl+C.', 'error')
    }
  }
  return (
    <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={copy} disabled={!text} aria-label={`Copy ${label}`}>
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {done ? 'Copied' : 'Copy'}
    </button>
  )
}

/** Writes one part again. `busy` is the target being written now; every button waits while one is running. */
export function RegenerateButton({ target, label, busy, disabled, onClick, big = false }) {
  const mine = busy === target
  return (
    <button type="button" className={big ? 'btn-secondary px-3 py-1.5' : 'btn-ghost px-2 py-1 text-xs'} onClick={() => onClick([target])} disabled={Boolean(busy) || disabled} aria-label={`Regenerate ${label}`}>
      {mine ? <Spinner className="h-3.5 w-3.5 text-indigo-600" /> : <RefreshCw className="h-3.5 w-3.5" />} {mine ? 'Writing…' : 'Regenerate'}
    </button>
  )
}

export function Warnings({ items }) {
  if (!items.length) return null
  return (
    <ul className="mt-1 space-y-0.5 text-[13px] text-amber-800">
      {items.map((w) => <li key={w.message} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w.message}</li>)}
    </ul>
  )
}

const toText = (v) => (Array.isArray(v) ? v.join('\n') : v || '')

/** One editable text: a line, a paragraph, or a list with one entry per line. */
export function TextField({ section, field, values, warnings, busy, disabled, onChange, onRegenerate }) {
  const [name, label, kind, note] = field
  const path = `${section}.${name}`
  const text = toText(values?.[name])
  const id = `ai-${section}-${name}`.replace(/\s+/g, '-')
  const change = (e) => onChange(section, name, kind === 'list' ? e.target.value.split('\n') : e.target.value)
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <label className="label mb-0" htmlFor={id}>{label}{kind === 'list' && <span className="font-normal text-slate-400"> (one per line)</span>}</label>
        <div className="flex items-center">
          {kind === 'list' && text.trim() && <span className="mr-1 text-xs text-slate-400">{text.split('\n').filter((x) => x.trim()).length}</span>}
          {kind !== 'list' && text && <span className="mr-1 text-xs text-slate-400">{text.length} characters</span>}
          <CopyButton text={text} label={label} />
          {onRegenerate && <RegenerateButton target={path} label={label} busy={busy} disabled={disabled} onClick={onRegenerate} />}
        </div>
      </div>
      {kind === 'line'
        ? <input id={id} className="input" value={text} onChange={change} />
        : <textarea id={id} className="input" rows={kind === 'list' ? 5 : name === 'shortDescription' || name === 'line' ? 3 : name === 'flipkartLine' ? 5 : 8} value={text} onChange={change} />}
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
      <Warnings items={warnings.filter((w) => w.path === path)} />
    </div>
  )
}
