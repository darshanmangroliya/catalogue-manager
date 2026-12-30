import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Download, Trash2, Eye, Package, RefreshCw, RotateCcw } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { productsApi } from '../api/products.js'
import { apiError } from '../api/client.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import Badge from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Modal from '../components/ui/Modal.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import useDebounced from '../utils/useDebounced.js'
import { discountPct, formatDate, formatINR, shortLabel } from '../utils/format.js'
import { downloadCsv, apiProductToRow } from '../utils/csvExport.js'

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'price-low', label: 'Price: low to high' },
  { value: 'price-high', label: 'Price: high to low' },
]
const LIMIT = 25
const dash = (v, unit = '') => (v === null || v === undefined || v === '' ? '—' : `${v}${unit}`)

export default function Products() {
  const { accounts, accountById } = useApp()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const urlQ = params.get('q') || ''
  const [q, setQ] = useState(urlQ)
  // The top search box sends people here with ?q=
  useEffect(() => { setQ(urlQ); setPage(1) }, [urlQ])
  const [fabric, setFabric] = useState(params.get('fabric') || '')
  // The Dashboard's "Products not listed yet" card opens this page with ?listed=no
  const [listed, setListed] = useState(() => (['yes', 'no'].includes(params.get('listed')) ? params.get('listed') : ''))
  const [sort, setSort] = useState(SORTS.some((x) => x.value === params.get('sort')) ? params.get('sort') : 'newest')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ products: [], total: 0, fabrics: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState([]) // product objects, so selection survives paging
  const [viewing, setViewing] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const search = useDebounced(q)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await productsApi.list({ q: search || undefined, fabric: fabric || undefined, listed: listed || undefined, sort, page, limit: LIMIT }))
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setLoading(false)
    }
  }, [search, fabric, listed, sort, page])

  useEffect(() => {
    load()
  }, [load])
  // The filters stay in the address, so Back, a refresh or a bookmark opens the same list.
  useEffect(() => {
    const next = Object.fromEntries(Object.entries({ q: search, fabric, listed, sort: sort === 'newest' ? '' : sort }).filter(([, v]) => v))
    setParams(next, { replace: true })
  }, [search, fabric, listed, sort]) // eslint-disable-line react-hooks/exhaustive-deps
  const filtersOn = Boolean(q || fabric || listed)
  const clear = () => { setQ(''); setFabric(''); setListed(''); setPage(1) }
  // Any filter change starts again from page 1.
  const reset = (fn) => (v) => {
    fn(v)
    setPage(1)
  }

  const list = data.products
  const selectedIds = selected.map((p) => p.id)
  const allChecked = list.length > 0 && list.every((p) => selectedIds.includes(p.id))
  const toggleAll = () =>
    setSelected((s) => (allChecked ? s.filter((x) => !list.some((p) => p.id === x.id)) : [...s, ...list.filter((p) => !selectedIds.includes(p.id))]))
  const toggle = (p) => setSelected((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]))
  const live = (p) => p.listings.filter((l) => l.status === 'Uploaded')

  const runDelete = async () => {
    setDeleting(true)
    try {
      const res = await productsApi.bulk('delete', selectedIds)
      if (res.done) toast(`${res.done} product(s) deleted.`, 'warning')
      if (res.failed) toast(res.results.filter((r) => !r.ok).map((r) => r.message).join(' · '), 'error', `${res.failed} not deleted`)
      setSelected((s) => s.filter((p) => !res.results.some((r) => r.ok && r.id === p.id)))
      setConfirmDelete(false)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Products"
        subtitle="One central record per saree. Marketplace listings are kept separately for each account."
        actions={<Link to="/new-catalogue" className="btn-primary lg:hidden"><Plus className="h-4 w-4" /> New catalogue</Link>}
      />

      <div className="card overflow-clip">
        <div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-3 sm:px-4 xl:flex">
          <SearchInput value={q} onChange={reset(setQ)} placeholder="Search by name, SKU, code or colour…" className="max-xl:col-span-2 xl:w-72" />
          <Select aria-label="Fabric" className="xl:w-44" value={fabric} onChange={reset(setFabric)} options={data.fabrics} placeholder="All fabrics" isClearable />
          <Select
            aria-label="Live or not"
            className="xl:w-60"
            value={listed}
            onChange={reset(setListed)}
            options={[{ value: 'yes', label: 'Live in at least one account' }, { value: 'no', label: 'Not live anywhere' }]}
            placeholder="Listed anywhere or not"
            isClearable
          />
          <Select aria-label="Sort by" className="xl:w-48" value={sort} onChange={reset(setSort)} options={SORTS} />
          {filtersOn && <button type="button" className="btn-ghost" onClick={clear}><RotateCcw className="h-4 w-4" /> Clear filters</button>}
        </div>
          {selected.length > 0 && (
            <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-indigo-200 bg-indigo-50 px-4 py-2" role="region" aria-label="Selected products">
              <p className="mr-1 text-sm font-semibold text-indigo-900">{selected.length} selected</p>
              <button
                className="btn-secondary px-3 py-1.5"
                onClick={() => {
                  downloadCsv('products.csv', selected.map(apiProductToRow))
                  toast(`Exported ${selected.length} products to CSV.`)
                }}
              >
                <Download className="h-4 w-4" /> Export
              </button>
              <button className="btn-secondary px-3 py-1.5 text-red-700 hover:text-red-800" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</button>
              <button type="button" className="btn-ghost px-3 py-1.5" onClick={() => setSelected([])}>Clear selection</button>
            </div>
          )}

        <div className="md:overflow-x-auto">
          <table className="stack-table w-full">
            <thead className="bg-slate-50">
              <tr>
                <th className="th w-10"><input type="checkbox" aria-label="Select every product on this page" checked={allChecked} onChange={toggleAll} className="rounded border-slate-300" /></th>
                <th className="th">Product</th>
                <th className="th md:max-[1200px]:hidden">Fabric and colour</th>
                <th className="th">Price</th>
                <th className="th md:max-[1200px]:hidden">Catalogue</th>
                <th className="th">Live in accounts</th>
                <th className="th md:max-[1400px]:hidden">Added</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && list.length === 0 ? (
                <SkeletonRows rows={7} cols={8} />
              ) : error ? (
                <tr><td colSpan={8}><EmptyState icon={Package} title="Could not load products" message={error} action={<button className="btn-secondary" onClick={load}><RefreshCw className="h-4 w-4" /> Try again</button>} /></td></tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    {data.total === 0 && !search && !fabric && !listed ? (
                      <EmptyState icon={Package} title="No products yet" message="Sarees you make on the New Catalogue page and imported listings show here." action={<Link to="/new-catalogue" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>} />
                    ) : (
                      <EmptyState icon={Package} title="No products match" message="Change the search or filters." action={<button type="button" className="btn-secondary" onClick={clear}>Clear filters</button>} />
                    )}
                  </td>
                </tr>
              ) : (
                list.map((p) => (
                  <tr key={p.id} className={`border-t border-slate-100 hover:bg-slate-50 ${selectedIds.includes(p.id) ? 'bg-indigo-50' : ''} ${loading ? 'opacity-60' : ''}`}>
                    <td className="td stack-corner"><input type="checkbox" aria-label={`Select ${p.name}`} checked={selectedIds.includes(p.id)} onChange={() => toggle(p)} className="rounded border-slate-300" /></td>
                    <td className="td stack-title">
                      <div className="flex items-center gap-3">
                        <ProductThumb product={{ hex: p.colourHex }} src={p.catalogue?.coverThumbUrl || p.mainPhoto} />
                        <div className="min-w-0">
                          <button type="button" className="block max-w-full cursor-pointer truncate text-left font-semibold text-slate-900 hover:text-indigo-700 hover:underline md:max-w-xs" onClick={() => setViewing(p)}>{p.name}</button>
                          <p className="text-xs text-slate-500">{p.sku} <span className="text-slate-400">({p.productCode})</span></p>
                        </div>
                      </div>
                    </td>
                    <td className="td md:max-[1200px]:hidden" data-label="Fabric and colour">
                      <p>{p.fabric || (!p.colour && '—')}</p>
                      {p.colour && (
                        <p className="flex items-center gap-1.5 text-xs text-slate-500">
                          <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: p.colourHex || 'var(--color-slate-300)' }} /> {p.colour}
                        </p>
                      )}
                    </td>
                    <td className="td" data-label="Price">
                      {p.price ? (
                        <div>
                          <p className="font-medium text-slate-900">{formatINR(p.price)}</p>
                          {p.mrp && <p className="text-xs whitespace-nowrap text-slate-500"><s>{formatINR(p.mrp)}</s> · {discountPct(p.price, p.mrp)}% off</p>}
                        </div>
                      ) : <span className="text-xs text-slate-400">Not set</span>}
                    </td>
                    <td className="td md:max-[1200px]:hidden" data-label="Catalogue">
                      {p.catalogue ? (
                        <div>
                          <Badge status={p.catalogue.status} />
                          <p className="mt-0.5 text-[11px] whitespace-nowrap text-slate-500">{p.catalogue.catalogueCode} · {p.catalogue.imageCount} img</p>
                        </div>
                      ) : p.origin === 'newCatalogue' ? <span className="text-xs whitespace-nowrap text-slate-500">From New Catalogue</span> : '—'}
                    </td>
                    <td className="td" data-label="Live in accounts">
                      <div className="flex flex-wrap gap-1">
                        {live(p).length === 0 && <span className="text-xs text-slate-400">Not live yet</span>}
                        {live(p).map((l) => {
                          const a = accountById(l.accountId)
                          return a && (
                            <span key={l.id} title={a.label} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${a.marketplace === 'Flipkart' ? 'bg-blue-50 text-blue-700' : 'bg-fuchsia-50 text-fuchsia-700'}`}>
                              {shortLabel(a)}
                            </span>
                          )
                        })}
                      </div>
                    </td>
                    <td className="td whitespace-nowrap text-slate-500 md:max-[1400px]:hidden" data-label="Added">{formatDate(p.createdAt)}</td>
                    <td className="td stack-actions">
                      <div className="flex justify-end gap-1">
                        <button className="btn-icon max-md:hidden" title="View" aria-label={`View ${p.name}`} onClick={() => setViewing(p)}><Eye className="h-4 w-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!error && (
          <div className="flex items-center justify-end border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
            <Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} />
          </div>
        )}
      </div>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name} subtitle={`${viewing?.productCode} · ${viewing?.sku}`} size="lg">
        {viewing && (
          <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
            <div className="space-y-2">
              <ProductThumb product={{ hex: viewing.colourHex }} size="xl" src={viewing.catalogue?.coverThumbUrl || viewing.mainPhoto} />
              <p className="text-center text-xs text-slate-500">{viewing.catalogue?.imageCount || 0} images</p>
            </div>
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {[
                  ['Fabric', dash(viewing.fabric)], ['Colour', dash(viewing.colour)], ['Pattern', dash(viewing.pattern)], ['Length', dash(viewing.sareeLength, ' m')],
                  ['Blouse piece', viewing.blouse?.piece ? [viewing.blouse.piece, viewing.blouse.length && `${viewing.blouse.length} m`, viewing.blouse.details].filter(Boolean).join(', ') : '—'],
                  ['Selling price', viewing.price ? formatINR(viewing.price) : '—'], ['MRP', viewing.mrp ? formatINR(viewing.mrp) : '—'],
                  ['HSN / GST', `${dash(viewing.hsn)} · ${dash(viewing.gst, '%')}`], ['Weight', dash(viewing.weight, ' g')],
                  ['Package', viewing.dimensions?.l ? `${viewing.dimensions.l} × ${viewing.dimensions.w} × ${viewing.dimensions.h} cm` : '—'],
                ].map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-slate-800">{v}</dd></div>
                ))}
              </dl>
              {viewing.description && <p className="text-sm whitespace-pre-line text-slate-600">{viewing.description}</p>}
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">Listing in each account</p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {accounts.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">No seller accounts added yet.</p>}
                  {accounts.map((a) => {
                    const l = viewing.listings.find((x) => x.accountId === a.id)
                    return (
                      <div key={a.id} className="flex items-center justify-between px-3 py-2 text-sm">
                        <span className="flex items-center gap-2"><MarketplaceTag marketplace={a.marketplace} short /> {a.label}</span>
                        {l ? <Badge status={l.status} /> : <span className="text-xs text-slate-400">Not listed</span>}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete ${selected.length} product(s)?`}
        message="This removes the product, its catalogue and its images from this app. Products already listed in a seller account are kept. Listings on Flipkart or Meesho are never touched."
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={runDelete}
      />
    </>
  )
}
