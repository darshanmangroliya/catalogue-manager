import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Package, PackageX, Layers, Store, CheckCircle2, XCircle, Clock, Copy, Plus, UploadCloud, RotateCcw, Filter, History as HistoryIcon } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import StatCard from '../components/ui/StatCard.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { productsApi } from '../api/products.js'
import { cataloguesApi } from '../api/catalogues.js'
import { listingsApi } from '../api/listings.js'
import { apiError } from '../api/client.js'
import { builderApi } from '../api/templates.js'
import { EVENT_LABELS } from './UploadHistory.jsx'

const emptyFilters = { marketplace: '', account: '' }

// Real numbers from your database. Listing counts include listings you imported or added on the
// Existing Listings page; upload activity comes from the files made on New Catalogue (Upload History).
export default function Dashboard() {
  const { accounts } = useApp()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [f, setF] = useState(emptyFilters)
  const [uploads, setUploads] = useState(null)

  useEffect(() => {
    let live = true
    Promise.all([productsApi.list({ limit: 1 }), productsApi.list({ limit: 1, listed: 'no' }), cataloguesApi.list({ limit: 1 }), listingsApi.summary()])
      .then(([p, notListed, c, summary]) => live && setData({ products: p.total, notListed: notListed.total, counts: c.counts, summary }))
      .catch((err) => live && setError(apiError(err).message))
    return () => { live = false }
  }, [])
  useEffect(() => {
    let live = true
    builderApi.uploads({ limit: 1, account: f.account, marketplace: f.account ? '' : f.marketplace }).then((u) => live && setUploads(u)).catch(() => {})
    return () => { live = false }
  }, [f])

  const inFilter = (accountId) => {
    if (f.account) return accountId === f.account
    if (f.marketplace) return accounts.find((a) => a.id === accountId)?.marketplace === f.marketplace
    return true
  }
  const listings = (data?.summary || []).filter((r) => inFilter(r.accountId))
  const count = (...statuses) => listings.filter((r) => statuses.includes(r.status)).reduce((n, r) => n + r.count, 0)
  const filtersOn = Object.values(f).some(Boolean)

  const stats = data && [
    { label: 'Products', value: data.products, icon: Package, tone: 'indigo', to: '/products' },
    { label: 'Products not listed yet', value: data.notListed, icon: PackageX, tone: 'amber', to: '/products?listed=no', hint: 'Not live in any account' },
    { label: 'Catalogues', value: data.counts.All ?? 0, icon: Layers, tone: 'plum', to: '/products', hint: `${data.counts.Ready ?? 0} ready · ${data.counts.Draft ?? 0} drafts` },
    { label: 'Seller accounts', value: accounts.length, icon: Store, tone: 'plum', to: '/accounts', hint: `${accounts.filter((a) => a.status === 'active').length} active` },
    { label: 'Live listings', value: count('Uploaded'), icon: CheckCircle2, tone: 'green', to: '/listings', hint: 'Uploaded or imported' },
    { label: 'Failed or rejected', value: count('Failed', 'Rejected'), icon: XCircle, tone: 'red', to: '/listings' },
    { label: 'Pending', value: count('Pending', 'Processing'), icon: Clock, tone: 'amber', to: '/listings', hint: 'Waiting for the marketplace' },
    { label: 'Marked duplicate', value: count('Duplicate'), icon: Copy, tone: 'amber', to: '/duplicates', hint: 'Run a check to see per account' },
  ]

  const perAccount = accounts
    .filter((a) => inFilter(a.id))
    .map((a) => ({ ...a, live: (data?.summary || []).filter((r) => r.accountId === a.id && r.status === 'Uploaded').reduce((n, r) => n + r.count, 0) }))
  const maxLive = Math.max(1, ...perAccount.map((a) => a.live))
  const attention = accounts
    .filter((a) => inFilter(a.id))
    .map((a) => ({ ...a, bad: (data?.summary || []).filter((r) => r.accountId === a.id && ['Failed', 'Rejected'].includes(r.status)).reduce((n, r) => n + r.count, 0) }))
    .filter((a) => a.bad > 0)

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Overview of all your Flipkart and Meesho seller accounts"
        actions={
          <>
            <Link to="/bulk-upload" className="btn-secondary"><UploadCloud className="h-4 w-4" /> Bulk upload</Link>
            <Link to="/new-catalogue" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>
          </>
        }
      />

      <div className="card mb-6 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-700">
          <Filter className="h-4 w-4" /> Filter listing numbers
          {filtersOn && (
            <button className="ml-auto flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline" onClick={() => setF(emptyFilters)}>
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={f.marketplace} onChange={(v) => setF({ marketplace: v, account: '' })} options={['Flipkart', 'Meesho']} placeholder="All marketplaces" isClearable />
          <Select
            value={f.account}
            onChange={(v) => setF({ ...f, account: v })}
            options={accounts.filter((a) => !f.marketplace || a.marketplace === f.marketplace).map((a) => ({ value: a.id, label: a.label }))}
            placeholder="All seller accounts"
            isClearable
          />
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats
          ? stats.map((s) => <StatCard key={s.label} {...s} onClick={() => navigate(s.to)} />)
          : Array.from({ length: 8 }, (_, i) => <div key={i} className="card h-[134px] animate-pulse bg-slate-100" />)}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="card overflow-hidden xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 className="text-base font-semibold text-slate-900">Recent upload activity</h2>
            <Link to="/history" className="text-sm font-medium text-indigo-700 hover:underline">Upload History</Link>
          </div>
          {uploads && (
            <div className="grid grid-cols-2 gap-px border-b border-slate-200 bg-slate-200 sm:grid-cols-4">
              {['Not uploaded', 'Waiting for QC', 'Needs fixing', 'Live'].map((s) => (
                <Link key={s} to="/history" className="bg-white px-4 py-3 hover:bg-slate-50">
                  <p className="text-xl font-semibold text-slate-900 tabular-nums">{uploads.counts[s] ?? 0}</p>
                  <p className="text-xs text-slate-500">{s === 'Not uploaded' ? 'Files not uploaded' : s === 'Waiting for QC' ? 'Files waiting for QC' : s === 'Needs fixing' ? 'Files with refused sarees' : 'Files fully live'}</p>
                </Link>
              ))}
            </div>
          )}
          {!uploads || uploads.activity.length === 0 ? (
            <EmptyState icon={HistoryIcon} title="No uploads yet" message="Files you make on New Catalogue, and their uploads and QC results, show here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {uploads.activity.map((e, i) => (
                <li key={`${e.batchId}-${e.at}-${i}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <MarketplaceTag marketplace={e.marketplace} short />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-slate-800"><span className="font-medium">{e.batchCode}</span> · {e.account} · {EVENT_LABELS[e.type] || e.type}{e.text ? `: ${e.text}` : ''}</p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">{new Date(e.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-6">
          <div className="card p-4">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Live listings by account</h2>
            {perAccount.length === 0 && (
              <p className="text-sm text-slate-500">No seller accounts yet. <Link to="/accounts" className="font-medium text-indigo-700 hover:underline">Add one</Link>.</p>
            )}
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
                    <div className={`h-2 rounded-full ${a.marketplace === 'Flipkart' ? 'bg-blue-500' : 'bg-fuchsia-500'}`} style={{ width: `${(a.live / maxLive) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Needs attention</h2>
            {attention.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing needs attention.</p>
            ) : (
              <ul className="space-y-2">
                {attention.map((a) => (
                  <li key={a.id} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><MarketplaceTag marketplace={a.marketplace} short />{a.label}</span>
                    <Link to={`/listings?account=${a.id}`} className="text-red-700 hover:underline">{a.bad} failed / rejected</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
