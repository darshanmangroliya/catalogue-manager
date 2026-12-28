import { useId, useRef, useState } from 'react'
import { Copy, ExternalLink, ImageOff } from 'lucide-react'
import Badge from '../ui/Badge.jsx'
import Select from '../ui/Select.jsx'
import Spinner from '../ui/Spinner.jsx'
import FieldInput from '../FieldInput.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { builderApi } from '../../api/templates.js'
import { apiError } from '../../api/client.js'
import { changedPart, openItems, wordsLeft } from '../../utils/qcFix.js'

const shown = (v) => String(v || '').split('::').join(', ')
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`

function stateOf(saree, answer, open) {
  if (saree.kind === 'duplicate') return { tone: 'Duplicate', text: 'Already listed' }
  if (answer.skip) return { tone: 'Draft', text: 'Left out' }
  if (open.length) return { tone: 'Rejected', text: 'Needs your answer' }
  return { tone: 'Uploaded', text: 'Ready to fix' }
}

// One refused saree: the reason in plain words, what Fix changes, and what only the seller can answer.
export default function RefusedSaree({ saree, marketplace, panel, columns, answer, problems, onChange, onForAll, sharedWith }) {
  const [adding, setAdding] = useState([])
  const open = openItems(saree, answer)
  const state = stateOf(saree, answer, open)
  const setValue = (h, v) => onChange({ values: { ...answer.values, [h]: v } })
  const asked = new Set(saree.asks.map((a) => a.header))
  const duplicate = saree.kind === 'duplicate'
  const wordError = (a) => {
    const left = answer.values[a.header] === undefined || (a.mayKeepWord && answer.confirmed) ? [] : wordsLeft(answer.values[a.header], a.avoid)
    return left.length ? `Still has “${left.join('”, “')}”.` : null
  }
  // Corrected in Excel already: the value can stay as it is in the file.
  const tick = saree.confirm || (saree.asks.some((a) => a.mayKeepWord) && 'Keep the word: it is not a brand or a prohibited item') || (saree.asks.some((a) => a.mayKeep) && 'I corrected this in the file already: send it as it is')
  return (
    <li className="flex gap-4 py-5 first:pt-0">
      <Thumb src={saree.images[0]} alt={saree.sku} />
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-slate-900">{saree.sku}</h3>
          <Badge status={state.tone}>{state.text}</Badge>
        </div>
        {saree.issues.map((i, n) => (
          <div key={n} className="text-sm">
            <p className="font-medium text-slate-800">{i.title}</p>
            <p className="max-w-[75ch] text-slate-600">{i.help}</p>
            {i.text && <details className="mt-1 text-xs text-slate-500"><summary className="cursor-pointer">{marketplace}'s own words</summary><p className="mt-1 max-w-[75ch]">{i.text}</p></details>}
          </div>
        ))}

        {duplicate && <LiveListing saree={saree} marketplace={marketplace} panel={panel} />}

        {!duplicate && !answer.skip && (
          <>
            {saree.changes.length > 0 && (
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <p className="font-medium text-slate-800">Fix will change</p>
                <ul className="mt-1 space-y-1">
                  {saree.changes.map((c) => {
                    const part = changedPart(shown(c.from), shown(c.to))
                    return <li key={c.header} className="break-words"><b>{c.header}</b>: {part.from ? <s className="text-slate-500">{part.from}</s> : <span className="text-slate-500">empty</span>} to {part.to} <span className="text-slate-500">({c.why})</span></li>
                  })}
                </ul>
              </div>
            )}
            {saree.asks.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {saree.asks.map((a) => (
                  <Answer key={a.header} field={a} hint={a.why} value={answer.values[a.header] ?? a.value} error={problems.find((p) => p.header === a.header)?.message || wordError(a)} onChange={(v) => setValue(a.header, v)}
                    onForAll={onForAll && !a.image && !a.long && sharedWith(a.header) > 1 ? () => onForAll(a.header, answer.values[a.header] ?? a.value) : null} />
                ))}
              </div>
            )}
            {adding.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {adding.map((h) => {
                  const c = columns.find((x) => x.header === h)
                  return <Answer key={h} field={c} value={answer.values[h] ?? saree.changes.find((x) => x.header === h)?.to ?? saree.details[h] ?? ''} error={problems.find((p) => p.header === h)?.message} onChange={(v) => setValue(h, v)} />
                })}
              </div>
            )}
            {tick && (
              <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1 h-4 w-4" checked={answer.confirmed} onChange={(e) => onChange({ confirmed: e.target.checked })} /> {tick}</label>
            )}
            {problems.filter((p) => !p.header || (!asked.has(p.header) && !adding.includes(p.header))).map((p) => <p key={p.message} className="text-sm text-red-700">{p.message}</p>)}
          </>
        )}

        {!duplicate && saree.notes.length > 0 && (
          <div className="text-sm text-amber-800">
            <p className="font-medium">Also check this. It isn't why the saree was refused:</p>
            <ul className="list-disc pl-5">{saree.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        )}

        {!duplicate && (
          <div className="flex flex-wrap items-center gap-3">
            {!answer.skip && (
              <Select className="w-64" aria-label={`Correct another detail of ${saree.sku}`} value="" placeholder="Correct another detail…" isSearchable
                options={columns.filter((c) => !asked.has(c.header) && !adding.includes(c.header)).map((c) => c.header)} onChange={(h) => h && setAdding((x) => [...x, h])} />
            )}
            <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" className="h-4 w-4" checked={answer.skip} onChange={(e) => onChange({ skip: e.target.checked })} /> Leave this saree out</label>
          </div>
        )}
      </div>
    </li>
  )
}

function Thumb({ src, alt }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <div className="hidden h-24 w-18 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400 sm:flex"><ImageOff className="h-5 w-5" /></div>
  return <img src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} className="hidden h-24 w-18 shrink-0 rounded-md object-cover sm:block" />
}

function Answer({ field, hint, value, error, onChange, onForAll }) {
  const id = useId()
  const toast = useToast()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const long = field.long || /description|keywords|details/i.test(field.header)
  const upload = async (file) => {
    if (!file) return
    setBusy(true)
    try {
      const [image] = await builderApi.uploadImages([file])
      onChange(image.url)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Photo not uploaded')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={long || field.image ? 'sm:col-span-2' : ''} role="group" aria-labelledby={id}>
      <span id={id} className="label">{field.header}{hint && <span className="font-normal text-slate-500"> · {hint}</span>}</span>
      {long && !field.options?.length
        ? <textarea className={`input ${error ? 'input-error' : ''}`} aria-labelledby={id} rows={5} maxLength={field.maxLength || undefined} value={value || ''} onChange={(e) => onChange(e.target.value)} />
        : field.options?.length
          ? <FieldInput compact column={field} value={value} error={error} onChange={onChange} />
          : <input className={`input ${error ? 'input-error' : ''}`} aria-labelledby={id} maxLength={field.maxLength || undefined} value={value || ''} onChange={(e) => onChange(e.target.value)} />}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {field.image && (
        <>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={`Upload ${field.header}`} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="btn-secondary mt-2 px-2.5 py-1.5" disabled={busy} onClick={() => input.current?.click()}>{busy && <Spinner className="h-4 w-4" />} Upload a photo</button>
        </>
      )}
      {onForAll && String(value || '').trim() && <button type="button" className="mt-1 text-xs font-medium text-indigo-700 hover:underline" onClick={onForAll}>Use for every saree that needs it</button>}
    </div>
  )
}

// A duplicate can't be sent again. What the seller wanted from it goes onto the listing that is live already.
function LiveListing({ saree, marketplace, panel }) {
  const toast = useToast()
  const { live } = saree
  const described = Object.entries(saree.details).find(([h, v]) => /description$/i.test(h) && v)?.[1]
  const [text, setText] = useState(described || '')
  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(`${what} copied.`)
    } catch {
      toast('Could not copy. Select the text and copy it yourself.', 'error')
    }
  }
  const Row = ({ label, children, value }) => (
    <div className="flex flex-wrap items-center gap-x-2">
      <dt className="w-24 text-slate-500">{label}</dt>
      <dd className="min-w-0 break-all text-slate-800">{children}</dd>
      {value && <button type="button" className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label={`Copy ${label}`} onClick={() => copy(value, label)}><Copy className="h-3.5 w-3.5" /></button>}
    </div>
  )
  return (
    <div className="rounded-lg bg-slate-50 p-3 text-sm">
      <p className="font-medium text-slate-800">Update the live listing with this saree's details</p>
      <dl className="mt-2 space-y-1">
        {live.sku && <Row label="Live SKU" value={live.sku}>{live.sku}</Row>}
        {live.fsn && <Row label="FSN" value={live.fsn}>{live.fsn}</Row>}
        {saree.price && <Row label="Price">{rupees(saree.price)}{live.now?.price && live.now.price !== saree.price ? ` (the live one was made at ${rupees(live.now.price)})` : ''}</Row>}
        {saree.mrp && <Row label="MRP">{rupees(saree.mrp)}</Row>}
        {saree.stock && <Row label="Stock">{saree.stock}</Row>}
        {saree.images.length > 0 && <Row label={saree.images.length === 1 ? 'Photo' : `${saree.images.length} photos`} value={saree.images.join('\n')}><a className="text-indigo-600 underline" href={saree.images[0]} target="_blank" rel="noreferrer">Open the photo</a></Row>}
      </dl>
      {described && (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium text-indigo-600">Change the description</summary>
          <p className="mt-2 max-w-[75ch] text-slate-600">Correct the text here, copy it, and paste it into the live listing. The app can't change the listing on {marketplace} for you.</p>
          <textarea className="input mt-2" aria-label={`Description of ${saree.sku}`} rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn-secondary mt-2 px-2.5 py-1.5" onClick={() => copy(text, 'Description')}><Copy className="h-4 w-4" /> Copy the description</button>
        </details>
      )}
      {saree.notes.length > 0 && (
        <div className="mt-3 text-amber-800">
          <p className="font-medium">The description in this file has mistakes. Correct them on the live listing if it has the same text:</p>
          <ul className="list-disc pl-5">{saree.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <a className="btn-secondary px-2.5 py-1.5" href={panel.url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open {panel.name}</a>
        {live.url && <a className="btn-ghost px-2.5 py-1.5" href={live.url} target="_blank" rel="noreferrer">See it on {marketplace}</a>}
      </div>
      <p className="mt-2 text-xs text-slate-500">In your listings there, search for the live SKU and edit it. If this really is a different saree, ask {marketplace}'s seller support to check the match.</p>
    </div>
  )
}
