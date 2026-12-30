import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, UploadCloud } from 'lucide-react'
import Badge from '../ui/Badge.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Spinner from '../ui/Spinner.jsx'
import { MarkUploadedModal } from '../upload/UploadDialogs.jsx'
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

const SHOWN = 5

/**
 * The newest files made on New Catalogue, to download or record as uploaded without leaving the page. All of them, with
 * every action (QC result, remake, live sarees, delete), are on the Catalogues page.
 */
export default function BatchList({ batches, setBatches }) {
  const [uploading, setUploading] = useState(null)
  if (!batches.length) return null
  return (
    <section className="mx-auto mt-10 max-w-6xl" aria-label="Made recently">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Made recently</h2>
        <Link to="/catalogues" className="text-sm font-semibold text-indigo-700 hover:underline">All {batches.length > SHOWN ? `${batches.length} ` : ''}catalogues</Link>
      </div>
      <ul className="card divide-y divide-slate-100">
        {batches.slice(0, SHOWN).map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
            <div className="min-w-0 flex-1 basis-60">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <Link to={`/catalogues?q=${b.batchCode}`} className="font-semibold text-slate-900 hover:underline">{b.batchCode}</Link>
                <MarketplaceTag marketplace={b.marketplace} /> <span className="text-slate-700">{b.account.label}</span>
              </p>
              <p className="truncate text-xs text-slate-500">{b.rows.length} saree{b.rows.length === 1 ? '' : 's'}: {b.rows.map((r) => r.sku).join(', ')}</p>
            </div>
            <div className="flex items-center gap-2 max-sm:w-full">
              {b.uploadStatus && <Badge status={b.uploadStatus} />}
              <span className="flex-1 sm:hidden" />
              {b.uploadStatus === 'Not uploaded' && <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setUploading(b)} title="Upload this file on the seller panel, then record it here"><UploadCloud className="h-4 w-4" /> Upload</button>}
              <a className="btn-icon" href={builderApi.batchFileUrl(b.id)} aria-label={`Download ${b.batchCode}`} title="Download the file"><Download className="h-4 w-4" /></a>
            </div>
          </li>
        ))}
      </ul>
      <MarkUploadedModal batch={uploading} onClose={() => setUploading(null)} onSaved={(nb) => setBatches((bs) => bs.map((x) => (x.id === nb.id ? nb : x)))} />
    </section>
  )
}
