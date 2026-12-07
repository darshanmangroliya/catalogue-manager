import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Pencil, Copy, Trash2, ScanSearch, UploadCloud, Layers, Eye, FileSpreadsheet, CheckCircle2, Undo2, RefreshCw, Download } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { cataloguesApi } from '../api/catalogues.js'
import { apiError } from '../api/client.js'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import ProductThumb from '../components/ui/ProductThumb.jsx'
import Badge, { ALL_STATUSES } from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Modal from '../components/ui/Modal.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import BulkCreateModal from '../components/BulkCreateModal.jsx'
import useDebounced from '../utils/useDebounced.js'
import { formatDateTime, formatINR, shortLabel } from '../utils/format.js'
import { downloadCsv, apiProductToRow } from '../utils/csvExport.js'

const chipTone = {
  Uploaded: 'bg-green-100 text-green-800',
  Pending: 'bg-yellow-100 text-yellow-800',
  Processing: 'bg-indigo-100 text-indigo-800',
  Failed: 'bg-red-100 text-red-800',
  Rejected: 'bg-rose-100 text-rose-800',
  Duplicate: 'bg-amber-100 text-amber-800',
}
const SORTS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name', label: 'Name A–Z' },
]
const LIMIT = 25
const BULK_LABELS = { 'mark-ready': 'marked Ready', 'mark-draft': 'moved to Draft', duplicate: 'copied', delete: 'deleted' }

