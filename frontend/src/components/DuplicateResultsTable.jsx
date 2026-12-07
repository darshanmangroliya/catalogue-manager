import { Lock } from 'lucide-react'
import Badge from './ui/Badge.jsx'
import MarketplaceTag from './ui/MarketplaceTag.jsx'

const actionLabel = { Block: 'Block upload', Allow: 'Allow upload', Review: 'Needs review' }

// Account-wise duplicate check results. One row per catalogue × seller account.
export default function DuplicateResultsTable({ rows, showCatalogue = false, onReview, empty }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px]">
        <thead className="bg-slate-50">
          <tr>
            {showCatalogue && <th className="th">Catalogue</th>}
            <th className="th">Seller account</th>
            <th className="th">Status</th>
            <th className="th">Matched by</th>
            <th className="th">Action</th>
            <th className="th text-right">Verify</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={showCatalogue ? 6 : 5} className="px-4 py-14 text-center text-sm text-slate-500">{empty}</td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.key} className={`border-t border-slate-100 ${r.action === 'Block' ? 'bg-red-50/30' : ''}`}>
              {showCatalogue && (
                <td className="td">
                  <p className="font-medium text-slate-900">{r.catalogueCode}</p>
                  <p className="max-w-[220px] truncate text-xs text-slate-500">{r.productName}</p>
                  {r.catalogueStatus !== 'Ready' && <p className="text-[11px] text-amber-700">{r.catalogueStatus}: not ready to upload</p>}
                </td>
              )}
              <td className="td">
                <div className="flex items-center gap-2">
                  <MarketplaceTag marketplace={r.marketplace} short />
                  <span className="font-medium text-slate-800">{r.accountLabel}</span>
                </div>
              </td>
              <td className="td">
                <Badge status={r.status} />
                {r.manual && <p className="mt-1 text-[11px] text-slate-500">verified by you</p>}
              </td>
              <td className="td">
                <p className="text-slate-700">{r.matchedBy}</p>
                <p className="max-w-[280px] text-xs text-slate-500">{r.detail}</p>
              </td>
              <td className="td">
                <Badge status={r.action}>
                  {r.action === 'Block' && <Lock className="h-3 w-3" />}
                  {actionLabel[r.action]}
                </Badge>
              </td>
              <td className="td text-right">
                {r.matches.length > 0 ? (
                  <button className={r.status === 'Possible Duplicate' ? 'btn-secondary text-xs' : 'btn-ghost text-xs'} onClick={() => onReview(r)}>
                    {r.status === 'Possible Duplicate' ? 'Review match' : 'View matches'}
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
