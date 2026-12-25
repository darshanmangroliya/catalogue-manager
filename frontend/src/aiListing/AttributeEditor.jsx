import { ATTRIBUTES, OWN_ATTRIBUTES } from './fields.js'

/**
 * The details of the saree. Only ticked ones may be stated in the listing. Clear ones start ticked; anything a photo
 * can't prove starts unticked. Typing in a box ticks it, because then you have said it yourself.
 */
export default function AttributeEditor({ attributes, onChange }) {
  const set = (key, patch) => onChange({ ...attributes, [key]: { value: '', confirmed: false, source: 'you', ...attributes[key], ...patch } })
  const row = ([key, label, example]) => {
    const a = attributes[key] || { value: '', confirmed: false, source: 'you' }
    const filled = Boolean(a.value.trim())
    const check = filled && !a.confirmed
    return (
      <div key={key} className={`rounded-md border p-3 ${check ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200'}`}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label className="text-sm font-medium text-slate-700" htmlFor={`ai-detail-${key}`}>{label}</label>
          <label className={`flex items-center gap-1.5 text-xs ${check ? 'font-semibold text-amber-900' : 'text-slate-500'}`}>
            <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={filled && a.confirmed} disabled={!filled} aria-label={`${label} is correct`} onChange={(e) => set(key, { confirmed: e.target.checked })} />
            {check ? 'Tick if correct' : filled ? ({ photo: 'Seen in the photo', notes: 'From your description', form: 'Picked in the form' }[a.source] || 'Confirmed') : 'Not filled'}
          </label>
        </div>
        <textarea id={`ai-detail-${key}`} rows={key === 'appeal' || key === 'facts' ? 2 : 1} className="input" value={a.value} placeholder={example || 'Not visible in the photos'}
          onChange={(e) => set(key, { value: e.target.value, confirmed: Boolean(e.target.value.trim()), source: 'you' })} />
      </div>
    )
  }
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">{ATTRIBUTES.map(row)}</div>
      <h4 className="mt-5 text-sm font-semibold text-slate-900">Details only you know</h4>
      <p className="mb-3 text-sm text-slate-500">A photo can't prove these, so the AI fills them only from your own description. Type any that are missing.</p>
      <div className="grid gap-3 md:grid-cols-3">{OWN_ATTRIBUTES.map(row)}</div>
    </>
  )
}
