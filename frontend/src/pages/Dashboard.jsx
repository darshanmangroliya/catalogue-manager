import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, FileSpreadsheet, FolderOpen, History as HistoryIcon, Layers, PackageX, PlugZap, Plus, RotateCcw } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import Alert from '../components/ui/Alert.jsx'
import Badge from '../components/ui/Badge.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import Select from '../components/ui/Select.jsx'
import StatCard, { StatRow } from '../components/ui/StatCard.jsx'
import { EVENT_LABELS, sarees, when } from '../components/catalogues/status.js'
import { productsApi } from '../api/products.js'
import { cataloguesApi } from '../api/catalogues.js'
import { draftsApi } from '../api/drafts.js'
import { listingsApi } from '../api/listings.js'
import { apiError } from '../api/client.js'
import { builderApi } from '../api/templates.js'

const emptyFilters = { marketplace: '', account: '' }
const RECENT = 5

// The files made on New Catalogue. Each marketplace is asked for on its own, which also gives its number of files.
async function loadUploads({ account, marketplace }) {
  const asks = account ? [{ account, marketplace: '' }] : (marketplace ? [marketplace] : ['Meesho', 'Flipkart']).map((m) => ({ account: '', marketplace: m }))
  const parts = await Promise.all(asks.map((a) => builderApi.uploads({ limit: RECENT, ...a })))
  const files = (p) => Object.values(p.counts).reduce((n, x) => n + x, 0)
  return {
    counts: parts.reduce((sum, p) => Object.fromEntries(Object.entries(p.counts).map(([k, v]) => [k, v + (sum[k] || 0)])), {}),
    total: parts.reduce((n, p) => n + files(p), 0),
    perMarketplace: account ? null : asks.map((a, i) => [a.marketplace, files(parts[i])]),
    recent: parts.flatMap((p) => p.batches).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, RECENT),
    activity: parts.flatMap((p) => p.activity).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8),
  }
}

function Panel({ title, action, children, className = '' }) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="text-base leading-6 font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const files = (n) => `${n} file${n === 1 ? '' : 's'}`

