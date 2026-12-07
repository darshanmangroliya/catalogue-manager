import { Link } from 'react-router-dom'
import { Ban, CheckCircle2, Image as ImageIcon, Tag, AlertTriangle } from 'lucide-react'
import MarketplaceTag from './ui/MarketplaceTag.jsx'

// Red or green banner on top of the results: the warning when anything is blocked.
export function DuplicateSummary({ rows }) {
  const blocked = rows.filter((r) => r.action === 'Block')
  const accounts = new Set(rows.map((r) => r.accountId)).size
  if (!rows.length) return null
  if (!blocked.length) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-green-900">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">No duplicates found</p>
          <p className="text-sm">Nothing with the same SKU or the same photo exists in the {accounts} account{accounts === 1 ? '' : 's'} checked.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
      <Ban className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">
          {blocked.length} upload{blocked.length === 1 ? '' : 's'} blocked: already exist{blocked.length === 1 ? 's' : ''} in the account
        </p>
        <p className="text-sm">These will not be uploaded: {blocked.slice(0, 6).map((r) => `${r.catalogueCode} → ${r.accountLabel}`).join(', ')}{blocked.length > 6 ? ` and ${blocked.length - 6} more` : ''}.</p>
      </div>
    </div>
  )
}

// Results of a duplicate check, one card per catalogue with one line per seller account.
export default function DuplicateResultsTable({ rows }) {
  const byCatalogue = [...Map.groupBy(rows, (r) => r.catalogueId).values()]
  return (
    <div className="space-y-4">
      {byCatalogue.map((list) => {
        const c = list[0]
        const blocked = list.filter((r) => r.action === 'Block').length
        return (
          <div key={c.catalogueId} className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{c.productName}</p>
                <p className="font-mono text-xs text-slate-500">
                  {c.catalogueCode} · SKU {c.sku}
                  {c.catalogueStatus !== 'Ready' && <span className="ml-2 font-sans text-amber-700">{c.catalogueStatus}: finish it before uploading</span>}
                </p>
              </div>
              <span className={`text-sm font-medium ${blocked ? 'text-red-700' : 'text-green-700'}`}>
                {blocked ? `Blocked in ${blocked} of ${list.length}` : `New in all ${list.length}`}
              </span>
            </div>
            <ul className="divide-y divide-slate-100">
              {list.map((r) => (
                <li key={r.key} className={`flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4 ${r.action === 'Block' ? 'bg-red-50/40' : ''}`}>
                  <div className="flex w-56 shrink-0 items-center gap-2">
                    <MarketplaceTag marketplace={r.marketplace} short />
                    <span className="text-sm font-medium text-slate-800">{r.accountLabel}</span>
                  </div>
                  <div className="w-40 shrink-0">
                    {r.action === 'Block' ? (
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700"><Ban className="h-4 w-4" /> Already exists</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-700"><CheckCircle2 className="h-4 w-4" /> New</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-sm text-slate-600">
                    {r.reasons.length > 0 ? (
                      <ul className="space-y-0.5">
                        {r.reasons.map((x) => (
                          <li key={x.text} className="flex items-start gap-1.5">
                            {x.type === 'photo' ? <ImageIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" /> : <Tag className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />}
                            {x.text}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>{r.detail}</p>
                    )}
                    {r.accountListings === 0 && (
                      <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-700">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Nothing recorded for this account yet, so there was nothing to compare against.{' '}
                          <Link to={`/listings?account=${r.accountId}`} className="underline">Import its CSV</Link>
                        </span>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
