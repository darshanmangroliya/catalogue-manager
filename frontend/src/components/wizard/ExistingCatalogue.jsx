import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileSearch, Lock, PencilLine, Search } from 'lucide-react'
import Badge from '../ui/Badge.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Spinner from '../ui/Spinner.jsx'
import ListingCheckBox from '../ListingCheckBox.jsx'
import { auditDesign } from '../../utils/flipkartAudit.js'
import { auditMeesho } from '../../utils/meeshoAudit.js'
import { imageSlotsOf } from '../../utils/platforms.js'
import { batchAsDesigns, batchMatches } from '../../utils/wizard.js'
import { TypeTag } from './parts.jsx'

const date = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const money = (n) => (n === null || n === undefined || n === '' ? '' : `₹${Number(n).toLocaleString('en-IN')}`)

/**
 * Step 3, Existing: the catalogues made in this app for the one seller account of this marketplace, to search and
 * pick from. Catalogues of other accounts are never listed, so an existing catalogue can't move between accounts.
 */
export function ExistingCataloguePicker({ marketplace, account, batches, value, onChange }) {
  const [q, setQ] = useState('')
  const mine = useMemo(() => batches.filter((b) => b.marketplace === marketplace && b.account?.id === account?.id), [batches, marketplace, account?.id])
  const shown = mine.filter((b) => batchMatches(b, q))
  if (!account) return null
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <MarketplaceTag marketplace={marketplace} />
        <span className="text-sm font-semibold text-slate-800">{account.storeName}</span>
        <TypeTag type="existing" />
        <span className="ml-auto text-xs text-slate-500">{mine.length} catalogue{mine.length === 1 ? '' : 's'} in this account</span>
      </div>
      {mine.length > 0 ? (
        <>
          <label className="relative mb-3 block">
            <span className="sr-only">Search {marketplace} catalogues of {account.storeName}</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by catalogue code, SKU, product name or category" />
          </label>
          <div role="radiogroup" aria-label={`${marketplace} catalogues of ${account.storeName}`} className="max-h-[26rem] space-y-2 overflow-y-auto pr-1">
            {shown.map((b) => {
              const on = value === b.id
              return (
                <button key={b.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(on ? '' : b.id)}
                  className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${on ? 'border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                  <span aria-hidden="true" className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-indigo-600' : 'border-slate-300'}`}>
                    {on && <span className="h-2 w-2 rounded-full bg-indigo-600" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{b.batchCode}</span>
                      <span className="text-sm text-slate-500">{b.category?.name}</span>
                      {b.uploadStatus && <Badge status={b.uploadStatus} />}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">
                      {b.rows.length} saree{b.rows.length === 1 ? '' : 's'}: {b.rows.map((r) => r.sku).join(', ')}
                    </span>
                    <span className="block text-xs text-slate-400">Made {date(b.createdAt)}{b.requestId ? ` · ${b.requestId}` : ''}</span>
                  </span>
                </button>
              )
            })}
            {!shown.length && <p className="rounded-md bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">No catalogue matches “{q}”.</p>}
          </div>
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-sm text-slate-600">
          No catalogue has been made in this app for {account.storeName} yet. Choose <b>New catalogue</b> for {marketplace} in step 2, or audit a listing
          that was made elsewhere with <b>Audit a live {marketplace} listing</b> at the top of this page. Listings imported from the marketplace are on{' '}
          <Link className="font-medium text-indigo-700 underline" to="/listings">Existing Listings</Link>.
        </p>
      )}
    </div>
  )
}

/** A short read-only fact about an existing catalogue. */
function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="truncate text-sm font-medium text-slate-800">{children || <span className="font-normal text-slate-400">Not recorded</span>}</dd>
    </div>
  )
}

/**
 * Step 4, Existing: what the app has saved for the catalogue (read-only: it is what went to the marketplace), the
 * one thing that can be changed here (which sarees are live on the account), and the audits:
 * the listing check of the saved details (same checks as a new listing, from the marketplace's own rules) and the
 * Listing Audit of the live page.
 *   onSaveLive(skus): saves which sarees are live (existing API); onAuditLive(): opens the live listing audit.
 */
export function ExistingCatalogueDetails({ batch, template, category, account, onSaveLive, onAuditLive }) {
  const [live, setLive] = useState(() => new Set(batch.rows.filter((r) => r.live).map((r) => r.sku)))
  const [saving, setSaving] = useState(false)
  const designs = useMemo(() => batchAsDesigns(batch), [batch])
  const changed = batch.rows.some((r) => Boolean(r.live) !== live.has(r.sku))
  const m = batch.marketplace
  const slots = imageSlotsOf(template)
  const context = { type: 'existing', account: account?.storeName || batch.account?.label }

  const save = async () => {
    setSaving(true)
    try { await onSaveLive([...live]) } finally { setSaving(false) }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <MarketplaceTag marketplace={m} />
          <TypeTag type="existing" />
          <h3 className="text-base font-semibold text-slate-900">{batch.batchCode}</h3>
          {batch.uploadStatus && <Badge status={batch.uploadStatus} />}
          <button type="button" className="btn-secondary ml-auto px-3 py-1.5" onClick={onAuditLive}>
            <FileSearch className="h-4 w-4" /> Audit the live {m} listing
          </button>
        </div>
        <p className="mb-3 flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" /> Saved with the catalogue and sent to {m}: read-only here, so the marketplace record is never changed by mistake.</p>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Seller account">{account?.storeName || batch.account?.label}</Fact>
          <Fact label="Saree category">{batch.category?.name}</Fact>
          <Fact label="Template">{batch.template?.name}</Fact>
          <Fact label="Made on">{date(batch.createdAt)}</Fact>
          <Fact label="Uploaded on">{batch.uploadedAt ? date(batch.uploadedAt) : ''}</Fact>
          <Fact label="Panel request ID">{batch.requestId}</Fact>
          <Fact label="Sarees">{batch.rows.length}</Fact>
          <Fact label="Live on the account">{batch.rows.filter((r) => r.live).length} of {batch.rows.length}</Fact>
        </dl>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Sarees in this catalogue</h3>
            <p className="flex items-center gap-1.5 text-xs text-slate-500"><PencilLine className="h-3.5 w-3.5" /> You can change: which sarees are live on {account?.storeName || 'the account'}. A file made again leaves live sarees out.</p>
          </div>
          <button type="button" className="btn-primary px-3 py-1.5" disabled={!changed || saving} onClick={save}>
            {saving && <Spinner className="h-4 w-4 text-white" />} Save live status
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="stack-table w-full">
            <thead>
              <tr><th className="th">Saree</th><th className="th">Price</th><th className="th">MRP</th><th className="th">Photos</th><th className="th">Status</th><th className="th text-center">Live</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batch.rows.map((r) => (
                <tr key={r.sku}>
                  <td className="td stack-title">
                    <div className="flex items-center gap-3">
                      <span className="h-12 w-9 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-50">
                        {r.images?.[0] && <img src={r.images[0]} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.opacity = 0.2 }} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-900">{r.sku}</span>
                        <span className="block max-w-[22rem] truncate text-xs text-slate-500">{r.productName || (m === 'Flipkart' ? 'Flipkart writes the title' : '')}</span>
                      </span>
                    </div>
                  </td>
                  <td className="td whitespace-nowrap" data-label="Price">{money(r.price)}</td>
                  <td className="td whitespace-nowrap" data-label="MRP">{money(r.mrp)}</td>
                  <td className="td" data-label="Photos">{r.images?.length || 0}</td>
                  <td className="td" data-label="Status">{r.rejected ? <span className="text-rose-700" title={r.rejected}>Refused at QC</span> : r.live ? <span className="text-emerald-700">Live</span> : <span className="text-slate-500">{batch.uploadedAt ? 'Waiting for QC' : 'Not uploaded'}</span>}</td>
                  <td className="td text-center" data-label="Live">
                    <input type="checkbox" className="h-4 w-4" aria-label={`${r.sku} is live on ${account?.storeName || 'the account'}`} checked={live.has(r.sku)}
                      onChange={(e) => setLive((s) => { const n = new Set(s); if (e.target.checked) n.add(r.sku); else n.delete(r.sku); return n })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-4 sm:p-5">
        <h3 className="text-base font-semibold text-slate-900">Audit of the saved details</h3>
        <p className="text-sm text-slate-500">The same {m} checks a new listing gets, run on what this catalogue sent to {m}. To audit what buyers see now (ratings, rank, reviews), use <b>Audit the live {m} listing</b> above.</p>
        {template ? designs.map((dz, k) => {
          const audit = m === 'Flipkart'
            ? auditDesign({ template, category, design: dz, price: dz.price, mrp: dz.mrp, imageSlots: slots })
            : auditMeesho({ template, category, design: dz, imageSlots: slots })
          return (
            <div key={dz.key}>
              {designs.length > 1 && <p className="mt-4 text-sm font-semibold text-slate-700">Design {k + 1}: {dz.colours.map((c) => c.sku).join(', ')}</p>}
              <ListingCheckBox marketplace={m} audit={audit} fill={{}} onFill={() => {}} readOnly context={context}
                stats={audit.details?.total ? `${audit.details.filled} of ${audit.details.total} details filled` : ''}
                note={`Audited from the details saved with ${batch.batchCode}. To change them on ${m}, edit the listing on the seller panel, or make a new catalogue.`} />
            </div>
          )
        }) : <p className="mt-2 text-sm text-amber-800">The {m} template this catalogue was made with is no longer in the app, so its details can't be audited. The live listing audit still works.</p>}
      </div>
    </div>
  )
}
