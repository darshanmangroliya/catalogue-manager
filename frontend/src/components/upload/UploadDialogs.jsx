import { useEffect, useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import NewRefusedWords from '../qc/NewRefusedWords.jsx'
import Modal from '../ui/Modal.jsx'
import Spinner from '../ui/Spinner.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import { builderApi } from '../../api/templates.js'
import { apiError } from '../../api/client.js'
import { useToast } from '../../context/ToastContext.jsx'

// Neither Flipkart nor Meesho lets an app upload new listings, so the seller uploads each file on the panel and
// records it here. These are the panels' own sign-in pages.
export const SELLER_PANELS = {
  Flipkart: { name: 'Flipkart Seller Hub', url: 'https://seller.flipkart.com/' },
  Meesho: { name: 'Meesho Supplier Panel', url: 'https://supplier.meesho.com/' },
}

// Flipkart puts a request code in every template's file name (…FK_REQ69QXQI9FQI.xlsx): the file is uploaded
// under that name, so the code identifies the upload in Seller Hub.
export const flipkartRequestId = (name) => String(name || '').match(/FK_REQ[A-Z0-9]+/i)?.[0]?.toUpperCase() || ''

// "I uploaded this file": shows how, then records it with an optional reference.
export function MarkUploadedModal({ batch, onClose, onSaved }) {
  const toast = useToast()
  const [requestId, setRequestId] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (batch) setRequestId(batch.requestId || (batch.marketplace === 'Flipkart' ? flipkartRequestId(batch.downloadName) : ''))
  }, [batch])
  if (!batch) return null
  const panel = SELLER_PANELS[batch.marketplace]
  const save = async () => {
    setSaving(true)
    try {
      const b = await builderApi.markUploaded(batch.id, requestId.trim())
      toast(`${b.batchCode} marked as uploaded. Its sarees now wait for QC.`)
      onSaved?.(b)
      onClose()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={`Upload ${batch.batchCode} to ${batch.account.label}`}
      subtitle={`${batch.rows.length} saree${batch.rows.length === 1 ? '' : 's'} · ${batch.category?.name || ''}`}
      footer={<>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} {batch.uploadedAt ? 'Save' : 'I uploaded it'}</button>
      </>}>
      <p className="mb-3 flex items-center gap-2 text-sm text-slate-600"><MarketplaceTag marketplace={batch.marketplace} /> {batch.marketplace} doesn't let apps upload new listings, so this one step is yours.</p>
      <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
        <li>
          <a className="btn-secondary px-2.5 py-1.5" href={builderApi.batchFileUrl(batch.id)}><Download className="h-4 w-4" /> Download the file</a>
          {batch.downloadName && batch.downloadName !== batch.fileName && <p className="mt-1 text-xs text-slate-500">It downloads as <b>{batch.downloadName}</b>. Don't rename it: Flipkart only takes it under this name.</p>}
        </li>
        <li>
          <a className="btn-secondary px-2.5 py-1.5" href={panel.url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open {panel.name}</a>
          <p className="mt-1 text-xs text-slate-500">Sign in to <b>{batch.account.label}</b>{batch.account.storeName && batch.account.storeName !== batch.account.label ? ` (${batch.account.storeName})` : ''}, then upload the file:
            {batch.marketplace === 'Flipkart' ? ' Listings, then Add new listings, then Bulk upload (Excel).' : ' Catalog Uploads, then Bulk upload, category Sarees.'}</p>
        </li>
        <li>
          <label className="block">
            <span className="font-medium">Reference (optional)</span>
            <input className="input mt-1 w-full" maxLength={100} value={requestId} onChange={(e) => setRequestId(e.target.value)}
              placeholder={batch.marketplace === 'Flipkart' ? 'e.g. FK_REQ69QXQI9FQI' : 'e.g. the upload ID the panel shows'} />
            <span className="mt-1 block text-xs text-slate-500">{batch.marketplace === 'Flipkart' ? 'Filled in from the file name. It finds this upload in Seller Hub.' : 'Anything that helps you find this upload on the panel later.'}</span>
          </label>
        </li>
        <li>Press <b>I uploaded it</b>. Its sarees then show as waiting for QC until you mark them live.</li>
      </ol>
    </Modal>
  )
}

// Tick the sarees of a file that passed QC and are live on the account.
export function MarkLiveModal({ batch, onClose, onSaved }) {
  const toast = useToast()
  const [skus, setSkus] = useState(new Set())
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (batch) setSkus(new Set(batch.rows.filter((r) => r.live).map((r) => r.sku))) }, [batch])
  if (!batch) return null
  const toggle = (sku, on) => setSkus((x) => { const n = new Set(x); if (on) n.add(sku); else n.delete(sku); return n })
  const save = async () => {
    setSaving(true)
    try {
      const b = await builderApi.markLive(batch.id, [...skus])
      toast(`${b.batchCode}: ${b.rows.filter((r) => r.live).length} of ${b.rows.length} live.`)
      onSaved?.(b)
      onClose()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setSaving(false)
    }
  }
  const all = skus.size === batch.rows.length
  return (
    <Modal open onClose={onClose} title={`Which sarees of ${batch.batchCode} are live?`} subtitle={`On ${batch.account.label}, after ${batch.marketplace} QC`}
      footer={<>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} Save</button>
      </>}>
      <label className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700">
        <input type="checkbox" className="h-4 w-4" checked={all} onChange={(e) => setSkus(new Set(e.target.checked ? batch.rows.map((r) => r.sku) : []))} /> All passed QC
      </label>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {batch.rows.map((r) => (
          <label key={r.sku} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="h-4 w-4" checked={skus.has(r.sku)} onChange={(e) => toggle(r.sku, e.target.checked)} />
            <span className="truncate">{r.sku}</span>
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">Live sarees stay taken on this account, and Remake leaves them out of the next file. A saree the marketplace refused for good can be left out of the catalogue: More actions, Leave sarees out.</p>
    </Modal>
  )
}

// The result file the seller panel gives back after QC: shows what it found, then saves it.
export function QcResultModal({ batch, onClose, onSaved }) {
  const toast = useToast()
  const [file, setFile] = useState(null)
  const [summary, setSummary] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setFile(null); setSummary(null); setError(null) }, [batch])
  if (!batch) return null
  const read = async (f) => {
    setFile(f); setSummary(null); setError(null)
    if (!f) return
    setBusy(true)
    try {
      setSummary((await builderApi.qcResult(batch.id, f, true)).summary)
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setBusy(false)
    }
  }
  const apply = async () => {
    setBusy(true)
    try {
      const { batch: b, summary: s } = await builderApi.qcResult(batch.id, file, false)
      toast(`${b.batchCode}: ${s.live.length} live, ${s.rejected.length} refused.`)
      onSaved?.(b)
      onClose()
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setBusy(false)
    }
  }
  const changes = summary && summary.live.length + summary.rejected.length
  const panel = SELLER_PANELS[batch.marketplace]
  return (
    <Modal open onClose={onClose} size="lg" title={`QC result for ${batch.batchCode}`} subtitle={`${batch.account.label} · ${batch.rows.length} saree${batch.rows.length === 1 ? '' : 's'}`}
      footer={<>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={apply} disabled={busy || !changes}>{busy && file && summary && <Spinner className="h-4 w-4 text-white" />} Save the result</button>
      </>}>
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-slate-700">
        <li>On <a className="font-medium text-indigo-700 hover:underline" href={panel.url} target="_blank" rel="noreferrer">{panel.name}</a>, open this upload and download its result file
          {batch.marketplace === 'Flipkart' ? ' (the status report: your file with “Catalog QC Status” and “QC Failed Reason” filled in).' : ' (the error file: your file with “ERROR STATUS” and “ERROR MESSAGE” filled in).'}</li>
        <li>Choose it here. Nothing is saved until you press <b>Save the result</b>.</li>
      </ol>
      <input type="file" accept=".xlsx,.xls" className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-indigo-700"
        onChange={(e) => read(e.target.files?.[0] || null)} />
      {busy && !summary && <p className="mt-3 flex items-center gap-2 text-sm text-slate-500"><Spinner className="h-4 w-4" /> Reading the file…</p>}
      {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {summary && (
        <div className="mt-4 space-y-3 text-sm">
          {summary.live.length > 0 && (
            <div className="rounded-lg bg-green-50 p-3 text-green-900">
              <p className="font-medium">Live: {summary.live.length}</p>
              <p className="text-xs">{summary.live.map((x) => x.fsn ? `${x.sku} (${x.fsn})` : x.sku).join(', ')}</p>
            </div>
          )}
          {summary.rejected.length > 0 && (
            <div className="rounded-lg bg-rose-50 p-3 text-rose-900">
              <p className="font-medium">Refused: {summary.rejected.length}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">{summary.rejected.map((x) => <li key={x.sku}><b>{x.sku}</b>: {x.reason || 'no reason given'}</li>)}</ul>
            </div>
          )}
          {summary.newWords?.length > 0 && <NewRefusedWords words={summary.newWords} onAdded={() => setSummary((s) => ({ ...s, newWords: [] }))} />}
          {summary.noResult.length > 0 && <p className="text-xs text-slate-600"><b>No result yet</b> ({summary.noResult.length}), left as they are: {summary.noResult.join(', ')}</p>}
          {summary.alreadyLive.length > 0 && <p className="text-xs text-slate-600"><b>Live already</b>, left live: {summary.alreadyLive.join(', ')}</p>}
          {summary.notInFile.length > 0 && <p className="text-xs text-slate-600"><b>Not in this file</b>: {summary.notInFile.join(', ')}</p>}
          {summary.otherRows > 0 && <p className="text-xs text-amber-700">{summary.otherRows} row{summary.otherRows === 1 ? '' : 's'} in the file belong to other sarees and are ignored.</p>}
          {!changes && <p className="text-amber-700">The file has no live or refused sarees for {batch.batchCode} yet. Try again once QC is done.</p>}
        </div>
      )}
    </Modal>
  )
}

