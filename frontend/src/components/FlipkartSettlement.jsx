import { useEffect, useState } from 'react'
import { Landmark, Plus, Settings2, Trash2 } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import Spinner from './ui/Spinner.jsx'
import { DEFAULT_FEES, ZONES, normaliseFees, priceForSettlement, settlement } from '../utils/flipkartFees.js'

const rs = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Under the selling price of a Flipkart design: what reaches the bank for one delivered order, for each
 * delivery zone, worked out from the seller's fee settings. Also works back from a wanted bank amount to a price.
 */
export function SettlementPanel({ price, fees, onUsePrice, onEditFees }) {
  const [zone, setZone] = useState('national')
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState('')
  const lines = Object.fromEntries(ZONES.map(([z]) => [z, settlement(price, fees, z)]))
  const s = lines[zone]
  const zoneName = ZONES.find(([z]) => z === zone)[1]
  const needed = priceForSettlement(target, fees, zone)

  return (
    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
          <Landmark className="h-4 w-4" /> Bank settlement <span className="font-normal text-emerald-700">(estimate for one delivered order)</span>
        </p>
        <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={onEditFees}><Settings2 className="h-3.5 w-3.5" /> Fee settings</button>
      </div>

      {s ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            {ZONES.map(([z, name, hint]) => (
              <button key={z} type="button" onClick={() => setZone(z)}
                className={`rounded-lg border px-2 py-2 text-left transition ${zone === z ? 'border-emerald-500 bg-white ring-2 ring-emerald-100' : 'border-emerald-100 bg-white/70 hover:bg-white'}`}>
                <span className="block text-xs text-slate-500">{name} <span className="hidden sm:inline">· {hint}</span></span>
                <span className="block text-base font-semibold text-slate-900">{rs(lines[z].bank)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="mt-2 text-xs font-medium text-emerald-800 underline" onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide' : 'Show'} how {zoneName.toLowerCase()} is worked out
          </button>
          {open && (
            <table className="mt-2 w-full max-w-md text-sm">
              <tbody className="divide-y divide-emerald-100">
                {[
                  ['Selling price', s.price],
                  [`Commission (${fees.commissionPct}%)`, s.commission, true],
                  ['Fixed fee', s.fixed, true],
                  [`Collection fee (${fees.collectionPct}%)`, s.collection, true],
                  [`Shipping, ${zoneName.toLowerCase()} (${fees.weightKg} kg)`, s.shipping, true],
                  [`GST on these fees (${fees.gstOnFeesPct}%)`, s.gstOnFees, true],
                  [`TCS (${fees.tcsPct}% of price without ${fees.productGstPct}% GST)`, s.tcs, true],
                  [`TDS (${fees.tdsPct}%)`, s.tds, true],
                ].map(([label, v, less]) => (
                  <tr key={label}><td className="py-1 pr-3 text-slate-600">{label}</td><td className="py-1 text-right text-slate-800 tabular-nums">{less ? `− ${rs(v)}` : rs(v)}</td></tr>
                ))}
                <tr><td className="py-1 pr-3 font-semibold text-slate-900">Reaches your bank</td><td className="py-1 text-right font-semibold text-slate-900 tabular-nums">{rs(s.bank)}</td></tr>
              </tbody>
            </table>
          )}
        </>
      ) : <p className="text-sm text-slate-600">Type the selling price above to see what reaches your bank.</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
        <span>Want</span>
        <input className="input w-28 py-1" inputMode="decimal" placeholder="e.g. 500" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.]/g, ''))} aria-label="Amount wanted in the bank" />
        <span>in the bank ({zoneName.toLowerCase()})?</span>
        {needed && (
          <>
            <span>Sell at <b>₹{needed}</b>.</span>
            {String(needed) !== String(price).trim() && <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => onUsePrice(needed)}>Use ₹{needed} as the selling price</button>}
          </>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        An estimate from your fee settings, not from Flipkart. Your real fees depend on your seller tier and where each buyer lives,
        so copy yours from the rate card in Flipkart Seller Hub into Fee settings once. GST on the sale itself is not taken off here.
      </p>
    </div>
  )
}

// Edits as text, so a box can be empty while typing; turned into numbers on Save.
const toForm = (fees) => JSON.parse(JSON.stringify(fees, (_k, v) => (typeof v === 'number' ? String(v) : v)))

/** Fee settings: the seller's Flipkart rate card, saved once for the app. */
export function FeeSettingsModal({ open, fees, onClose, onSave }) {
  const [form, setForm] = useState(() => toForm(fees))
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (open) setForm(toForm(fees)) }, [open, fees])

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setSlab = (i, patch) => set({ fixedFee: form.fixedFee.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const setShip = (part, zone, v) => set({ shipping: { ...form.shipping, [part]: { ...form.shipping[part], [zone]: v } } })
  const box = (value, onChange, label) => (
    <input className="input py-1.5" inputMode="decimal" value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} />
  )
  const field = (key, label, hint) => (
    <div><label className="label">{label}</label>{box(form[key], (v) => set({ [key]: v }), label)}{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}</div>
  )

  const save = async () => {
    setSaving(true)
    try {
      const slabs = form.fixedFee.map((s, i) => ({ upTo: i === form.fixedFee.length - 1 || s.upTo === '' ? null : Number(s.upTo), fee: Number(s.fee || 0) }))
      await onSave(normaliseFees({ ...form, fixedFee: slabs }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Flipkart fee settings"
      subtitle="Copy these from the rate card in your Flipkart Seller Hub. They are used for the bank settlement estimate only, never in the Excel file."
      footer={<>
        <button className="btn-ghost mr-auto" onClick={() => setForm(toForm(normaliseFees(DEFAULT_FEES)))}>Reset to starting values</button>
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} Save</button>
      </>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {field('commissionPct', 'Commission (%)', 'Sarees are fashion: 0% since July 2026.')}
          {field('collectionPct', 'Collection fee (%)', 'Of the selling price. 0 if your rate card has none.')}
          {field('weightKg', 'Packed weight of one saree (kg)', 'Shipping is charged per 0.5 kg.')}
        </div>

        <div>
          <p className="label">Fixed fee per order, by selling price (₹)</p>
          <div className="space-y-2">
            {form.fixedFee.map((s, i) => {
              const last = i === form.fixedFee.length - 1
              const from = i === 0 ? 0 : Number(form.fixedFee[i - 1].upTo || 0) + 1
              return (
                <div key={i} className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                  <span className="w-20">From ₹{from}</span>
                  {last ? <span className="w-32">and above</span> : <><span>up to ₹</span><div className="w-24">{box(s.upTo, (v) => setSlab(i, { upTo: v }), `Slab ${i + 1} up to`)}</div></>}
                  <span>fee ₹</span><div className="w-20">{box(s.fee, (v) => setSlab(i, { fee: v }), `Slab ${i + 1} fee`)}</div>
                  {form.fixedFee.length > 1 && (
                    <button type="button" className="btn-ghost px-1.5 text-slate-400 hover:text-red-600" aria-label={`Remove slab ${i + 1}`}
                      onClick={() => set({ fixedFee: form.fixedFee.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              )
            })}
          </div>
          <button type="button" className="btn-ghost mt-1 px-2 text-xs"
            onClick={() => { const l = form.fixedFee; const prev = Number(l[l.length - 2]?.upTo || 0); set({ fixedFee: [...l.slice(0, -1), { upTo: String(prev + 500), fee: l[l.length - 1].fee }, l[l.length - 1]] }) }}>
            <Plus className="h-3.5 w-3.5" /> Add a price slab
          </button>
        </div>

        <div>
          <p className="label">Shipping fee (₹)</p>
          <table className="text-sm">
            <thead><tr><th className="pr-3 text-left font-normal text-slate-500" />{ZONES.map(([z, name, hint]) => <th key={z} className="px-1 pb-1 text-left font-medium text-slate-700">{name} <span className="block text-xs font-normal text-slate-400">{hint}</span></th>)}</tr></thead>
            <tbody>
              {[['first', 'First 0.5 kg'], ['extra', 'Each extra 0.5 kg']].map(([part, label]) => (
                <tr key={part}><td className="pr-3 text-slate-600">{label}</td>{ZONES.map(([z, name]) => <td key={z} className="w-28 px-1 py-1">{box(form.shipping[part][z], (v) => setShip(part, z, v), `${label} ${name}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          {field('gstOnFeesPct', 'GST on fees (%)')}
          {field('productGstPct', 'GST on saree (%)', 'Used for TCS and TDS.')}
          {field('tcsPct', 'TCS (%)')}
          {field('tdsPct', 'TDS (%)')}
        </div>
      </div>
    </Modal>
  )
}
