import { Download, LogOut, Pencil } from 'lucide-react'
import Badge from '../ui/Badge.jsx'
import Drawer from '../ui/Drawer.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import ProductThumb from '../ui/ProductThumb.jsx'
import { builderApi } from '../../api/templates.js'
import { formatINR } from '../../utils/format.js'
import { EVENT_LABELS, isRefused, sarees, stateOf, when } from './status.js'

// Everything about one made file: its sarees with their QC result, and what happened to it. `actions` are the row's own.
export default function CatalogueDetails({ batch: b, onClose, onDownload, onFix, onRelease, actions }) {
  if (!b) return null
  const s = stateOf(b)
  return (
    <Drawer open onClose={onClose} title={b.batchCode}
      subtitle={<span className="flex flex-wrap items-center gap-2"><MarketplaceTag marketplace={b.marketplace} /> {b.account.label} <Badge status={b.uploadStatus} /></span>}
      footer={<>
        {actions}
        <a className="btn-secondary" href={builderApi.batchFileUrl(b.id)} onClick={onDownload}><Download className="h-4 w-4" /> Download file</a>
      </>}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
        {[
          ['Category', b.category?.name],
          ['Made', when(b.createdAt)],
          ['Uploaded', b.uploadedAt ? when(b.uploadedAt) : 'Not yet'],
          b.requestId && ['Reference', b.requestId],
        ].filter(Boolean).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="break-words text-slate-900">{v}</dd></div>)}
      </dl>
      {b.downloadName && b.downloadName !== b.fileName && (
        <p className="mt-3 text-xs text-slate-500">Downloads as <span className="font-medium break-all">{b.downloadName}</span>. Upload it to Flipkart under this exact name.</p>
      )}

      <h3 className="mt-6 mb-1 text-sm font-semibold text-slate-900">{sarees(s.total)}{s.live > 0 && `, ${s.live} live`}{s.refused > 0 && `, ${s.refused} refused`}</h3>
      <ul className="divide-y divide-slate-100">
        {b.rows.map((r) => {
          const refused = isRefused(r)
          return (
            <li key={r.sku} className="flex gap-3 py-2.5">
              <ProductThumb size="sm" src={r.images?.[0]} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium break-words text-slate-900">{r.sku}</p>
                <p className="text-xs text-slate-500">{[r.productName, r.price && formatINR(r.price)].filter(Boolean).join(', ')}</p>
                {refused && <p className="mt-1 text-xs font-medium text-red-700">{r.rejected || 'No reason given in the result file.'}</p>}
                {refused && (
                  <div className="mt-1.5 flex gap-2">
                    <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => onFix(r.sku)}><Pencil className="h-3.5 w-3.5" /> Fix</button>
                    {b.rows.length > 1 && (
                      <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => onRelease(r.sku)} title="Take only this saree out of the catalogue, to fix and list it later"><LogOut className="h-3.5 w-3.5" /> Release</button>
                    )}
                  </div>
                )}
              </div>
              <Badge className="self-start" status={r.live ? 'Live' : refused ? 'Rejected' : b.uploadedAt ? 'Waiting for QC' : 'Not uploaded'}>{refused ? 'Refused' : undefined}</Badge>
            </li>
          )
        })}
      </ul>

      <h3 className="mt-6 mb-2 text-sm font-semibold text-slate-900">History</h3>
      <ol className="space-y-2.5 border-l border-slate-200 pl-4 text-sm">
        {[...(b.events || [])].reverse().map((e, i) => (
          <li key={`${e.at}-${i}`}>
            <span className="font-medium text-slate-800">{EVENT_LABELS[e.type] || e.type}</span>
            {e.text && <span className="text-slate-600">: {e.text}</span>}
            <span className="block text-xs text-slate-500">{when(e.at)}</span>
          </li>
        ))}
      </ol>
    </Drawer>
  )
}
