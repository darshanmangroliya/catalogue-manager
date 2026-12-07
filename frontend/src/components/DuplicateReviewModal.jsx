import { useState } from 'react'
import { Check, ShieldAlert, Undo2, Image as ImageIcon, Tag, Type } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import Badge from './ui/Badge.jsx'
import Spinner from './ui/Spinner.jsx'
import ProductThumb from './ui/ProductThumb.jsx'
import { duplicatesApi } from '../api/duplicates.js'
import { apiError } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'

const reasonIcon = (r) => (r.includes('photo') ? ImageIcon : r.startsWith('Similar title') ? Type : Tag)

// Shows every possible match for one catalogue in one seller account and lets you verify each:
// "Same product" blocks the upload (and links an imported listing to the catalogue),
// "Different product" allows it. Each answer can be undone.
export default function DuplicateReviewModal({ row, onClose, onChange }) {
  const toast = useToast()
  const [busy, setBusy] = useState(null) // matchKey being saved

  const decide = async (m, decision) => {
    setBusy(m.key)
    try {
      const result = await duplicatesApi.decide({ catalogueId: row.catalogueId, accountId: row.accountId, matchKey: m.key, decision })
      onChange(result)
      toast(decision === 'same' ? `Marked as the same product. Upload to ${row.accountLabel} is blocked.` : 'Marked as a different product.', decision === 'same' ? 'warning' : 'success')
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setBusy(null)
    }
  }
  const undo = async (m) => {
    setBusy(m.key)
    try {
      onChange(await duplicatesApi.undo(m.decisionId))
      toast('Decision undone.')
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal open={!!row} onClose={busy ? undefined : onClose} title="Verify possible duplicates" subtitle={row && `${row.catalogueCode} in ${row.accountLabel}`} size="lg" footer={<button className="btn-secondary" onClick={onClose} disabled={!!busy}>Done</button>}>
      {row && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-500 uppercase">Your catalogue</p>
              <p className="truncate text-sm font-medium text-slate-900">{row.productName}</p>
              <p className="font-mono text-xs text-slate-500">{row.catalogueCode} · SKU {row.sku}</p>
            </div>
            <Badge status={row.status} />
          </div>

          {row.status === 'Already Exists' && !row.manual && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Already listed in this account ({row.matchedBy}). Nothing to verify; the upload stays blocked.
            </div>
          )}

          {row.matches.length === 0 && <p className="text-sm text-slate-500">No possible matches for this account.</p>}

          {row.matches.map((m) => {
            const other = m.catalogue
            const l = m.listing
            return (
              <div key={m.key} className="rounded-xl border border-slate-200 p-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  {m.kind === 'catalogue' ? (
                    <ProductThumb size="lg" src={other?.thumbUrl} />
                  ) : (
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">No photo</div>
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="text-xs font-semibold text-slate-500 uppercase">
                      {m.kind === 'catalogue' ? `Another catalogue listed in ${row.accountLabel}` : `Existing listing in ${row.accountLabel}`}
                    </p>
                    {m.kind === 'catalogue' ? (
                      <>
                        <p className="font-medium text-slate-900">{other?.name}</p>
                        <p className="font-mono text-xs text-slate-500">{other?.catalogueCode} · SKU {other?.sku}</p>
                      </>
                    ) : (
                      <p className="font-medium text-slate-900">{l?.title || <span className="text-slate-400">No title</span>}</p>
                    )}
                    {l && (
                      <p className="font-mono text-xs text-slate-500">
                        Seller SKU {l.sellerSku}
                        {l.listingId && ` · Listing ${l.listingId}`} · {l.status}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.reasons.map((r) => {
                        const Icon = reasonIcon(r)
                        return (
                          <span key={r} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 ring-1 ring-amber-200">
                            <Icon className="h-3 w-3" /> {r}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                  {busy === m.key && <Spinner className="h-4 w-4 text-slate-400" />}
                  {m.decision ? (
                    <>
                      <span className={`text-xs font-medium ${m.decision === 'same' ? 'text-red-700' : 'text-green-700'}`}>
                        You said: {m.decision === 'same' ? 'same product' : 'different product'}
                      </span>
                      <button className="btn-ghost text-xs" disabled={!!busy} onClick={() => undo(m)}>
                        <Undo2 className="h-3.5 w-3.5" /> Undo
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="btn-danger text-xs" disabled={!!busy} onClick={() => decide(m, 'same')}>
                        Same product, block
                      </button>
                      <button className="btn-primary text-xs" disabled={!!busy} onClick={() => decide(m, 'different')}>
                        <Check className="h-3.5 w-3.5" /> Different product, allow
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
          <p className="text-xs text-slate-500">
            Similar photos, titles or SKUs are only a warning. The upload is blocked automatically only when the SKU, a linked listing or your own answer proves it is already in this account.
          </p>
        </div>
      )}
    </Modal>
  )
}
