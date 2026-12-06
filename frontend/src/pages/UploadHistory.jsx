import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RotateCcw, Eye, Download, CheckCircle2, ChevronLeft, ChevronRight, History as HistoryIcon, Search as SearchIcon } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import Badge, { ALL_STATUSES } from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Modal from '../components/ui/Modal.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import useFakeLoading from '../utils/useFakeLoading.js'
import { formatDateTime, sleep } from '../utils/format.js'
import { downloadCsv } from '../utils/csvExport.js'

const PAGE = 10

export default function UploadHistory() {
  const { history, accounts, catalogueById, productById, accountById, updateHistory, syncListing } = useApp()
  const toast = useToast()
  const loading = useFakeLoading()
  const [params] = useSearchParams()
  const [f, setF] = useState({ q: '', marketplace: '', account: '', status: params.get('status') || '', from: '', to: '' })
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState(null)
  const [retry, setRetry] = useState(null) // { row, phase: 'confirm'|'reconciling'|'done', found }
  const [confirm, setConfirm] = useState(null)
  const [listingId, setListingId] = useState('')

  const rows = useMemo(
    () =>
      history
        .map((h) => {
          const c = catalogueById(h.catalogueId)
          return { ...h, account: accountById(h.accountId), product: c && productById(c.productId) }
        })
        .filter((h) => h.account && h.product)
        .filter((h) => (h.id + h.catalogueId + h.product.sku + h.product.name + (h.listingId || '')).toLowerCase().includes(f.q.toLowerCase()))
        .filter((h) => !f.marketplace || h.account.marketplace === f.marketplace)
        .filter((h) => !f.account || h.accountId === f.account)
        .filter((h) => !f.status || h.status === f.status)
        .filter((h) => !f.from || h.date.slice(0, 10) >= f.from)
        .filter((h) => !f.to || h.date.slice(0, 10) <= f.to),
    [history, f, catalogueById, productById, accountById],
  )

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const shown = rows.slice((page - 1) * PAGE, page * PAGE)
  const setFilterVal = (k) => (v) => { setF((x) => ({ ...x, [k]: v })); setPage(1) }
  const setFilter = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1) }

  const doRetry = async () => {
    setRetry((r) => ({ ...r, phase: 'reconciling' }))
    await sleep(1500)
    // Mock reconciliation: Rejected listings are "not found", so retry is safe.
    setRetry((r) => ({ ...r, phase: 'done' }))
  }

  const finishRetry = () => {
    const row = retry.row
    updateHistory(row.id, { status: 'Pending', error: null, date: new Date().toISOString(), response: { ...row.response, retriedAt: new Date().toISOString(), reconciled: 'not found in account' } })
    syncListing(row.catalogueId, row.accountId, { status: 'Pending' })
    toast(`${row.id} re-queued. A fresh file is ready for ${row.account.label}.`)
    setRetry(null)
  }

  const exportCsv = () => {
    downloadCsv('upload_history.csv', rows.map((r) => ({
      'Upload ID': r.id, 'Product ID': r.product.id, 'Catalogue ID': r.catalogueId, SKU: r.product.sku, Marketplace: r.account.marketplace,
      'Seller Account': r.account.label, 'Seller Account ID': r.accountId, Date: r.date, Status: r.status, Method: r.method,
      'Listing ID': r.listingId || '', Error: r.error || '',
    })))
    toast(`Exported ${rows.length} rows.`)
  }

  return (
    <>
      <PageHeader
        title="Upload History"
        subtitle="Every upload attempt, for every account, with errors and retries"
        actions={<button className="btn-secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export CSV</button>}
      />

      <div className="card overflow-hidden">
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <SearchInput value={f.q} onChange={(v) => { setF({ ...f, q: v }); setPage(1) }} placeholder="ID, SKU, listing ID…" className="lg:col-span-2" />
          <Select value={f.marketplace} onChange={setFilterVal('marketplace')} options={['Flipkart', 'Meesho']} placeholder="All marketplaces" isClearable />
          <Select value={f.account} onChange={setFilterVal('account')} options={accounts.map((a) => ({ value: a.id, label: a.label }))} placeholder="All accounts" isClearable />
          <Select value={f.status} onChange={setFilterVal('status')} options={ALL_STATUSES} placeholder="All statuses" isClearable />
          <div className="flex gap-2">
            <input type="date" className="input px-2" value={f.from} onChange={setFilter('from')} title="From" />
            <input type="date" className="input px-2" value={f.to} onChange={setFilter('to')} title="To" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px]">
            <thead className="bg-slate-50">
              <tr><th className="th">Upload</th><th className="th">Catalogue / SKU</th><th className="th">Account</th><th className="th">Date</th><th className="th">Status</th><th className="th">Listing ID / Error</th><th className="th text-right">Actions</th></tr>
            </thead>
            <tbody>
              {loading ? <SkeletonRows rows={8} cols={7} /> : shown.length === 0 ? (
                <tr><td colSpan={7}><EmptyState icon={HistoryIcon} title="No uploads match" message="Change the filters to see more." /></td></tr>
              ) : shown.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="td"><p className="font-mono text-xs font-medium text-slate-800">{r.id}</p><p className="text-xs text-slate-500">{r.method}</p></td>
                  <td className="td"><p className="font-medium text-slate-900">{r.catalogueId}</p><p className="font-mono text-xs text-slate-500">{r.product.sku}</p></td>
                  <td className="td"><div className="flex flex-col items-start gap-1"><MarketplaceTag marketplace={r.account.marketplace} /><span className="text-xs text-slate-500">{r.account.label}</span></div></td>
                  <td className="td whitespace-nowrap text-slate-500">{formatDateTime(r.date)}</td>
                  <td className="td"><Badge status={r.status} /></td>
                  <td className="td max-w-xs">{r.listingId ? <span className="font-mono text-xs text-green-700">{r.listingId}</span> : r.error ? <span className="line-clamp-2 text-xs text-red-600">{r.error}</span> : <span className="text-xs text-slate-400">—</span>}</td>
                  <td className="td">
                    <div className="flex justify-end gap-1">
                      <button className="btn-ghost px-2" title="Details" onClick={() => setDetail(r)}><Eye className="h-4 w-4" /></button>
                      {['Failed', 'Rejected'].includes(r.status) && <button className="btn-secondary px-2.5 text-xs" onClick={() => setRetry({ row: r, phase: 'confirm' })}><RotateCcw className="h-3.5 w-3.5" /> Retry</button>}
                      {['Pending', 'Processing'].includes(r.status) && <button className="btn-secondary px-2.5 text-xs" onClick={() => setConfirm(r)}><CheckCircle2 className="h-3.5 w-3.5" /> Confirm</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
          <span>{rows.length} records</span>
          <div className="flex items-center gap-2">
            <button className="btn-secondary px-2" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></button>
            <span>Page {page} of {pages}</span>
            <button className="btn-secondary px-2" disabled={page === pages} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={`Upload ${detail?.id}`} subtitle={detail?.product?.name} size="lg">
        {detail && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
              {[
                ['Product ID', detail.product.id], ['Catalogue ID', detail.catalogueId], ['SKU', detail.product.sku],
                ['Marketplace', detail.account.marketplace], ['Seller account', detail.account.label], ['Seller account ID', detail.accountId],
                ['Upload date', formatDateTime(detail.date)], ['Method', detail.method], ['Listing ID', detail.listingId || '—'],
              ].map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium break-all text-slate-800">{v}</dd></div>)}
              <div><dt className="text-xs text-slate-500">Status</dt><dd><Badge status={detail.status} /></dd></div>
            </dl>
            {detail.error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><b>Error:</b> {detail.error}</div>}
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-500 uppercase">Response</p>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(detail.response, null, 2)}</pre>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!retry}
        onClose={() => retry?.phase !== 'reconciling' && setRetry(null)}
        title="Retry upload"
        subtitle={retry && `${retry.row.catalogueId} → ${retry.row.account.label}`}
        size="sm"
        footer={retry && (
          retry.phase === 'confirm' ? <><button className="btn-secondary" onClick={() => setRetry(null)}>Cancel</button><button className="btn-primary" onClick={doRetry}><SearchIcon className="h-4 w-4" /> Check status, then retry</button></>
          : retry.phase === 'reconciling' ? <button className="btn-primary" disabled><Spinner className="h-4 w-4 text-white" /> Checking…</button>
          : <><button className="btn-secondary" onClick={() => setRetry(null)}>Cancel</button><button className="btn-primary" onClick={finishRetry}><RotateCcw className="h-4 w-4" /> Retry now</button></>
        )}
      >
        {retry?.phase === 'confirm' && <p className="text-sm text-slate-600">Before retrying, the app first checks whether this catalogue went live in <b>{retry.row.account.label}</b> after all. This stops a retry from creating a duplicate listing.</p>}
        {retry?.phase === 'reconciling' && <p className="flex items-center gap-2 text-sm text-slate-600"><Spinner className="h-4 w-4" /> Looking for SKU {retry.row.product.sku} in {retry.row.account.label}…</p>}
        {retry?.phase === 'done' && (
          <div className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
            <p className="font-medium">No listing found in this account.</p>
            <p>It is safe to retry. Last error: {retry.row.error}</p>
          </div>
        )}
      </Modal>

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Confirm upload"
        subtitle={confirm && `${confirm.catalogueId} in ${confirm.account.label}`}
        size="sm"
        footer={<><button className="btn-secondary" onClick={() => setConfirm(null)}>Cancel</button><button className="btn-primary" disabled={!listingId.trim()} onClick={() => {
          updateHistory(confirm.id, { status: 'Uploaded', listingId, response: { ...confirm.response, confirmedBy: 'manual', listingId } })
          syncListing(confirm.catalogueId, confirm.accountId, { status: 'Uploaded', listingId })
          toast(`${confirm.id} marked as uploaded.`)
          setConfirm(null); setListingId('')
        }}>Mark as uploaded</button></>}
      >
        <label className="label">Marketplace listing ID *</label>
        <input className="input font-mono" value={listingId} onChange={(e) => setListingId(e.target.value)} />
        <p className="mt-2 text-xs text-slate-500">An upload is only marked successful after you confirm it with the listing ID.</p>
      </Modal>
    </>
  )
}
