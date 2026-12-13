import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react'
import MarketplaceTag from './ui/MarketplaceTag.jsx'
import { auditDesign, autoFill, listingTextColumns, MAX_KEYWORDS } from '../utils/flipkartAudit.js'

const SEP = '::'
const CHIP = {
  Critical: 'bg-red-600 text-white',
  High: 'bg-orange-500 text-white',
  Medium: 'bg-amber-200 text-amber-900',
  Low: 'bg-slate-200 text-slate-700',
}
const SCORE = (s) => (s >= 85 ? 'bg-emerald-100 text-emerald-800 ring-emerald-200' : s >= 60 ? 'bg-amber-100 text-amber-800 ring-amber-200' : 'bg-red-100 text-red-800 ring-red-200')

// A "Multi - Text" value ("a::b::c") typed one per line.
const toLines = (v) => String(v || '').split(SEP).join('\n')
const fromLines = (text) => text.split('\n').join(SEP)

/**
 * Flipkart listing check for one design on New Catalogue: a score out of 100, what to fix (Critical → Low), and
 * "Fill empty details", which writes Search Keywords, Other Details and the description from the saree's details.
 * Search Keywords / Other Details saved on the category get a box here, so they can be written for this design.
 *   onFill({ header: value }, fromButton) sets the values on the design.
 */
export default function FlipkartListingCheck({ template, category, design, price, mrp, imageSlots, onFill }) {
  const [open, setOpen] = useState(true)
  const audit = useMemo(() => auditDesign({ template, category, design, price, mrp, imageSlots }), [template, category, design, price, mrp, imageSlots])
  const fill = useMemo(() => autoFill({ template, category, design }), [template, category, design])
  const cols = listingTextColumns(template)
  const categoryValues = category?.presets?.find((p) => p.template === template?.id)?.values || {}
  // Fields typed per saree already have a box above; these are saved on the category (or the template).
  const boxes = [
    cols.keywords && { column: cols.keywords, hint: `up to ${MAX_KEYWORDS}, one per line`, example: 'art silk saree for women' },
    cols.otherDetails && { column: cols.otherDetails, hint: '3 to 5 short points, one per line', example: 'Zari work, woven design' },
    cols.keyFeatures && { column: cols.keyFeatures, hint: '3 features, one per line', example: 'Soft art silk fabric' },
  ].filter((b) => b && b.column.source !== 'row')
  const fillable = Object.keys(fill)
  const counts = ['Critical', 'High', 'Medium', 'Low'].map((s) => [s, audit.issues.filter((i) => i.severity === s).length]).filter(([, n]) => n)

  if (!template) return null
  return (
    <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <MarketplaceTag marketplace="Flipkart" />
        <span className="text-sm font-semibold text-slate-700">Listing check</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${SCORE(audit.score)}`} title="Worked out from the Flipkart listing audit guide: filled details, description, keywords, photos and price">
          {audit.score}/100 · {audit.grade}
        </span>
        {counts.map(([s, n]) => <span key={s} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${CHIP[s]}`}>{n} {s}</span>)}
        <div className="ml-auto flex items-center gap-2">
          <button type="button" className="btn-secondary px-3 py-1.5 text-sm text-indigo-700" disabled={!fillable.length} onClick={() => onFill(fill, true)}
            title={fillable.length ? `Writes ${fillable.join(', ')} from this saree's details. Fields you already filled are not changed.` : 'Nothing to fill: the fields are filled, or pick more details first (fabric, type, occasion …)'}>
            <Sparkles className="h-4 w-4" /> Fill empty details{fillable.length ? ` (${fillable.length})` : ''}
          </button>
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
          {boxes.length > 0 && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {boxes.map(({ column, hint, example }) => {
                const saved = categoryValues[column.header] || (column.source === 'fixed' ? column.fixedValue : '')
                const value = design.extra?.[column.header] || ''
                return (
                  <div key={column.header}>
                    <label className="label">{column.header} <span className="font-normal text-slate-400">({hint})</span></label>
                    <textarea className="input min-h-[132px]" value={toLines(value)} onChange={(e) => onFill({ [column.header]: fromLines(e.target.value) })}
                      placeholder={saved ? toLines(saved) : `e.g. ${example}`} />
                    <p className="mt-1 text-xs text-slate-500">
                      {value.trim() ? 'Used for this design (each colour gets its own colour name).' : saved ? `Empty: the ${column.source === 'category' ? `${category?.name || 'category'}'s` : 'saved'} value shown in grey is used.` : 'Empty. Press “Fill empty details” or type it.'}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">Flipkart writes the title itself from these details, so filling every detail matters. Always read what “Fill empty details” wrote and correct anything that isn't true for this saree.</p>
        </>
      )}
    </div>
  )
}
