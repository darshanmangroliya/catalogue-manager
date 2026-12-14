import { useEffect, useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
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
      <p className="mt-3 text-xs text-slate-500">Live sarees stay taken on this account, and Remake leaves them out of the next file. A saree the marketplace refused for good can be left out of the catalogue on New Catalogue.</p>
    </Modal>
  )
}
