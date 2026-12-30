import { useId, useRef, useState } from 'react'
import FieldInput from '../FieldInput.jsx'
import Spinner from '../ui/Spinner.jsx'
import { isDescriptionField } from '../../utils/designs.js'
import { colourSwatch, isBrandColour, sareeColourName, swatchBackground, swatchIsLight } from '../../utils/sareeSwatch.js'
import { fieldValue, overrideKey, platformsNeedingOwn, setFieldValue } from '../../utils/platforms.js'

// Pieces of the New Catalogue form (moved here unchanged from the one-page screen, so the wizard's steps share them).

export function Choice({ active, onClick, children, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`rounded-md border px-3.5 py-2 text-sm font-medium transition disabled:opacity-40 ${active ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
      {children}
    </button>
  )
}

// One part of a design (details, price, listing check, colours): its name sits to the left on wide screens, so a
// long design reads as a short list of parts.
export function DesignPart({ id, title, hint, children }) {
  return (
    <section id={id} className="grid scroll-mt-32 gap-x-6 gap-y-3 border-t border-slate-200 px-4 py-5 sm:px-5 lg:grid-cols-[10rem_minmax(0,1fr)]">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {hint && <p className="mt-0.5 text-xs leading-snug text-slate-500">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

// The parts of a long design, always in reach under the page header: press one to go to it. A part with something to
// correct is marked. parts: [[element id, name, hasProblem]]
export function DesignJump({ label, parts }) {
  return (
    <nav aria-label={label} className="sticky top-14 z-10 flex gap-1 overflow-x-auto border-t border-slate-200 bg-white px-3 py-1.5 shadow-xs sm:px-4">
      {parts.map(([id, name, bad]) => (
        <button key={id} type="button" className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          {name}{bad && <span className="rounded bg-red-50 px-1.5 text-xs font-semibold text-red-700">Fix</span>}
        </button>
      ))}
    </nav>
  )
}

// A colour's strip of cloth: dyed with the saree colour once it's picked, plain with its number until then.
export function Swatch({ extra, n, className = '' }) {
  const name = sareeColourName(extra)
  const swatch = colourSwatch(extra)
  return (
    <span title={name || `Colour ${n}: no colour picked yet`}
      className={`swatch ${swatch ? '' : 'swatch-empty'} ${swatchIsLight(swatch) ? 'text-slate-800' : 'text-white'} ${className}`}
      style={swatch ? { background: swatchBackground(swatch) } : undefined}>
      {n}
    </span>
  )
}

// One typed field. A field both platforms have fills both; when its value isn't in one platform's list
// of choices, that platform gets a box of its own just below.
// Where each platform hands out its bulk-upload template (the seller signs in there; the app can't download it).
export const PANEL = {
  Flipkart: { url: 'https://seller.flipkart.com/', name: 'Flipkart Seller Hub', how: 'signed in to this account: Listings → Create Catalog → Manual-filling Excel Template → Download template' },
  Meesho: { url: 'https://supplier.meesho.com/', name: 'Meesho Supplier Panel', how: 'Catalog Uploads → bulk upload → download the Sarees template' },
}

// "Fresh template" box: a link to the panel to download the template, and a button (or drop) to add it here.
export function FreshTemplateBox({ marketplace, label, fileName, status, busy, onFile }) {
  const input = useRef(null)
  const [over, setOver] = useState(false)
  const p = PANEL[marketplace]
  return (
    <div
      className={`mt-2 rounded-lg border border-dashed p-2.5 text-xs ${over ? 'border-indigo-400 bg-indigo-50' : status?.bad ? 'border-red-300 bg-red-50' : 'border-slate-300 bg-white'}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f) }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-700">Fresh template · {label}</span>
        {status && <span className={status.bad ? 'font-medium text-red-700' : 'text-emerald-700'}>{status.bad ? '⚠ ' : '✓ '}{status.text}</span>}
      </div>
      {fileName && <p className="mt-0.5 truncate text-slate-500">Now: {fileName}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <a className="font-medium text-indigo-600 underline" href={p.url} target="_blank" rel="noreferrer">1. Open {p.name}</a>
        <input ref={input} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
        <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Spinner className="h-3 w-3" /> : null} 2. Add the downloaded file
        </button>
        <span className="text-slate-400">or drop it here</span>
      </div>
      <p className="mt-1 text-slate-400">In {p.name}, {p.how}.</p>
    </div>
  )
}

