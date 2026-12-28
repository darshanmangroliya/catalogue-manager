import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, RefreshCw, Trash2, UploadCloud } from 'lucide-react'
import Badge from '../ui/Badge.jsx'
import ConfirmDialog from '../ui/ConfirmDialog.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Spinner from '../ui/Spinner.jsx'
import { MarkUploadedModal } from '../upload/UploadDialogs.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { apiError } from '../../api/client.js'
import { builderApi } from '../../api/templates.js'

/**
 * When a file made again needs something first: a field the new template asks for (typed once for every saree),
 * or photo listings the marketplace may refuse as the same product (leave them out, or make it anyway).
 *   ask: { id, fields, values } | null, warn: { id, warnings, body } | null, remake(batch, body)
 */
export function RemakePrompts({ batch: b, ask, setAsk, warn, setWarn, remaking, remake }) {
  return (
    <>
      {warn?.id === b.id && (
        <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          <p className="font-medium">Not remade yet: {warn.warnings.length} photo listing{warn.warnings.length === 1 ? '' : 's'} may be refused as the same product{b.marketplace === 'Flipkart' ? ' (and fail the whole colour group)' : ''}.</p>
          <ul className="my-1 list-disc pl-5">{warn.warnings.map((w) => <li key={w.sku}>{w.message}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary px-3 py-1.5" disabled={remaking !== null}
              onClick={() => remake(b, { ...warn.body, leaveOut: warn.warnings.map((w) => w.sku) })}>
              Leave out {warn.warnings.map((w) => w.sku).join(', ')} and remake
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5" disabled={remaking !== null} onClick={() => remake(b, { ...warn.body, acceptWarnings: true })}>Remake anyway</button>
            <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setWarn(null)}>Cancel</button>
          </div>
          <p className="mt-1 text-amber-800">Leaving out removes {warn.warnings.length === 1 ? 'that saree' : 'those sarees'} from this catalogue and frees {warn.warnings.length === 1 ? 'its SKU' : 'their SKUs'} on {b.account.label}.</p>
        </div>
      )}
      {ask?.id === b.id && (
        <form className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"
          onSubmit={(e) => { e.preventDefault(); remake(b, { fill: ask.values }) }}>
          <p className="w-full">The new {b.marketplace} template asks for this, and these sarees don't have it yet. Type it once for all {b.rows.length}:</p>
          {ask.fields.map((f) => (
            <label key={f} className="flex flex-col gap-1">
              <span className="font-medium">{f}</span>
              <input className="input w-40" inputMode="decimal" required autoFocus placeholder="e.g. 22" value={ask.values[f]}
                onChange={(e) => setAsk((x) => ({ ...x, values: { ...x.values, [f]: e.target.value } }))} />
            </label>
          ))}
          <button className="btn-primary px-3 py-2" disabled={remaking !== null}>{remaking === b.id && <Spinner className="h-4 w-4 text-white" />} Remake</button>
          <button type="button" className="btn-ghost px-2 py-2" onClick={() => setAsk(null)}>Cancel</button>
        </form>
      )}
    </>
  )
}

/**
 * "Catalogues made here": every file New Catalogue made, with Download, Upload (record it), Remake, Live and Delete.
 * Unchanged from the one-page screen; it sits under the wizard.
 */
export default function BatchList({ batches, setBatches, loadBatches, remaking, remake, ask, setAsk, warn, setWarn }) {
  const toast = useToast()
  // Sarees of a catalogue already live on its account: ticked here, Remake leaves them out of the file.
  const [liveEdit, setLiveEdit] = useState(null) // { id, skus: Set }
  const [uploadingBatch, setUploadingBatch] = useState(null)
  const [removing, setRemoving] = useState(null)

  const saveLive = async (b) => {
    try {
      const nb = await builderApi.markLive(b.id, [...liveEdit.skus])
      setLiveEdit(null)
      const n = nb.rows.filter((r) => r.live).length
      toast(n ? `${n} saree${n === 1 ? ' is' : 's are'} marked live on ${nb.account.label}. Remake leaves ${n === 1 ? 'it' : 'them'} out of the file.` : 'No sarees are marked live.')
      loadBatches()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
    }
  }

  // A saree the platform refused for good (e.g. Flipkart: "matches an existing product of yours"): out of the
  // catalogue, so the next Remake doesn't send it again and fail its colour group.
  const leaveOutTicked = async (b) => {
    try {
      const nb = await builderApi.leaveOut(b.id, [...liveEdit.skus])
      setLiveEdit(null)
      toast(`${b.rows.length - nb.rows.length} saree${b.rows.length - nb.rows.length === 1 ? '' : 's'} taken out of ${nb.batchCode}. Its SKU is free on ${nb.account.label}.`)
      loadBatches()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not changed')
    }
  }

  const removeBatch = async () => {
    try {
      await builderApi.removeBatch(removing.id)
      toast(`${removing.batchCode} deleted. Its SKUs can be used again.`)
      loadBatches()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
    } finally {
      setRemoving(null)
    }
  }

  if (!batches.length) return null
  return (
    <div className="mt-12">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Catalogues made here</h2>
          <p className="text-sm text-slate-500">Every file made on this page. To work on one again, pick <b>Existing catalogue</b> in step 2.</p>
        </div>
        <Link to="/history" className="text-sm font-medium text-indigo-700 hover:underline">Track uploads on Upload History</Link>
      </div>
      <div className="card divide-y divide-slate-100">
        {batches.map((b) => (
          <div key={b.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800">{b.batchCode} · <MarketplaceTag marketplace={b.marketplace} short /> {b.account.label} · {b.category.name} {b.uploadStatus && <Badge status={b.uploadStatus} className="ml-1" />}</p>
              <p className="truncate text-xs text-slate-500">{b.rows.length} saree{b.rows.length === 1 ? '' : 's'}: {b.rows.map((r) => r.sku).join(', ')} · {new Date(b.createdAt).toLocaleString()}</p>
              {b.rows.some((r) => r.live) && (
                <p className="truncate text-xs text-emerald-700">Live already ({b.rows.filter((r) => r.live).length}): {b.rows.filter((r) => r.live).map((r) => r.sku).join(', ')}. Remake leaves these out.</p>
              )}
              {liveEdit?.id === b.id && (
                <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-slate-700">
                  <p className="mb-1.5 font-medium">Tick sarees, then: <b>Save as live</b> for those already live on {b.account.label} (they passed QC; Remake leaves them out), or <b>Leave ticked out</b> for one the platform refused for good (it leaves this catalogue).</p>
                  <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                    {b.rows.map((r) => (
                      <label key={r.sku} className="flex cursor-pointer items-center gap-2">
                        <input type="checkbox" className="h-4 w-4" checked={liveEdit.skus.has(r.sku)}
                          onChange={(e) => setLiveEdit((x) => { const skus = new Set(x.skus); if (e.target.checked) skus.add(r.sku); else skus.delete(r.sku); return { ...x, skus } })} />
                        <span className="truncate">{r.sku}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="btn-primary px-3 py-1.5" onClick={() => saveLive(b)}>Save as live</button>
                    <button type="button" className="btn-secondary px-3 py-1.5 text-red-700" disabled={!liveEdit.skus.size || liveEdit.skus.size === b.rows.length} onClick={() => leaveOutTicked(b)}
                      title="For a saree the platform refused (e.g. Flipkart: matches an existing product of yours). It is taken out of this catalogue and its SKU is freed.">
                      Leave ticked out of this catalogue
                    </button>
                    <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setLiveEdit(null)}>Cancel</button>
                  </div>
                </div>
              )}
              {b.downloadName && b.downloadName !== b.fileName && (
                <p className="truncate text-xs text-slate-500">Downloads as <span className="font-medium">{b.downloadName}</span>. Upload it to Flipkart under this exact name.</p>
              )}
              <RemakePrompts batch={b} ask={ask} setAsk={setAsk} warn={warn} setWarn={setWarn} remaking={remaking} remake={remake} />
            </div>
            <div className="flex flex-wrap gap-2">
              <a className="btn-secondary px-2.5" href={builderApi.batchFileUrl(b.id)}><Download className="h-4 w-4" /> File</a>
              {b.uploadStatus === 'Not uploaded' && (
                <button className="btn-secondary px-2.5" onClick={() => setUploadingBatch(b)} title="Upload this file on the seller panel, then record it here">
                  <UploadCloud className="h-4 w-4" /> Upload
                </button>
              )}
              <button className="btn-secondary px-2.5" onClick={() => remake(b)} disabled={remaking !== null}
                title="Makes this file again from its saved sarees, with the account's current template (e.g. after Flipkart says “Feed is already present” and you upload a new template)">
                {remaking === b.id ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Remake
              </button>
              <button className="btn-secondary px-2.5" onClick={() => setLiveEdit(liveEdit?.id === b.id ? null : { id: b.id, skus: new Set(b.rows.filter((r) => r.live).map((r) => r.sku)) })}
                title="Tick the sarees of this file that are already live on the account">
                <CheckCircle2 className="h-4 w-4" /> Live
              </button>
              <button className="btn-ghost px-2 text-red-600 hover:bg-red-50" onClick={() => setRemoving(b)} aria-label={`Delete ${b.batchCode}`}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog open={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={removeBatch} danger title="Delete this catalogue?" confirmLabel="Delete"
        message={`Only do this if ${removing?.batchCode} was NOT uploaded (for example the marketplace rejected the file). Its SKUs become free to use again.`} />
      <MarkUploadedModal batch={uploadingBatch} onClose={() => setUploadingBatch(null)} onSaved={(nb) => setBatches((bs) => bs.map((x) => (x.id === nb.id ? nb : x)))} />
    </div>
  )
}
