import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Package, Layers, Store, CheckCircle2, XCircle, Clock, Copy, Plus, UploadCloud, ArrowRight, RotateCcw, Filter,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import StatCard from '../components/ui/StatCard.jsx'
import Badge, { ALL_STATUSES } from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import useFakeLoading from '../utils/useFakeLoading.js'
import { formatDateTime } from '../utils/format.js'

const emptyFilters = { marketplace: '', account: '', sku: '', status: '', from: '', to: '' }

export default function Dashboard() {
  const { products, catalogues, accounts, history, productById, accountById, catalogueById } = useApp()
  const navigate = useNavigate()
  const loading = useFakeLoading()
  const [f, setF] = useState(emptyFilters)

  const rows = useMemo(
    () =>
      history
        .map((h) => {
          const cat = catalogueById(h.catalogueId)
          return { ...h, account: accountById(h.accountId), product: cat ? productById(cat.productId) : null }
        })
        .filter((h) => h.account && h.product)
        .filter((h) => !f.marketplace || h.account.marketplace === f.marketplace)
        .filter((h) => !f.account || h.accountId === f.account)
        .filter((h) => !f.status || h.status === f.status)
        .filter((h) => !f.sku || h.product.sku.toLowerCase().includes(f.sku.toLowerCase()))
        .filter((h) => !f.from || h.date.slice(0, 10) >= f.from)
        .filter((h) => !f.to || h.date.slice(0, 10) <= f.to),
    [history, f, accountById, productById, catalogueById],
  )

  const count = (...s) => rows.filter((r) => s.includes(r.status)).length
  const filtersOn = Object.values(f).some(Boolean)

  const stats = [
    { label: 'Total Products', value: products.length, icon: Package, tone: 'indigo', to: '/products' },
    { label: 'Total Catalogues', value: catalogues.length, icon: Layers, tone: 'sky', to: '/catalogues' },
    { label: 'Seller Accounts', value: accounts.length, icon: Store, tone: 'violet', to: '/accounts', hint: `${accounts.filter((a) => a.status === 'active').length} active` },
    { label: 'Successfully Uploaded', value: count('Uploaded'), icon: CheckCircle2, tone: 'green', to: '/history?status=Uploaded' },
    { label: 'Failed Uploads', value: count('Failed', 'Rejected'), icon: XCircle, tone: 'red', to: '/history?status=Failed', hint: 'Failed + rejected' },
    { label: 'Pending Uploads', value: count('Pending', 'Processing'), icon: Clock, tone: 'yellow', to: '/history?status=Pending', hint: 'Waiting for confirmation' },
    { label: 'Duplicate Catalogues', value: count('Duplicate') + catalogues.reduce((n, c) => n + (c.possibleMatches?.length || 0), 0), icon: Copy, tone: 'amber', to: '/duplicates', hint: 'Blocked or need review' },
  ]

  const perAccount = accounts.map((a) => {
    const live = catalogues.filter((c) => c.listings.some((l) => l.accountId === a.id && l.status === 'Uploaded')).length
    return { ...a, live }
  })
  const maxLive = Math.max(1, ...perAccount.map((a) => a.live))

  const attention = history.filter((h) => ['Failed', 'Rejected', 'Duplicate'].includes(h.status)).slice(0, 4)

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Overview of all your Flipkart and Meesho seller accounts"
        actions={
          <>
            <Link to="/bulk-upload" className="btn-secondary"><UploadCloud className="h-4 w-4" /> Bulk upload</Link>
            <Link to="/catalogues/new" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>
          </>
        }
      />

      <div className="card mb-6 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-700">
          <Filter className="h-4 w-4" /> Filters
          {filtersOn && (
            <button className="ml-auto flex items-center gap-1 text-xs text-indigo-600 hover:underline" onClick={() => setF(emptyFilters)}>
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Select value={f.marketplace} onChange={(v) => setF({ ...f, marketplace: v, account: '' })} options={['Flipkart', 'Meesho']} placeholder="All marketplaces" isClearable />
          <Select
            value={f.account}
            onChange={(v) => setF({ ...f, account: v })}
            options={accounts.filter((a) => !f.marketplace || a.marketplace === f.marketplace).map((a) => ({ value: a.id, label: a.label }))}
            placeholder="All seller accounts"
            isClearable
          />
          <input className="input" placeholder="SKU contains…" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
          <Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={ALL_STATUSES} placeholder="All statuses" isClearable />
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} title="From date" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} title="To date" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) =>
          loading ? (
            <div key={s.label} className="card h-[86px] animate-pulse bg-slate-100" />
          ) : (
            <StatCard key={s.label} {...s} onClick={() => navigate(s.to)} />
          ),
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="card overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="font-semibold text-slate-900">Recent upload activity</h2>
            <Link to="/history" className="flex items-center gap-1 text-sm font-medium text-indigo-600 hover:underline">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Catalogue</th>
                  <th className="th">Account</th>
                  <th className="th">Status</th>
                  <th className="th">Date</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <SkeletonRows rows={6} cols={4} />
                ) : rows.length === 0 ? (
                  <tr><td colSpan={4}><EmptyState title="No activity matches these filters" /></td></tr>
                ) : (
                  rows.slice(0, 8).map((r) => (
                    <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ProductThumb product={r.product} size="sm" />
                          <div className="min-w-0">
                            <p className="max-w-[260px] truncate font-medium text-slate-900">{r.product.name}</p>
                            <p className="text-xs text-slate-500">{r.catalogueId} · {r.product.sku}</p>
                          </div>
                        </div>
                      </td>
                      <td className="td">
                        <div className="flex flex-col items-start gap-1">
                          <MarketplaceTag marketplace={r.account.marketplace} />
                          <span className="text-xs text-slate-500">{r.account.label}</span>
                        </div>
                      </td>
                      <td className="td"><Badge status={r.status} /></td>
                      <td className="td whitespace-nowrap text-slate-500">{formatDateTime(r.date)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-4">
            <h2 className="mb-3 font-semibold text-slate-900">Live catalogues by account</h2>
            <div className="space-y-3">
              {perAccount.map((a) => (
                <div key={a.id}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <MarketplaceTag marketplace={a.marketplace} short />
                      <span className={a.status === 'active' ? 'text-slate-700' : 'text-slate-400'}>{a.label}</span>
                    </span>
                    <span className="font-medium text-slate-900 tabular-nums">{a.live}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100">
                    <div
                      className={`h-2 rounded-full ${a.marketplace === 'Flipkart' ? 'bg-blue-500' : 'bg-fuchsia-500'}`}
                      style={{ width: `${(a.live / maxLive) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <h2 className="mb-3 font-semibold text-slate-900">Needs attention</h2>
            <ul className="space-y-3">
              {attention.map((h) => (
                <li key={h.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{h.catalogueId} · {accountById(h.accountId)?.label}</p>
                    <p className="line-clamp-2 text-xs text-slate-500">{h.error}</p>
                  </div>
                  <Badge status={h.status} />
                </li>
              ))}
            </ul>
            <Link to="/history" className="btn-secondary mt-4 w-full">Open upload history</Link>
          </div>
        </div>
      </div>
    </>
  )
}
