import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Download, Trash2, Eye, Pencil, Package } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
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
import useFakeLoading from '../utils/useFakeLoading.js'
import { discountPct, formatDate, formatINR, shortLabel } from '../utils/format.js'
import { downloadCsv, productToRow } from '../utils/csvExport.js'

export default function Products() {
  const { products, catalogues, accounts, accountById, deleteProducts } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const loading = useFakeLoading()
  const [q, setQ] = useState('')
  const [fabric, setFabric] = useState('')
  const [listed, setListed] = useState('')
  const [selected, setSelected] = useState([])
  const [viewing, setViewing] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const fabrics = [...new Set(products.map((p) => p.fabric))].sort()
  const catFor = (pid) => catalogues.find((c) => c.productId === pid)

  const list = useMemo(
    () =>
      products
        .filter((p) => (p.name + ' ' + p.sku + ' ' + p.colour).toLowerCase().includes(q.toLowerCase()))
        .filter((p) => !fabric || p.fabric === fabric)
        .filter((p) => {
          if (!listed) return true
          const n = catFor(p.id)?.listings.filter((l) => l.status === 'Uploaded').length || 0
          return listed === 'yes' ? n > 0 : n === 0
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, catalogues, q, fabric, listed],
  )

  const allChecked = list.length > 0 && list.every((p) => selected.includes(p.id))
  const toggleAll = () => setSelected(allChecked ? [] : list.map((p) => p.id))
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <>
      <PageHeader
        title="Products"
        subtitle="One central record per saree. Marketplace listings are kept separately for each account."
        actions={<Link to="/catalogues/new" className="btn-primary"><Plus className="h-4 w-4" /> Add product</Link>}
      />

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Search by name, SKU or colour…" className="lg:w-80" />
          <Select className="lg:w-48" value={fabric} onChange={setFabric} options={fabrics} placeholder="All fabrics" isClearable />
          <Select
            className="lg:w-64"
            value={listed}
            onChange={setListed}
            options={[{ value: 'yes', label: 'Live in at least one account' }, { value: 'no', label: 'Not live anywhere' }]}
            placeholder="Listed anywhere or not"
            isClearable
          />
          {selected.length > 0 && (
            <div className="flex items-center gap-2 lg:ml-auto">
              <span className="text-sm text-slate-600">{selected.length} selected</span>
              <button
                className="btn-secondary"
                onClick={() => {
                  downloadCsv('products.csv', products.filter((p) => selected.includes(p.id)).map((p) => productToRow(p)))
                  toast(`Exported ${selected.length} products to CSV.`)
                }}
              >
                <Download className="h-4 w-4" /> Export
              </button>
              <button className="btn-danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="bg-slate-50">
              <tr>
                <th className="th w-10"><input type="checkbox" checked={allChecked} onChange={toggleAll} className="rounded border-slate-300" /></th>
                <th className="th">Product</th>
                <th className="th">Fabric / Colour</th>
                <th className="th">Price</th>
                <th className="th">Live in accounts</th>
                <th className="th">Created</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={7} cols={7} />
              ) : list.length === 0 ? (
                <tr><td colSpan={7}><EmptyState icon={Package} title="No products match" message="Change the search or filters." /></td></tr>
              ) : (
                list.map((p) => {
                  const cat = catFor(p.id)
                  const live = cat?.listings.filter((l) => l.status === 'Uploaded') || []
                  return (
                    <tr key={p.id} className={`border-t border-slate-100 hover:bg-slate-50 ${selected.includes(p.id) ? 'bg-indigo-50/40' : ''}`}>
                      <td className="td"><input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} className="rounded border-slate-300" /></td>
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ProductThumb product={p} />
                          <div className="min-w-0">
                            <p className="max-w-xs truncate font-medium text-slate-900">{p.name}</p>
                            <p className="font-mono text-xs text-slate-500">{p.id} · {p.sku}</p>
                          </div>
                        </div>
                      </td>
                      <td className="td">
                        <p>{p.fabric}</p>
                        <p className="flex items-center gap-1.5 text-xs text-slate-500">
                          <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: p.hex }} /> {p.colour}
                        </p>
                      </td>
                      <td className="td">
                        <p className="font-medium text-slate-900">{formatINR(p.price)}</p>
                        <p className="text-xs text-slate-500"><s>{formatINR(p.mrp)}</s> · {discountPct(p.price, p.mrp)}% off</p>
                      </td>
                      <td className="td">
                        <div className="flex flex-wrap gap-1">
                          {live.length === 0 && <span className="text-xs text-slate-400">Not live yet</span>}
                          {live.map((l) => {
                            const a = accountById(l.accountId)
                            return (
                              <span key={l.accountId} title={a.label} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${a.marketplace === 'Flipkart' ? 'bg-blue-50 text-blue-700' : 'bg-fuchsia-50 text-fuchsia-700'}`}>
                                {shortLabel(a)}
                              </span>
                            )
                          })}
                        </div>
                      </td>
                      <td className="td text-slate-500">{formatDate(p.createdAt)}</td>
                      <td className="td">
                        <div className="flex justify-end gap-1">
                          <button className="btn-ghost px-2" title="View" onClick={() => setViewing(p)}><Eye className="h-4 w-4" /></button>
                          <button className="btn-ghost px-2" title="Edit" onClick={() => cat && navigate(`/catalogues/${cat.id}/edit`)}><Pencil className="h-4 w-4" /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        {!loading && <div className="border-t border-slate-200 px-4 py-3 text-sm text-slate-500">Showing {list.length} of {products.length} products</div>}
      </div>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name} subtitle={`${viewing?.id} · ${viewing?.sku}`} size="lg">
        {viewing && (
          <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
            <div className="space-y-2">
              <ProductThumb product={viewing} size="xl" />
              <p className="text-center text-xs text-slate-500">{viewing.images} images</p>
            </div>
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {[
                  ['Fabric', viewing.fabric], ['Colour', viewing.colour], ['Pattern', viewing.pattern], ['Length', `${viewing.length} m`],
                  ['Blouse piece', viewing.blouse], ['Selling price', formatINR(viewing.price)], ['MRP', formatINR(viewing.mrp)],
                  ['HSN / GST', `${viewing.hsn} · ${viewing.gst}%`], ['Weight', `${viewing.weight} g`],
                  ['Package', `${viewing.dims.l} × ${viewing.dims.w} × ${viewing.dims.h} cm`],
                ].map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-slate-800">{v}</dd></div>
                ))}
              </dl>
              <p className="text-sm text-slate-600">{viewing.description}</p>
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">Listing in each account</p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {accounts.map((a) => {
                    const l = catFor(viewing.id)?.listings.find((x) => x.accountId === a.id)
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
        message="This removes the central product and its catalogue from this app. Listings already live on Flipkart or Meesho are not touched."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          deleteProducts(selected)
          toast(`${selected.length} product(s) deleted.`, 'warning')
          setSelected([])
          setConfirmDelete(false)
        }}
      />
    </>
  )
}
