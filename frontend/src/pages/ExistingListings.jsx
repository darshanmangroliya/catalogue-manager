import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Upload, Plus, Link2, Unlink, Pencil, Trash2, ListChecks, Info } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import Alert from '../components/ui/Alert.jsx'
import Badge from '../components/ui/Badge.jsx'
import Modal from '../components/ui/Modal.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import CataloguePicker from '../components/CataloguePicker.jsx'
import ListingImportModal from '../components/ListingImportModal.jsx'
import { listingsApi } from '../api/listings.js'
import { apiError } from '../api/client.js'
import useDebounced from '../utils/useDebounced.js'
import { formatDate } from '../utils/format.js'

const LIMIT = 50
const STATUSES = ['Uploaded', 'Pending', 'Processing', 'Rejected', 'Failed', 'Duplicate']
const SOURCE = { app: 'Uploaded by app', imported: 'Imported', manual: 'Added by you' }
const emptyForm = { sellerSku: '', listingId: '', marketplaceProductId: '', title: '', status: 'Uploaded' }

// Existing marketplace listings per seller account: what the duplicate check compares against.
export default function ExistingListings() {
  const { accounts, accountsLoading } = useApp()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const accountId = params.get('account') || accounts[0]?.id || ''
  const account = accounts.find((a) => a.id === accountId)
  const [q, setQ] = useState('')
  const search = useDebounced(q)
  const [linked, setLinked] = useState('')
  const [status, setStatus] = useState(STATUSES.includes(params.get('status')) ? params.get('status') : '')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [importing, setImporting] = useState(false)
  const [form, setForm] = useState(null) // { id?, ...fields, catalogue? }
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [linking, setLinking] = useState(null) // listing
  const [linkTo, setLinkTo] = useState(null)
  const [deleting, setDeleting] = useState(null)

  const load = useCallback(async () => {
    if (!accountId) return
    setError(null)
    try {
      setData(await listingsApi.list({ account: accountId, q: search || undefined, linked: linked || undefined, ...(status && { status }), page, limit: LIMIT }))
    } catch (err) {
      setError(apiError(err).message)
    }
  }, [accountId, search, linked, status, page])

  useEffect(() => { load() }, [load])
  useEffect(() => setPage(1), [accountId, search, linked, status])
  const filtersOn = Boolean(search || linked || status)

  const save = async () => {
    if (saving) return
    setSaving(true)
    setFormErrors({})
    try {
      const { id, catalogue, ...fields } = form
      if (id) {
        await listingsApi.update(id, fields)
        toast('Listing saved.')
      } else {
        await listingsApi.create({ ...fields, accountId, catalogueId: catalogue?.value || null })
        toast(`Listing added to ${account.label}.`)
      }
      setForm(null)
      load()
    } catch (err) {
      const e = apiError(err)
      setFormErrors(e.fields || {})
      toast(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const doLink = async () => {
    setSaving(true)
    try {
      await listingsApi.link(linking.id, linkTo.value)
      toast(`Linked to ${linkTo.catalogue.catalogueCode}. Duplicate checks now block it in ${account.label}.`)
      setLinking(null)
      setLinkTo(null)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const unlink = async (l) => {
    try {
      await listingsApi.unlink(l.id)
      toast('Unlinked.')
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    }
  }

  const remove = async () => {
    setSaving(true)
    try {
      await listingsApi.remove(deleting.id)
      toast('Listing deleted.')
      setDeleting(null)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const field = (k, label, props = {}) => (
    <div>
      <label className="label" htmlFor={`listing-${k}`}>{label}</label>
      <input id={`listing-${k}`} aria-invalid={formErrors[k] ? true : undefined} className={`input ${formErrors[k] ? 'input-error' : ''}`} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} />
      {formErrors[k] && <p className="mt-1 text-xs text-red-600">{formErrors[k]}</p>}
    </div>
  )

  if (!accounts.length && accountsLoading) {
    return (
      <div className="flex justify-center py-20"><Spinner className="h-6 w-6 text-indigo-600" /></div>
    )
  }
  if (!accounts.length) {
    return (
      <>
        <PageHeader title="Existing Listings" />
        <div className="card"><EmptyState title="No seller accounts yet" message="Add your Flipkart and Meesho accounts first." action={<Link to="/accounts" className="btn-primary">Seller accounts</Link>} /></div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Existing Listings"
        subtitle="What is already listed in each seller account. Duplicate checks compare against these."
        actions={
          <>
            <button className="btn-secondary" onClick={() => { setFormErrors({}); setForm({ ...emptyForm }) }}><Plus className="h-4 w-4" /> Add listing</button>
            <button className="btn-primary" onClick={() => setImporting(true)}><Upload className="h-4 w-4" /> Import file</button>
          </>
        }
      />

      <div className="card overflow-hidden">
      <div className="grid grid-cols-2 gap-2 border-b border-slate-200 p-3 sm:px-4 xl:flex xl:items-center">
        <div className="max-xl:col-span-2 xl:w-72">
          <Select
            aria-label="Seller account"
            value={accountId}
            onChange={(v) => setParams(v ? { account: v } : {})}
            options={accounts.map((a) => ({ value: a.id, label: `${a.label}${a.storeName && !a.label.includes(a.storeName) ? ` (${a.storeName})` : ''}${a.status === 'inactive' ? ' (inactive)' : ''}` }))}
          />
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Seller SKU, listing ID, FSN or title…" className="max-xl:col-span-2 xl:w-80" />
        <div className="xl:w-44"><Select aria-label="Status" value={status} onChange={setStatus} isClearable placeholder="Any status" options={STATUSES} /></div>
        <div className="xl:w-48">
          <Select aria-label="Linked or not" value={linked} onChange={setLinked} isClearable placeholder="Linked or not" options={[{ value: 'yes', label: 'Linked to a catalogue' }, { value: 'no', label: 'Not linked' }]} />
        </div>
        {account && (
          <p className="text-xs whitespace-nowrap text-slate-500 max-xl:col-span-2 xl:ml-auto">
            <MarketplaceTag marketplace={account.marketplace} short /> Last import: {account.lastSync ? formatDate(account.lastSync) : 'never'}
          </p>
        )}
      </div>
        {error && <div className="p-4"><Alert title="The listings could not be loaded" action={<button type="button" className="btn-secondary px-3 py-1.5" onClick={load}>Try again</button>}>{error}</Alert></div>}
        <div className="md:overflow-x-auto">
          <table className="stack-table w-full">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Seller SKU</th>
                <th className="th">{account?.marketplace === 'Meesho' ? 'Catalog ID / Product ID' : 'Listing ID / FSN'}</th>
                <th className="th md:max-[1200px]:hidden">Title</th>
                <th className="th">Status</th>
                <th className="th">Your catalogue</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!data && !error && <SkeletonRows rows={6} cols={6} />}
              {data?.listings.map((l) => {
                const editable = l.source !== 'app'
                return (
                  <tr key={l.id} className="border-t border-slate-100">
                    <td className="td stack-title">
                      <p className="font-medium break-words text-slate-900 md:min-w-36">{l.sellerSku}</p>
                      <p className="text-xs text-slate-500">{SOURCE[l.source]}</p>
                    </td>
                    <td className="td text-xs" data-label={account?.marketplace === 'Meesho' ? 'Catalog ID / Product ID' : 'Listing ID / FSN'}>
                      {l.listingId || <span className="text-slate-400">—</span>}
                      {l.marketplaceProductId && <p className="text-slate-500">{l.marketplaceProductId}</p>}
                    </td>
                    <td className="td md:max-w-xs md:truncate md:max-[1200px]:hidden" data-label="Title">{l.title || <span className="text-slate-400">—</span>}</td>
                    <td className="td" data-label="Status"><Badge status={l.panelStatus || l.status} /></td>
                    <td className="td" data-label="Your catalogue">
                      {l.catalogue ? (
                        <div>
                          <p className="font-medium text-slate-900">{l.catalogue.catalogueCode}</p>
                          <p className="max-w-[200px] truncate text-xs text-slate-500">{l.catalogue.name}</p>
                        </div>
                      ) : editable ? (
                        <button className="btn-ghost px-2 py-1 text-xs" onClick={() => { setLinkTo(null); setLinking(l) }}><Link2 className="h-3.5 w-3.5" /> Link…</button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="td text-right whitespace-nowrap stack-actions">
                      {editable ? (
                        <>
                          {l.catalogue && <button className="btn-icon" title="Unlink from catalogue" aria-label={`Unlink ${l.sellerSku} from its catalogue`} onClick={() => unlink(l)}><Unlink className="h-4 w-4" /></button>}
                          <button className="btn-icon" title="Edit" aria-label={`Edit ${l.sellerSku}`} onClick={() => { setFormErrors({}); setForm({ id: l.id, sellerSku: l.sellerSku, listingId: l.listingId || '', marketplaceProductId: l.marketplaceProductId || '', title: l.title || '', status: l.status }) }}><Pencil className="h-4 w-4" /></button>
                          <button className="btn-icon text-red-600 hover:bg-red-50 hover:text-red-700" title="Delete" aria-label={`Delete ${l.sellerSku}`} onClick={() => setDeleting(l)}><Trash2 className="h-4 w-4" /></button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">Managed by uploads</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {data && data.total === 0 && (
          <EmptyState
            icon={ListChecks}
            title={filtersOn ? 'No listings match' : `No listings recorded for ${account?.label}`}
            message={filtersOn ? 'Try another search or filter.' : 'Import the listing export from the seller panel so duplicate checks know what is already in this account.'}
            action={!filtersOn && <button className="btn-primary" onClick={() => setImporting(true)}><Upload className="h-4 w-4" /> Import file</button>}
          />
        )}
        {data && data.total > 0 && (
          <div className="flex justify-end border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} />
          </div>
        )}
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        A listing whose seller SKU equals one of your internal SKUs is linked to that catalogue automatically. Link the others yourself when you know which catalogue they are. The duplicate check blocks a catalogue in an account that has its SKU, or a linked catalogue with the same main (first) photo.
      </p>

      <ListingImportModal open={importing} account={account} onClose={() => setImporting(false)} onImported={load} />

      <Modal
        open={!!form}
        onClose={() => !saving && setForm(null)}
        title={form?.id ? 'Edit listing' : `Add a listing to ${account?.label}`}
        subtitle="Record a listing that already exists in the seller panel."
        footer={
          <>
            <button className="btn-secondary" onClick={() => setForm(null)} disabled={saving}>Cancel</button>
            <button className="btn-primary" onClick={save} disabled={saving || !form?.sellerSku?.trim()}>{saving && <Spinner className="h-4 w-4 text-white" />} Save</button>
          </>
        }
      >
        {form && (
          <div className="grid gap-4 sm:grid-cols-2">
            {field('sellerSku', 'Seller SKU *', { className: 'input' })}
            {field('listingId', account?.marketplace === 'Meesho' ? 'Catalog ID' : 'Listing ID', { className: 'input' })}
            {field('marketplaceProductId', account?.marketplace === 'Meesho' ? 'Product ID' : 'FSN', { className: 'input' })}
            <div>
              <label className="label" htmlFor="existinglistings-status">Status</label>
              <Select id="existinglistings-status" value={form.status} onChange={(v) => setForm({ ...form, status: v || 'Uploaded' })} options={STATUSES} />
            </div>
            <div className="sm:col-span-2">{field('title', 'Title on the marketplace')}</div>
            {!form.id && (
              <div className="sm:col-span-2">
                <label className="label" htmlFor="existinglistings-your-catalogue-optional">Your catalogue (optional)</label>
                <CataloguePicker id="existinglistings-your-catalogue-optional" value={form.catalogue || null} onChange={(o) => setForm({ ...form, catalogue: o })} />
                {formErrors.catalogueId && <p className="mt-1 text-xs text-red-600">{formErrors.catalogueId}</p>}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={!!linking}
        onClose={() => !saving && setLinking(null)}
        title="Link to a catalogue"
        subtitle={linking && `Seller SKU ${linking.sellerSku} in ${account?.label}`}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setLinking(null)} disabled={saving}>Cancel</button>
            <button className="btn-primary" onClick={doLink} disabled={saving || !linkTo}>{saving && <Spinner className="h-4 w-4 text-white" />} Link</button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">Choose the catalogue this listing is. The duplicate check will then block uploading that catalogue to {account?.label} again.</p>
        <CataloguePicker value={linkTo} onChange={setLinkTo} />
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        loading={saving}
        danger
        title="Delete this listing record?"
        message={deleting && `Seller SKU ${deleting.sellerSku} will be removed from the app's records for ${account?.label}. Nothing changes in the seller panel. Only do this if the listing no longer exists there.`}
        confirmLabel="Delete"
      />
    </>
  )
}
