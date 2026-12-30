import { useEffect, useState } from 'react'
import Modal from '../ui/Modal.jsx'
import Spinner from '../ui/Spinner.jsx'
import { builderApi } from '../../api/templates.js'
import { apiError } from '../../api/client.js'
import { useToast } from '../../context/ToastContext.jsx'

// Sarees the marketplace refused for good (e.g. Flipkart: "matches an existing product of yours"): out of the catalogue,
// so the next Remake doesn't send them again and fail their colour group.
export default function LeaveOutModal({ batch: b, onClose, onSaved }) {
  const toast = useToast()
  const [skus, setSkus] = useState(new Set())
  const [saving, setSaving] = useState(false)
  useEffect(() => setSkus(new Set()), [b])
  if (!b) return null
  const save = async () => {
    setSaving(true)
    try {
      const nb = await builderApi.leaveOut(b.id, [...skus])
      const n = b.rows.length - nb.rows.length
      toast(`${n} saree${n === 1 ? '' : 's'} taken out of ${nb.batchCode}. ${n === 1 ? 'Its SKU is' : 'Their SKUs are'} free on ${nb.account.label}.`)
      onSaved()
      onClose()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not changed')
    } finally {
      setSaving(false)
    }
  }
  const all = skus.size === b.rows.length
  return (
    <Modal open onClose={onClose} title={`Leave sarees out of ${b.batchCode}`} subtitle={`On ${b.account.label}`}
      footer={<>
        <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-danger" disabled={!skus.size || all || saving} onClick={save}>{saving && <Spinner className="h-4 w-4 text-white" />} Leave out {skus.size || ''}</button>
      </>}>
      <p className="mb-3 text-sm text-slate-600">Tick the sarees {b.marketplace} refused for good. They leave this catalogue, Remake no longer sends them, and their SKUs are free on this account again.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {b.rows.map((r) => (
          <label key={r.sku} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={skus.has(r.sku)} onChange={(e) => setSkus((x) => { const n = new Set(x); if (e.target.checked) n.add(r.sku); else n.delete(r.sku); return n })} />
            <span className="truncate">{r.sku}</span>
          </label>
        ))}
      </div>
      {all && <p className="mt-3 text-sm text-red-700">That would leave nothing in this catalogue. Delete the catalogue instead.</p>}
    </Modal>
  )
}