// Real numbers from your database. Listing counts include listings you imported or added on the Existing Listings
// page; the files, their status and the activity come from what was made on New Catalogue (the Catalogues page).
export default function Dashboard() {
  const { accounts } = useApp()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [f, setF] = useState(emptyFilters)
  const [uploads, setUploads] = useState(null)
  const [drafts, setDrafts] = useState(0)

  useEffect(() => {
    let live = true
    Promise.all([productsApi.list({ limit: 1 }), productsApi.list({ limit: 1, listed: 'no' }), cataloguesApi.list({ limit: 1 }), listingsApi.summary()])
      .then(([p, notListed, c, summary]) => live && setData({ products: p.total, notListed: notListed.total, counts: c.counts, summary }))
      .catch((err) => live && setError(apiError(err).message))
    draftsApi.list().then((d) => live && setDrafts(d.length)).catch(() => {})
    return () => { live = false }
  }, [])
  useEffect(() => {
    let live = true
    loadUploads(f).then((u) => live && setUploads(u)).catch((err) => live && setError(apiError(err).message))
    return () => { live = false }
  }, [f])

  const inFilter = (accountId) => {
    if (f.account) return accountId === f.account
    if (f.marketplace) return accounts.find((a) => a.id === accountId)?.marketplace === f.marketplace
    return true
  }
  const summary = data?.summary || []
  const count = (rows, ...statuses) => rows.filter((r) => statuses.includes(r.status)).reduce((n, r) => n + r.count, 0)
  const listings = summary.filter((r) => inFilter(r.accountId))
  const filtersOn = Boolean(f.marketplace || f.account)
  const shown = accounts.filter((a) => inFilter(a.id))
  const perAccount = shown.map((a) => ({ ...a, live: count(summary.filter((r) => r.accountId === a.id), 'Uploaded'), bad: count(summary.filter((r) => r.accountId === a.id), 'Failed', 'Rejected') }))
  const badAccounts = perAccount.filter((a) => a.bad > 0)
  const bad = badAccounts.reduce((n, a) => n + a.bad, 0)
  const maxLive = Math.max(1, ...perAccount.map((a) => a.live))

  // What is waiting for the seller, the most urgent first. Only what there is some of.
  const query = (status) => `/catalogues?${new URLSearchParams({ status, ...(f.marketplace && { marketplace: f.marketplace }), ...(f.account && { account: f.account }) })}`
  const c = uploads?.counts || {}
  const todo = [
    c['Needs fixing'] > 0 && { icon: AlertTriangle, title: `${files(c['Needs fixing'])} with refused sarees`, text: 'See why QC refused them, fix them and retry.', to: query('Needs fixing'), go: 'Fix' },
    badAccounts.length > 0 && { icon: AlertTriangle, title: `${bad} failed or rejected listing${bad === 1 ? '' : 's'}`, text: badAccounts.map((a) => `${a.label}: ${a.bad}`).join(', '), to: badAccounts.length === 1 ? `/listings?account=${badAccounts[0].id}` : '/accounts', go: 'Review' },
    ...shown.filter((a) => a.connection === 'error').map((a) => ({ icon: PlugZap, title: 'Connection needs attention', text: a.label, to: '/flipkart-api/connections', go: 'Check' })),
    c['Not uploaded'] > 0 && { icon: FileSpreadsheet, title: `${files(c['Not uploaded'])} to upload`, text: 'Upload on the seller panel, then mark as uploaded.', to: query('Not uploaded'), go: 'Upload' },
    c['Waiting for QC'] > 0 && { icon: Clock, title: `${files(c['Waiting for QC'])} waiting for QC`, text: 'When the result is out, read it here.', to: query('Waiting for QC'), go: 'Read results' },
    drafts > 0 && { icon: FolderOpen, title: `${drafts} unfinished draft${drafts === 1 ? '' : 's'}`, text: 'Catalogues you started and saved.', to: '/new-catalogue?drafts=1', go: 'Continue' },
    data?.notListed > 0 && { icon: PackageX, title: `${data.notListed} product${data.notListed === 1 ? '' : 's'} not live anywhere`, text: 'In your records, but not live in any account.', to: '/products?listed=no', go: 'See them' },
  ].filter(Boolean)
  const ready = data && uploads

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="What is waiting for you, and where your sarees are listed"
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:justify-end">
            {filtersOn && <button type="button" className="btn-ghost" onClick={() => setF(emptyFilters)}><RotateCcw className="h-4 w-4" /> Reset</button>}
            <Select className="min-w-40 flex-1 sm:w-44 sm:flex-none" value={f.marketplace} onChange={(v) => setF({ marketplace: v, account: '' })} options={['Flipkart', 'Meesho']} placeholder="All marketplaces" aria-label="Marketplace" isClearable />
            <Select className="min-w-40 flex-1 sm:w-56 sm:flex-none" value={f.account} onChange={(v) => setF({ ...f, account: v })} placeholder="All seller accounts" aria-label="Seller account" isClearable
              options={accounts.filter((a) => !f.marketplace || a.marketplace === f.marketplace).map((a) => ({ value: a.id, label: a.label }))} />
          </div>
        }
      />

      {error && <Alert className="mb-4" title="Some numbers could not be loaded">{error}</Alert>}

      <Panel title="Waiting for you" className="mb-5">
        {!ready && !error ? (
          <div className="space-y-3 p-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-100" />)}</div>
        ) : todo.length ? (
          <ul className="divide-y divide-slate-100">
            {todo.map(({ icon: Icon, title, text, to, go }) => (
              <li key={title + text}>
                <Link to={to} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zari-50 text-zari-700"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
                    <span className="block font-semibold text-slate-900">{title}</span>
                    <span className="block text-sm text-slate-500 sm:truncate">{text}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-indigo-700 group-hover:underline">{go} <ChevronRight className="h-4 w-4" /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : !error && (
          <p className="flex items-center gap-2 px-4 py-4 text-sm text-slate-600"><CheckCircle2 className="h-4 w-4 text-green-600" /> Nothing needs attention.</p>
        )}
      </Panel>

      <section aria-label="Your numbers" className="mb-5">
        {data ? (
          <StatRow className="lg:grid-cols-4">
            <StatCard label="Products" value={data.products} hint={`${data.notListed} not live anywhere`} to="/products" />
            <StatCard label="Catalogue files" value={uploads?.total ?? '–'} to="/catalogues"
              hint={uploads?.perMarketplace ? uploads.perMarketplace.map(([m, n]) => `${n} ${m}`).join(', ') : 'Made for this account'} />
            <StatCard label="Live listings" value={count(listings, 'Uploaded')} hint="Uploaded or imported" to="/listings" />
            <StatCard label="Seller accounts" value={accounts.length} hint={`${accounts.filter((a) => a.status === 'active').length} active`} to="/accounts" />
            <StatCard label="Failed or rejected" value={count(listings, 'Failed', 'Rejected')} tone={count(listings, 'Failed', 'Rejected') ? 'red' : undefined} hint="Listings the marketplace refused" to="/listings" />
            <StatCard label="Pending" value={count(listings, 'Pending', 'Processing')} hint="Waiting for the marketplace" to="/listings" />
            <StatCard label="Marked duplicate" value={count(listings, 'Duplicate')} hint="Check them per account" to="/duplicates" />
            <StatCard label="Saree records" value={data.counts.All ?? 0} hint={`${data.counts.Ready ?? 0} ready, ${data.counts.Draft ?? 0} draft`} to="/products" />
          </StatRow>
        ) : !error && <div className="card h-[185px] animate-pulse" aria-busy="true" />}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Recent catalogues" action={<Link to="/catalogues" className="text-sm font-semibold text-indigo-700 hover:underline">All catalogues</Link>}>
            {uploads && !uploads.recent.length ? (
              <EmptyState icon={Layers} title="No catalogues yet" message="Files you make on New Catalogue show here." action={<Link to="/new-catalogue" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {uploads?.recent.map((b) => (
                  <li key={b.id}>
                    <Link to={`/catalogues?q=${b.batchCode}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                      <ProductThumb size="sm" src={b.rows[0]?.images?.[0]} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold text-slate-900">{b.batchCode}</span><MarketplaceTag marketplace={b.marketplace} /></span>
                        <span className="block truncate text-xs text-slate-500">{b.account.label}, {sarees(b.rows.length)}</span>
                      </span>
                      <Badge status={b.uploadStatus} />
                      <span className="hidden w-28 text-right text-xs text-slate-500 sm:block">{when(b.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Recent activity">
            {uploads && !uploads.activity.length ? (
              <EmptyState icon={HistoryIcon} title="No activity yet" message="Files made, uploads and QC results show here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {uploads?.activity.map((e, i) => (
                  <li key={`${e.batchId}-${e.at}-${i}`} className="flex items-baseline gap-3 px-4 py-2.5 text-sm">
                    <p className="min-w-0 flex-1 text-slate-600">
                      <Link to={`/catalogues?q=${e.batchCode}`} className="font-semibold text-slate-900 hover:underline">{e.batchCode}</Link>{' '}
                      <span className="text-slate-800">{EVENT_LABELS[e.type] || e.type}{e.text ? `: ${e.text}` : ''}</span>
                      <span className="block text-xs text-slate-500">{e.account}</span>
                    </p>
                    <span className="shrink-0 text-xs text-slate-500">{when(e.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Live listings by account" action={<Link to="/accounts" className="text-sm font-semibold text-indigo-700 hover:underline">Accounts</Link>}>
          {perAccount.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">No seller accounts yet. <Link to="/accounts" className="font-semibold text-indigo-700 hover:underline">Add one</Link>.</p>
          ) : (
            <ul className="space-y-4 p-4">
              {perAccount.map((a) => (
                <li key={a.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <Link to={`/listings?account=${a.id}`} className="min-w-0 truncate font-medium text-slate-800 hover:underline">{a.label}</Link>
                    <span className="shrink-0">{a.bad > 0 && <Link to={`/listings?account=${a.id}`} className="mr-3 text-xs font-semibold text-red-700 hover:underline">{a.bad} refused</Link>}<span className="font-semibold text-slate-900">{a.live}</span></span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100" aria-hidden="true">
                    <div className={`h-1.5 rounded-full ${a.marketplace === 'Flipkart' ? 'bg-blue-600' : 'bg-fuchsia-600'}`} style={{ width: `${(a.live / maxLive) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{a.marketplace}{a.status !== 'active' && ', inactive'}{a.connection === 'connected' && ', API connected'}{a.connection === 'error' && ', connection needs attention'}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