export default function Catalogues() {
  const { accounts, accountById } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [status, setStatus] = useState('All')
  const [account, setAccount] = useState('')
  const [sort, setSort] = useState('updated')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ catalogues: [], total: 0, counts: {} })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState([]) // catalogue objects
  const [confirm, setConfirm] = useState(null) // { ids }
  const [mapping, setMapping] = useState(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [busy, setBusy] = useState(null) // action name or catalogue id
  const search = useDebounced(q)

  // The header search box navigates here with ?q=…
  useEffect(() => {
    const fromUrl = params.get('q')
    if (fromUrl !== null) {
      setQ(fromUrl)
      setPage(1)
    }
  }, [params])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(
        await cataloguesApi.list({
          q: search || undefined,
          status: status === 'All' ? undefined : status,
          account: account || undefined,
          sort,
          page,
          limit: LIMIT,
        }),
      )
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setLoading(false)
    }
  }, [search, status, account, sort, page])

  useEffect(() => {
    load()
  }, [load])

  const reset = (fn) => (v) => {
    fn(v)
    setPage(1)
  }

  const list = data.catalogues
  const selectedIds = selected.map((c) => c.id)
  const allChecked = list.length > 0 && list.every((c) => selectedIds.includes(c.id))
  const toggleAll = () =>
    setSelected((s) => (allChecked ? s.filter((x) => !list.some((c) => c.id === x.id)) : [...s, ...list.filter((c) => !selectedIds.includes(c.id))]))
  const toggle = (c) => setSelected((s) => (s.some((x) => x.id === c.id) ? s.filter((x) => x.id !== c.id) : [...s, c]))
  const selectedDrafts = selected.filter((c) => c.status === 'Draft')
  const selectedReady = selected.filter((c) => c.status === 'Ready')

  const runBulk = async (action, ids) => {
    setBusy(action)
    try {
      const res = await cataloguesApi.bulk(action, ids)
      if (res.done) toast(`${res.done} catalogue(s) ${BULK_LABELS[action]}.`, action === 'delete' ? 'warning' : 'success')
      if (res.failed) {
        const msgs = res.results.filter((r) => !r.ok).map((r) => r.message)
        toast(msgs.slice(0, 4).join(' · ') + (msgs.length > 4 ? ` · and ${msgs.length - 4} more` : ''), 'error', `${res.failed} not ${BULK_LABELS[action]}`)
      }
      setSelected((s) => (action === 'delete' ? s.filter((c) => !res.results.some((r) => r.ok && r.id === c.id)) : []))
      setConfirm(null)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  const duplicateOne = async (c) => {
    setBusy(c.id)
    try {
      const copy = await cataloguesApi.duplicate(c.id)
      toast(`Copied to new draft ${copy.catalogueCode} with SKU ${copy.product.sku}. Change the SKU before uploading.`)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Catalogues"
        subtitle="Every catalogue and where it is listed, account by account"
        actions={
          <>
            <button className="btn-secondary" onClick={() => setBulkOpen(true)}><FileSpreadsheet className="h-4 w-4" /> Bulk create</button>
            <Link to="/catalogues/new" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>
          </>
        }
      />

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {['All', ...ALL_STATUSES].map((s) => (
          <button
            key={s}
            onClick={() => reset(setStatus)(s)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${
              status === s ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {s} <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{data.counts[s] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:flex-wrap lg:items-center">
          <SearchInput value={q} onChange={reset(setQ)} placeholder="Search by catalogue code, name, SKU or colour…" className="lg:w-80" />
          <Select className="lg:w-56" value={account} onChange={reset(setAccount)} options={accounts.map((a) => ({ value: a.id, label: a.label }))} placeholder="Listed in any account" isClearable />
          <Select className="lg:w-48" value={sort} onChange={reset(setSort)} options={SORTS} />
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              <span className="text-sm text-slate-600">{selected.length} selected</span>
              <button className="btn-secondary" disabled={!!busy || !selectedDrafts.length} title="Checks every field and image" onClick={() => runBulk('mark-ready', selectedDrafts.map((c) => c.id))}>
                <CheckCircle2 className="h-4 w-4" /> Mark Ready
              </button>
              <button className="btn-secondary" disabled={!!busy || !selectedReady.length} onClick={() => runBulk('mark-draft', selectedReady.map((c) => c.id))}>
                <Undo2 className="h-4 w-4" /> Back to Draft
              </button>
              <button className="btn-secondary" disabled={!!busy} onClick={() => runBulk('duplicate', selectedIds)}>
                <Copy className="h-4 w-4" /> Duplicate
              </button>
              <button
                className="btn-secondary"
                onClick={() => {
                  downloadCsv('catalogues.csv', selected.map((c) => ({ 'Catalogue Code': c.catalogueCode, ...apiProductToRow({ ...c.product, status: c.status }) })))
                  toast(`Exported ${selected.length} catalogues to CSV.`)
                }}
              >
                <Download className="h-4 w-4" /> Export
              </button>
              <button className="btn-secondary" disabled title="Arrives in Phase 5 (marketplace upload)"><UploadCloud className="h-4 w-4" /> Upload</button>
              <button className="btn-danger" disabled={!!busy || !selectedDrafts.length} title="Only drafts can be deleted" onClick={() => setConfirm({ ids: selectedDrafts.map((c) => c.id) })}>
                <Trash2 className="h-4 w-4" /> Delete drafts ({selectedDrafts.length})
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="th w-10"><input type="checkbox" className="rounded border-slate-300" checked={allChecked} onChange={toggleAll} /></th>
                <th className="th">Catalogue</th>
                <th className="th">Status</th>
                <th className="th">Price</th>
                <th className="th">Accounts</th>
                <th className="th">Updated</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && list.length === 0 ? (
                <SkeletonRows rows={7} cols={7} />
              ) : error ? (
                <tr><td colSpan={7}><EmptyState icon={Layers} title="Could not load catalogues" message={error} action={<button className="btn-secondary" onClick={load}><RefreshCw className="h-4 w-4" /> Try again</button>} /></td></tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    {data.counts.All === 0 && !search && !account ? (
                      <EmptyState
                        icon={Layers}
                        title="No catalogues yet"
                        message="Create one with the form, or add many at once from a CSV file."
                        action={
                          <div className="flex gap-2">
                            <button className="btn-secondary" onClick={() => setBulkOpen(true)}><FileSpreadsheet className="h-4 w-4" /> Bulk create</button>
                            <Link to="/catalogues/new" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>
                          </div>
                        }
                      />
                    ) : (
                      <EmptyState icon={Layers} title="No catalogues found" message="Try another status tab or search." />
                    )}
                  </td>
                </tr>
              ) : (
                list.map((c) => (
                  <tr key={c.id} className={`border-t border-slate-100 hover:bg-slate-50 ${selectedIds.includes(c.id) ? 'bg-indigo-50/40' : ''} ${loading ? 'opacity-60' : ''}`}>
                    <td className="td"><input type="checkbox" className="rounded border-slate-300" checked={selectedIds.includes(c.id)} onChange={() => toggle(c)} /></td>
                    <td className="td">
                      <div className="flex items-center gap-3">
                        <ProductThumb product={{ hex: c.product.colourHex }} src={c.coverImage?.thumbUrl} />
                        <div className="min-w-0">
                          <Link to={`/catalogues/${c.id}/edit`} className="block max-w-xs truncate font-medium text-slate-900 hover:text-indigo-700">{c.product.name}</Link>
                          <p className="font-mono text-xs text-slate-500">{c.catalogueCode} · {c.product.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="td">
                      <Badge status={c.status} />
                      {c.status === 'Draft' && (
                        <p className="mt-1 text-[11px] text-slate-500" title={Object.values(c.readiness.problems).join('\n')}>
                          {c.readiness.ready ? 'Complete, can be marked Ready' : `${Object.keys(c.readiness.problems).length} thing(s) missing · ${c.imageCount} img`}
                        </p>
                      )}
                    </td>
                    <td className="td">{c.product.price ? formatINR(c.product.price) : <span className="text-xs text-slate-400">Not set</span>}</td>
                    <td className="td">
                      <button className="flex flex-wrap gap-1" onClick={() => setMapping(c)} title="View account mapping">
                        {c.listings.length === 0 && <span className="text-xs text-slate-400">Not uploaded</span>}
                        {c.listings.map((l) => {
                          const a = accountById(l.accountId)
                          return a && (
                            <span key={l.id} title={`${a.label}: ${l.status}`} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${chipTone[l.status]}`}>
                              {shortLabel(a)}
                            </span>
                          )
                        })}
                      </button>
                    </td>
                    <td className="td whitespace-nowrap text-slate-500">{formatDateTime(c.updatedAt)}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1">
                        <button className="btn-ghost px-2" title="Account mapping" onClick={() => setMapping(c)}><Eye className="h-4 w-4" /></button>
                        <button className="btn-ghost px-2" title="Edit" onClick={() => navigate(`/catalogues/${c.id}/edit`)}><Pencil className="h-4 w-4" /></button>
                        <button className="btn-ghost px-2" title="Duplicate as new draft" disabled={busy === c.id} onClick={() => duplicateOne(c)}><Copy className="h-4 w-4" /></button>
                        <button className="btn-ghost px-2" title="Check for duplicates in your seller accounts" onClick={() => navigate(`/duplicates?cat=${c.id}`)}><ScanSearch className="h-4 w-4" /></button>
                        <button className="btn-ghost px-2 text-red-600 hover:bg-red-50 disabled:text-slate-300" title={c.status === 'Draft' ? 'Delete draft' : 'Only drafts can be deleted'} disabled={c.status !== 'Draft'} onClick={() => setConfirm({ ids: [c.id] })}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!error && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {Object.entries(chipTone).map(([s, cls]) => <span key={s} className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded ${cls}`} />{s}</span>)}
            </div>
            <Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} />
          </div>
        )}
      </div>

      <Modal open={!!mapping} onClose={() => setMapping(null)} title={`Account mapping · ${mapping?.catalogueCode}`} subtitle={mapping?.product?.name} size="lg">
        {mapping && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50"><tr><th className="th">Seller account</th><th className="th">Seller SKU</th><th className="th">Listing ID</th><th className="th">Status</th></tr></thead>
              <tbody>
                {accounts.length === 0 && <tr><td colSpan={4} className="td text-slate-500">No seller accounts added yet.</td></tr>}
                {accounts.map((a) => {
                  const l = mapping.listings.find((x) => x.accountId === a.id)
                  return (
                    <tr key={a.id} className="border-t border-slate-100">
                      <td className="td"><div className="flex items-center gap-2"><MarketplaceTag marketplace={a.marketplace} short />{a.label}</div></td>
                      <td className="td font-mono text-xs">{l?.sellerSku || '—'}</td>
                      <td className="td font-mono text-xs">{l?.listingId || '—'}</td>
                      <td className="td">{l ? <Badge status={l.status} /> : <span className="text-xs text-slate-400">Not listed</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">
              Each row is a separate mapping record. A listing in one account never affects another account. Listings come from the <Link to="/listings" className="text-indigo-600 hover:underline">Existing Listings</Link> page (imported or added by you, or confirmed from a possible duplicate) and, from Phase 5, from uploads.
            </p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={`Delete ${confirm?.ids.length} draft(s)?`}
        message="Drafts are removed permanently, with their product details and images. Catalogues that are Ready or uploaded are not deleted."
        confirmLabel="Delete"
        danger
        loading={busy === 'delete'}
        onConfirm={() => runBulk('delete', confirm.ids)}
      />

      <BulkCreateModal open={bulkOpen} onClose={() => setBulkOpen(false)} onCreated={load} />
    </>
  )
}
