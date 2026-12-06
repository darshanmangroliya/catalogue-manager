import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Pencil, Copy, Trash2, ScanSearch, UploadCloud, Layers, Eye } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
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
import useFakeLoading from '../utils/useFakeLoading.js'
import { formatDateTime, formatINR, shortLabel } from '../utils/format.js'

const chipTone = {
  Uploaded: 'bg-green-100 text-green-800',
  Pending: 'bg-yellow-100 text-yellow-800',
  Processing: 'bg-indigo-100 text-indigo-800',
  Failed: 'bg-red-100 text-red-800',
  Rejected: 'bg-rose-100 text-rose-800',
}

export default function Catalogues() {
  const { catalogues, accounts, productById, accountById, duplicateCatalogue, deleteCatalogues } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const loading = useFakeLoading()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [status, setStatus] = useState('All')
  const [account, setAccount] = useState('')
  const [selected, setSelected] = useState([])
  const [confirm, setConfirm] = useState(null) // { ids }
  const [mapping, setMapping] = useState(null)

  const withProduct = useMemo(
    () => catalogues.map((c) => ({ ...c, product: productById(c.productId) })).filter((c) => c.product),
    [catalogues, productById],
  )

  const list = withProduct
    .filter((c) => status === 'All' || c.status === status)
    .filter((c) => !account || c.listings.some((l) => l.accountId === account))
    .filter((c) => (c.id + ' ' + c.product.name + ' ' + c.product.sku).toLowerCase().includes(q.toLowerCase()))

  const counts = Object.fromEntries(['All', ...ALL_STATUSES].map((s) => [s, s === 'All' ? withProduct.length : withProduct.filter((c) => c.status === s).length]))
  const allChecked = list.length > 0 && list.every((c) => selected.includes(c.id))
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const selectedDrafts = selected.filter((id) => catalogues.find((c) => c.id === id)?.status === 'Draft')

  return (
    <>
      <PageHeader
        title="Catalogues"
        subtitle="Every catalogue and where it is listed, account by account"
        actions={<Link to="/catalogues/new" className="btn-primary"><Plus className="h-4 w-4" /> New catalogue</Link>}
      />

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {['All', ...ALL_STATUSES].map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap ${
              status === s ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {s} <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{counts[s]}</span>
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Search by catalogue ID, name or SKU…" className="lg:w-80" />
          <Select className="lg:w-60" value={account} onChange={setAccount} options={accounts.map((a) => ({ value: a.id, label: a.label }))} placeholder="Listed in any account" isClearable />
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              <span className="text-sm text-slate-600">{selected.length} selected</span>
              <button className="btn-secondary" onClick={() => navigate('/bulk-upload', { state: { selected } })}><UploadCloud className="h-4 w-4" /> Upload</button>
              <button className="btn-secondary" onClick={() => navigate(`/duplicates?cat=${selected[0]}`)}><ScanSearch className="h-4 w-4" /> Check duplicates</button>
              <button className="btn-danger" disabled={!selectedDrafts.length} title="Only drafts can be deleted" onClick={() => setConfirm({ ids: selectedDrafts })}>
                <Trash2 className="h-4 w-4" /> Delete drafts ({selectedDrafts.length})
              </button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="th w-10"><input type="checkbox" className="rounded border-slate-300" checked={allChecked} onChange={() => setSelected(allChecked ? [] : list.map((c) => c.id))} /></th>
                <th className="th">Catalogue</th>
                <th className="th">Status</th>
                <th className="th">Price</th>
                <th className="th">Accounts</th>
                <th className="th">Updated</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={7} cols={7} />
              ) : list.length === 0 ? (
                <tr><td colSpan={7}><EmptyState icon={Layers} title="No catalogues found" message="Try another status tab or search." /></td></tr>
              ) : (
                list.map((c) => (
                  <tr key={c.id} className={`border-t border-slate-100 hover:bg-slate-50 ${selected.includes(c.id) ? 'bg-indigo-50/40' : ''}`}>
                    <td className="td"><input type="checkbox" className="rounded border-slate-300" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} /></td>
                    <td className="td">
                      <div className="flex items-center gap-3">
                        <ProductThumb product={c.product} />
                        <div className="min-w-0">
                          <p className="max-w-xs truncate font-medium text-slate-900">{c.product.name}</p>
                          <p className="font-mono text-xs text-slate-500">{c.id} · {c.product.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="td">
                      <Badge status={c.status} />
                      {c.possibleMatches?.length > 0 && <p className="mt-1 text-[11px] text-amber-700">{c.possibleMatches.length} possible duplicate</p>}
                    </td>
                    <td className="td">{formatINR(c.product.price)}</td>
                    <td className="td">
                      <button className="flex flex-wrap gap-1" onClick={() => setMapping(c)} title="View account mapping">
                        {c.listings.length === 0 && <span className="text-xs text-slate-400">Not uploaded</span>}
                        {c.listings.map((l) => {
                          const a = accountById(l.accountId)
                          return a && (
                            <span key={l.accountId} title={`${a.label}: ${l.status}`} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${chipTone[l.status]}`}>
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
                        <button className="btn-ghost px-2" title="Duplicate as new draft" onClick={() => { const id = duplicateCatalogue(c.id); toast(`Copied to new draft ${id}. Change its SKU before uploading.`) }}><Copy className="h-4 w-4" /></button>
                        <button className="btn-ghost px-2" title="Check duplicates" onClick={() => navigate(`/duplicates?cat=${c.id}`)}><ScanSearch className="h-4 w-4" /></button>
                        <button className="btn-ghost px-2 text-red-600 hover:bg-red-50 disabled:text-slate-300" title={c.status === 'Draft' ? 'Delete draft' : 'Only drafts can be deleted'} disabled={c.status !== 'Draft'} onClick={() => setConfirm({ ids: [c.id] })}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!loading && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
            <span>Showing {list.length} of {withProduct.length}</span>
            <div className="flex items-center gap-3 text-xs">
              {Object.entries(chipTone).map(([s, cls]) => <span key={s} className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded ${cls}`} />{s}</span>)}
            </div>
          </div>
        )}
      </div>

      <Modal open={!!mapping} onClose={() => setMapping(null)} title={`Account mapping · ${mapping?.id}`} subtitle={mapping?.product?.name} size="lg">
        {mapping && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50"><tr><th className="th">Seller account</th><th className="th">Seller SKU</th><th className="th">Listing ID</th><th className="th">Status</th></tr></thead>
              <tbody>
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
            <p className="mt-3 text-xs text-slate-500">Each row is a separate mapping record. A listing in one account never affects another account.</p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={`Delete ${confirm?.ids.length} draft(s)?`}
        message="Drafts are removed permanently. Catalogues that were already uploaded cannot be deleted here."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          deleteCatalogues(confirm.ids)
          setSelected((s) => s.filter((x) => !confirm.ids.includes(x)))
          toast(`${confirm.ids.length} draft(s) deleted.`, 'warning')
          setConfirm(null)
        }}
      />
    </>
  )
}
