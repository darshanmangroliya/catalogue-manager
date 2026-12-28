import { useState } from 'react'
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react'
import MarketplaceTag from './ui/MarketplaceTag.jsx'
import { TypeTag } from './wizard/parts.jsx'

const CHIP = {
  Critical: 'bg-red-600 text-white',
  High: 'bg-orange-500 text-white',
  Medium: 'bg-amber-200 text-amber-900',
  Low: 'bg-slate-200 text-slate-700',
}
const SCORE = (s) => (s >= 85 ? 'bg-emerald-100 text-emerald-800 ring-emerald-200' : s >= 60 ? 'bg-amber-100 text-amber-800 ring-amber-200' : 'bg-red-100 text-red-800 ring-red-200')

/**
 * The frame of a listing check on New Catalogue (Flipkart or Meesho): score, problems by severity, and the
 * "Fill empty details" button. Platform-specific boxes go in `children`.
 *   audit: { score, grade, issues }, fill: { header: value } that the button writes, onFill(fill, true),
 *   stats: optional short text next to the score, e.g. "18 of 24 details filled".
 *   context: optional { type: 'new' | 'existing', account } shown next to the platform, so the result says what was
 *   audited (a new listing, or the saved details of an existing catalogue) and for which seller account.
 *   readOnly: no "Fill empty details" (an existing catalogue's saved details are audited, not changed).
 */
export default function ListingCheckBox({ marketplace, audit, fill, onFill, scoreTitle, note, stats, children, context, readOnly = false }) {
  const [open, setOpen] = useState(true)
  const fillable = Object.keys(fill || {})
  const counts = ['Critical', 'High', 'Medium', 'Low'].map((s) => [s, audit.issues.filter((i) => i.severity === s).length]).filter(([, n]) => n)
  const tone = marketplace === 'Flipkart' ? 'border-blue-100 bg-blue-50/30' : 'border-fuchsia-100 bg-fuchsia-50/30'
  return (
    <div className={`mt-4 rounded-md border p-3 ${tone}`}>
      <div className="flex flex-wrap items-center gap-2">
        <MarketplaceTag marketplace={marketplace} />
        <span className="text-sm font-semibold text-slate-700">Listing check</span>
        {context?.type && <TypeTag type={context.type} />}
        {context?.account && <span className="text-xs font-medium text-slate-500">{context.account}</span>}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${SCORE(audit.score)}`} title={scoreTitle}>
          {audit.score}/100 · {audit.grade}
        </span>
        {stats && <span className="text-xs font-medium text-slate-500" title="The saree's details (Fabric, Pattern, Occasion …) that are filled. The guide compares this with top listings.">{stats}</span>}
        {counts.map(([s, n]) => <span key={s} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${CHIP[s]}`}>{n} {s}</span>)}
        <div className="ml-auto flex items-center gap-2">
          {!readOnly && <button type="button" className="btn-secondary px-3 py-1.5 text-sm text-indigo-700" disabled={!fillable.length} onClick={() => onFill(fill, true)}
            title={fillable.length ? `Writes ${fillable.join(', ')} from this saree's details. Fields you already filled are not changed.` : 'Nothing to fill: the fields are filled, or pick more details first (fabric, type, occasion …)'}>
            <Sparkles className="h-4 w-4" /> Fill empty details{fillable.length ? ` (${fillable.length})` : ''}
          </button>}
          <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setOpen((x) => !x)} aria-label={open ? 'Hide the listing check' : 'Show the listing check'}>
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {open && (
        <>
          {audit.issues.length ? (
            <ul className="mt-2 space-y-1 text-sm text-slate-700">
              {audit.issues.map((i, k) => (
                <li key={k} className="flex gap-2">
                  <span className={`mt-0.5 h-fit shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${CHIP[i.severity]}`}>{i.severity}</span>
                  <span>{i.message}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-emerald-700">All clear. This listing has everything the check looks for.</p>}
          {children}
          {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
        </>
      )}
    </div>
  )
}
