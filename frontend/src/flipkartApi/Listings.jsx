import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import Badge from '../components/ui/Badge.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Select from '../components/ui/Select.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { apiError } from '../api/client.js'
import { formatINR } from '../utils/format.js'
import { flipkartApi } from './api.js'
import ChangeDialog from './ChangeDialog.jsx'

const LIMIT = 20 // the most SKUs the details request takes, and the most that can be changed at a time
const SHOW = [
  { value: '', label: 'Active and inactive' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
]
const STATUS = { ACTIVE: 'active', INACTIVE: 'inactive', ARCHIVED: 'archived' } // Flipkart's word -> Badge status

function ListingRow({ listing, detail, loading, pick }) {
  const status = STATUS[detail?.status]
  const value = (v) => (loading ? <span className="text-slate-400">…</span> : (v ?? '—'))
  return (
    <tr className="border-t border-slate-100 hover:bg-slate-50">
      {pick && (
        <td className="td w-10">
          <input type="checkbox" aria-label={`Choose ${listing.sku}`} {...pick} />
        </td>
      )}
      <td className="td">
        <p className="font-medium break-all text-slate-900">{listing.sku}</p>
        {detail?.title && <p className="mt-0.5 max-w-md text-xs text-slate-500">{detail.title}</p>}
      </td>
      <td className="td font-mono text-xs">{listing.fsn || '—'}</td>
      <td className="td text-right tabular-nums">{value(detail?.mrp != null ? formatINR(detail.mrp) : null)}</td>
      <td className="td text-right tabular-nums">{value(detail?.sellingPrice != null ? formatINR(detail.sellingPrice) : null)}</td>
      <td className="td text-right tabular-nums">{value(detail?.stock)}</td>
      <td className="td">
        {status ? <Badge status={status} /> : value(detail?.status)}
      </td>
    </tr>
  )
}

// One account and one status filter. The parent gives it a new key when either changes, so listings of two accounts
// are never on the page together.
function ListingsTable({ account, status, reload }) {
  const [listings, setListings] = useState(null)
  const [nextPageId, setNextPageId] = useState(null)
  const [details, setDetails] = useState({}) // sku -> detail, or null when Flipkart has none
  const [error, setError] = useState(null) // { message, retry }
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [picked, setPicked] = useState([]) // SKUs to change
  const [changing, setChanging] = useState(null) // the listings in the dialog
  const run = useRef(0) // answers to an older refresh are dropped

  const load = useCallback(async (pageId = null) => {
    const mine = pageId ? run.current : ++run.current
    setBusy(true)
    setError(null)
    if (!pageId) {
      setListings(null)
      setDetails({})
      setPicked([])
      setPage(1)
    }
    try {
      const r = await flipkartApi.searchListings(account.accountId, { status: status || null, pageId })
      if (mine !== run.current) return
      setListings((old) => (pageId ? [...old, ...r.listings] : r.listings))
      setNextPageId(r.nextPageId)
    } catch (err) {
      if (mine === run.current) setError({ message: apiError(err).message, retry: () => load(pageId) })
    } finally {
      if (mine === run.current) setBusy(false)
    }
  }, [account.accountId, status])
  useEffect(() => {
    load()
    return () => { run.current += 1 }
  }, [load])

  // Waits until typing stops: every new set of rows costs requests to Flipkart.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim().toLowerCase())
      setPage(1)
    }, 500)
    return () => clearTimeout(t)
  }, [text])

  const found = (listings || []).filter((l) => !q || l.sku.toLowerCase().includes(q) || l.fsn?.toLowerCase().includes(q))
  const rows = found.slice((page - 1) * LIMIT, page * LIMIT)
  const missing = JSON.stringify([...new Set(rows.map((r) => r.sku))].filter((sku) => !(sku in details)))

  const loadDetails = useCallback(async (skus) => {
    const mine = run.current
    setError(null)
    try {
      const list = await flipkartApi.listingDetails(account.accountId, skus)
      if (mine !== run.current) return
      const got = Object.fromEntries(list.map((d) => [d.sku, d]))
      setDetails((old) => ({ ...old, ...Object.fromEntries(skus.map((sku) => [sku, got[sku] || null])) }))
    } catch (err) {
      if (mine === run.current) setError({ message: apiError(err).message, retry: () => loadDetails(skus) })
    }
  }, [account.accountId])
  useEffect(() => {
    const skus = JSON.parse(missing)
    if (skus.length) loadDetails(skus)
  }, [missing, loadDetails])

  return (
    <>
      {error && (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-red-700" role="alert">
          <p className="min-w-0 break-words">{error.message}</p>
          <button className="btn-secondary" onClick={error.retry}>Try again</button>
        </div>
      )}
      {changing && (
        <ChangeDialog
          account={account}
          rows={changing}
          onClose={() => setChanging(null)}
          onDone={() => {
            setChanging(null)
            setPicked([])
            reload() // whether Flipkart takes prices for this store may be known now
            setDetails({}) // read again, so the table shows what Flipkart has now
          }}
        />
      )}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <SearchInput value={text} onChange={setText} placeholder="Search SKU or FSN" className="w-full sm:w-72" />
          {account.changesAllowed && (
            <span className="ml-auto flex flex-wrap items-center gap-3 text-sm text-slate-600">
              {picked.length ? `${picked.length} chosen (up to ${LIMIT})` : 'Tick the listings to change'}
              <button className="btn-primary" disabled={!picked.length} onClick={() => setChanging(picked.map((sku) => details[sku]))}>Change price and stock</button>
            </span>
          )}
          <button className={`btn-secondary ${account.changesAllowed ? '' : 'ml-auto'}`} onClick={() => load()} disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
        </div>
        {listings && !found.length ? (
          <EmptyState
            title={listings.length ? 'No listing matches' : 'No listings here'}
            message={listings.length ? 'Check the SKU, or load more listings below.' : `Flipkart has none for ${account.label} with this filter.`}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="bg-slate-50">
                <tr>
                  {account.changesAllowed && <th className="th"><span className="sr-only">Choose</span></th>}
                  <th className="th">Seller SKU</th>
                  <th className="th">FSN</th>
                  <th className="th text-right">MRP</th>
                  <th className="th text-right">Selling price</th>
                  <th className="th text-right">Stock</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody>
                {!listings && !error && <SkeletonRows rows={8} cols={account.changesAllowed ? 7 : 6} />}
                {rows.map((l) => (
                  <ListingRow
                    key={l.listingId || l.sku}
                    listing={l}
                    detail={details[l.sku]}
                    loading={!(l.sku in details) && !error}
                    pick={account.changesAllowed && {
                      checked: picked.includes(l.sku),
                      disabled: !details[l.sku] || details[l.sku].status === 'ARCHIVED' || (picked.length >= LIMIT && !picked.includes(l.sku)),
                      onChange: (e) => setPicked((old) => (e.target.checked ? [...old, l.sku] : old.filter((sku) => sku !== l.sku))),
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {listings && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            {nextPageId ? (
              <span className="flex flex-wrap items-center gap-3">
                The first {listings.length} listings are loaded.
                <button className="btn-secondary" onClick={() => load(nextPageId)} disabled={busy}>Load more</button>
              </span>
            ) : <span>{listings.length} listings</span>}
            <Pagination page={page} limit={LIMIT} total={found.length} onPage={setPage} />
          </div>
        )}
      </div>
    </>
  )
}

export default function Listings({ connections, reload }) {
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState('')
  const connected = connections.filter((c) => c.status === 'connected' && c.active)
  const account = connected.find((c) => c.accountId === params.get('account')) || connected[0]

  if (!account) {
    return (
      <div className="card">
        <EmptyState title="No store is connected" message="Connect a Flipkart store to see its listings." action={<Link to="/flipkart-api/connections" className="btn-primary">Connections</Link>} />
      </div>
    )
  }
  return (
    <>
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
        <div>
          <label className="label" htmlFor="fk-account">Flipkart account</label>
          <Select inputId="fk-account" value={account.accountId} onChange={(id) => setParams({ account: id })} options={connected.map((c) => ({ value: c.accountId, label: c.label }))} />
        </div>
        <div>
          <label className="label" htmlFor="fk-status">Show</label>
          <Select inputId="fk-status" value={status} onChange={setStatus} options={SHOW} />
        </div>
      </div>
      <p className="mb-4 text-sm text-slate-500">Read live from Flipkart for <b className="text-slate-700">{account.label}</b>. No listing is saved. {account.changesAllowed
          ? 'Nothing changes on Flipkart until you review and confirm it.'
          : <>This page only reads. To change prices and stock, allow it in <Link className="font-medium text-indigo-700 hover:underline" to="/flipkart-api/connections">Connections</Link>.</>}
      </p>
      <ListingsTable key={`${account.accountId} ${status}`} account={account} status={status} reload={reload} />
    </>
  )
}