// Fix a saree QC refused: name, prices, photos and its other per-saree details. The SKU can't change.
export function FixRowModal({ batch, sku, onClose, onSaved }) {
  const toast = useToast()
  const row = batch?.rows.find((r) => r.sku === sku)
  const [form, setForm] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (row) setForm({ productName: row.productName || '', price: String(row.price), mrp: String(row.mrp), images: row.images.join('\n'), extra: { ...row.extra } })
    setError(null)
  }, [row])
  if (!batch || !row || !form) return null
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const save = async () => {
    setSaving(true); setError(null)
    try {
      const b = await builderApi.fixRow(batch.id, { sku: row.sku, productName: form.productName, price: form.price, mrp: form.mrp, images: form.images.split(/\s*\n\s*/).map((s) => s.trim()).filter(Boolean), extra: form.extra })
      toast(`${row.sku} saved. Press Retry to make a new file.`)
      onSaved?.(b)
      onClose()
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setSaving(false)
    }
  }
  const long = (k) => /description|keywords?|details|features?/i.test(k)
  return (
    <Modal open onClose={onClose} size="lg" title={`Fix ${row.sku}`} subtitle={row.rejected ? `Refused: ${row.rejected}` : batch.batchCode}
      footer={<>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} Save</button>
      </>}>
      {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {batch.marketplace === 'Meesho' && (
          <label className="sm:col-span-2"><span className="label">Product name</span><input className="input" value={form.productName} onChange={(e) => set({ productName: e.target.value })} /></label>
        )}
        <label><span className="label">Selling price (₹)</span><input className="input" inputMode="decimal" value={form.price} onChange={(e) => set({ price: e.target.value })} /></label>
        <label><span className="label">MRP (₹)</span><input className="input" inputMode="decimal" value={form.mrp} onChange={(e) => set({ mrp: e.target.value })} /></label>
        <label className="sm:col-span-2"><span className="label">Photo links, one per line (the first is the main photo)</span>
          <textarea className="input text-xs" rows={Math.min(8, Math.max(3, row.images.length + 1))} value={form.images} onChange={(e) => set({ images: e.target.value })} /></label>
        {Object.keys(form.extra).sort().map((k) => (
          <label key={k} className={long(k) ? 'sm:col-span-2' : ''}><span className="label">{k}</span>
            {long(k)
              ? <textarea className="input" rows={4} value={form.extra[k]} onChange={(e) => set({ extra: { ...form.extra, [k]: e.target.value } })} />
              : <input className="input" value={form.extra[k]} onChange={(e) => set({ extra: { ...form.extra, [k]: e.target.value } })} />}
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">Details that are the same for every saree (brand, fabric, HSN…) are set on Platform Templates and Saree Categories; Retry uses them as they are now.</p>
    </Modal>
  )
}