// How much of a text is used. `show` keeps it on screen from the start; other fields show it only near their limit.
export function CharCount({ value, max, show = false }) {
  const n = String(value || '').length
  if (!max ? !show || !n : !show && n < max * 0.8) return null
  return <p className={`mt-1 text-right text-xs ${max && n >= max ? 'font-semibold text-amber-800' : 'text-slate-500'}`}>{max ? `${n} of ${max} characters${n >= max ? ', the most this field takes' : ''}` : `${n} characters`}</p>
}

// The older "Wrong/Defective Returns Price": left empty, Meesho's own formula fills it (selling price - 28).
function autoReturns(price) {
  const p = Number(price)
  return Number.isFinite(p) && p > 28 ? `Auto: ${p - 28}` : 'Auto'
}

// Left empty, Brand Color is filled with the shade (platformRows), or with Color when that is in Flipkart's list.
const shadeHint = (extra) => (sareeColourName(extra) ? `Empty = ${sareeColourName(extra)}` : 'The real shade, e.g. Rama')

export function PlatformField({ field, extra, onExtra, price, colourName, many }) {
  const id = useId()
  const c = field.column
  const value = fieldValue(field, extra)
  const set = (v) => onExtra(setFieldValue(field, extra, v))
  const own = field.links.length > 1 ? platformsNeedingOwn(field, extra) : []
  const description = isDescriptionField(c.header)
  return (
    <div className={description ? 'sm:col-span-2 lg:col-span-4' : ''}>
      <label className="label" htmlFor={id}>{field.label || (c.hasFormula && !/₹/.test(c.header) ? `${c.header} (₹)` : c.header)}{c.required && <span className="text-red-500"> *</span>}</label>
      {description ? (
        <>
          <FieldInput id={id} column={c} value={value} onChange={set} placeholder={`Write it for colour 1, e.g. “${colourName || 'Maroon'} saree with …”`} />
          {field.links.length > 1 && <p className="mt-1 text-xs text-slate-500">Goes into {field.links.map((l) => `${l.platform}'s ${l.column.header}`).join(' and ')}.</p>}
          {many && <p className="mt-1 text-xs text-slate-500">Write it for colour 1. Each other colour gets the same text with its own saree and blouse colour names in place of colour 1's.</p>}
        </>
      ) : c.hasFormula ? (
        // Typed per design; left empty, the template works it out (Meesho's older file: selling price - 28;
        // its newer "Return Discount" is never shown).
        <input id={id} className="input" inputMode="decimal" value={value || ''} placeholder={autoReturns(price)} onChange={(e) => set(e.target.value)} />
      ) : (
        <FieldInput compact id={id} column={c} value={value} onChange={set} placeholder={isBrandColour(field.links[0].column.header) ? shadeHint(extra) : undefined} />
      )}
      {!c.options?.length && <CharCount value={value} max={c.maxLength} show={description} />}
      {own.map((l) => (
        <div key={l.platform} className="mt-2 rounded-lg bg-amber-50 p-2">
          <p className="mb-1 text-xs text-amber-800">“{value}” is not in {l.platform}'s list. Pick the {l.platform} {l.column.header}:</p>
          <FieldInput compact column={l.column} value={extra[overrideKey(l.platform, l.column.header)]} onChange={(v) => onExtra({ ...extra, [overrideKey(l.platform, l.column.header)]: v })} />
        </div>
      ))}
    </div>
  )
}

