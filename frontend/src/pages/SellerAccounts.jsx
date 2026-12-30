import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Layers, ListChecks, Plus, Pencil, Store, Mail, Phone, MapPin, FileText, PlugZap, Info, KeyRound, ShieldCheck, Trash2, RefreshCw } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import Alert from '../components/ui/Alert.jsx'
import Menu from '../components/ui/Menu.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Modal from '../components/ui/Modal.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Toggle from '../components/ui/Toggle.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { formatDate, formatDateTime } from '../utils/format.js'
import { apiError } from '../api/client.js'
import { accountsApi } from '../api/accounts.js'
import { listingsApi } from '../api/listings.js'

const connectionInfo = {
  csv_only: { label: 'Excel files', dot: 'bg-sky-500' },
  connected: { label: 'API connected', dot: 'bg-green-500' },
  error: { label: 'Needs attention', dot: 'bg-red-500' },
  not_configured: { label: 'Not configured', dot: 'bg-slate-400' },
}

const blank = { marketplace: 'Flipkart', storeName: '', sellerId: '', email: '', phone: '', gstin: '', pickupPincode: '', status: 'active', notes: '', meeshoPhotoListings: false }
const EDITABLE = ['storeName', 'sellerId', 'email', 'phone', 'gstin', 'pickupPincode', 'notes']

// Only send the fields the API accepts (it rejects unknown ones on update).
const payloadFor = (form) => {
  const body = Object.fromEntries(EDITABLE.map((k) => [k, (form[k] ?? '').trim()]))
  if (form.marketplace === 'Meesho') body.meeshoPhotoListings = Boolean(form.meeshoPhotoListings)
  return form.id ? body : { ...body, marketplace: form.marketplace }
}

function AccountForm({ initial, onCancel, onSave, saving }) {
  const [form, setForm] = useState({ ...blank, ...initial })
  const [errors, setErrors] = useState({})
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = (e) => {
    e.preventDefault()
    const er = {}
    if (!form.storeName.trim()) er.storeName = 'Store name is required'
    if (!form.sellerId.trim()) er.sellerId = 'Seller ID is required'
    if (!/^\S+@\S+\.\S+$/.test(form.email)) er.email = 'Enter a valid email'
    if (form.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(form.gstin)) er.gstin = 'GSTIN format looks wrong (15 characters)'
    if (form.pickupPincode && !/^\d{6}$/.test(form.pickupPincode)) er.pickupPincode = 'Pincode must be 6 digits'
    setErrors(er)
    if (Object.keys(er).length) return
    // Server-side validation errors (e.g. seller ID already used) come back per field.
    onSave(form).catch((err) => setErrors(apiError(err).fields || {}))
  }

  const field = (k, label, props = {}) => (
    <div>
      <label className="label" htmlFor={`account-${k}`}>{label}</label>
      <input id={`account-${k}`} aria-invalid={errors[k] ? true : undefined} className={`input ${errors[k] ? 'input-error' : ''}`} value={form[k]} onChange={set(k)} {...props} />
      {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
    </div>
  )

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p className="label">Marketplace</p>
          <div className="grid grid-cols-2 gap-2">
            {['Flipkart', 'Meesho'].map((m) => (
              <button
                type="button"
                key={m}
                disabled={!!initial.id}
                onClick={() => setForm({ ...form, marketplace: m })}
                className={`rounded-lg border px-3 py-2.5 text-sm font-medium disabled:opacity-60 ${
                  form.marketplace === m ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600' : 'border-slate-300 text-slate-700 shadow-xs hover:bg-slate-50'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        {field('storeName', 'Store / display name *', { placeholder: 'e.g. Kanchi Weaves' })}
        {field('sellerId', form.marketplace === 'Flipkart' ? 'Flipkart Seller ID *' : 'Meesho Supplier ID *', { placeholder: 'From your seller panel' })}
        {field('email', 'Registered email *', { type: 'email' })}
        {field('phone', 'Phone')}
        {field('gstin', 'GSTIN', { placeholder: '29ABCDE1234F1Z5' })}
        {field('pickupPincode', 'Pickup pincode')}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="selleraccounts-notes">Notes</label>
          <textarea id="selleraccounts-notes" className="input" rows={2} value={form.notes} onChange={set('notes')} />
        </div>
        {form.marketplace === 'Meesho' && (
          <label className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 text-sm sm:col-span-2">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={Boolean(form.meeshoPhotoListings)} onChange={(e) => setForm({ ...form, meeshoPhotoListings: e.target.checked })} />
            <span>
              <span className="font-medium text-slate-800">Photo listings in this account's Meesho file</span>
              <span className="block text-xs text-slate-500">
                With <b>Make photo listings</b> on New Catalogue, each colour gets one listing per photo: 001 with photo 1 first, 002 with photo 2 first, and so on.
                Off: Meesho gets only 001 of each colour. On: it gets all of them, like Flipkart. Meesho may still treat them as duplicates, so try one design first and check QC.
              </span>
            </span>
          </label>
        )}
        <div className="flex gap-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 sm:col-span-2">
          <Info className="h-4 w-4 shrink-0" />
          Uploads use the marketplace's Excel/CSV files, so no password or API key is needed. If you later get official
          API access, add the keys from the account's Details screen. They are encrypted before being saved on this computer.
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={saving}>
          {saving && <Spinner className="h-4 w-4 text-white" />}
          {initial.id ? 'Save changes' : 'Add account'}
        </button>
      </div>
    </form>
  )
}

function CredentialsPanel({ account, onSave, onRemove }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ clientId: '', clientSecret: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const c = account.credentials || {}
  const idLabel = account.marketplace === 'Flipkart' ? 'Application ID' : 'Client / API ID'

  const submit = async (e) => {
    e.preventDefault()
    const er = {}
    if (!form.clientId.trim()) er.clientId = `${idLabel} is required`
    if (!form.clientSecret.trim()) er.clientSecret = 'Secret is required'
    setErrors(er)
    if (Object.keys(er).length) return
    setBusy(true)
    try {
      await onSave(form)
      setForm({ clientId: '', clientSecret: '' })
      setOpen(false)
    } catch (err) {
      setErrors(apiError(err).fields || {})
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-3">
          <KeyRound className="mt-0.5 h-5 w-5 text-slate-400" />
          <div>
            <p className="text-sm font-medium text-slate-800">API credentials (optional)</p>
            {c.configured ? (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-green-700">
                <ShieldCheck className="h-3.5 w-3.5" /> Saved, encrypted · ID {c.clientIdHint} · {formatDateTime(c.updatedAt)}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-500">Not needed for Excel/CSV uploads. Add only if you have official API access.</p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          {c.configured && (
            <button type="button" className="btn-secondary px-2.5 text-red-600" onClick={() => setConfirmRemove(true)} title="Remove credentials" aria-label="Remove credentials">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {!open && (
            <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
              {c.configured ? 'Replace' : 'Add'}
            </button>
          )}
        </div>
      </div>
      {open && (
        <form onSubmit={submit} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="selleraccounts-id">{idLabel}</label>
            <input id="selleraccounts-id" className={`input ${errors.clientId ? 'input-error' : ''}`} autoComplete="off" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} />
            {errors.clientId && <p className="mt-1 text-xs text-red-600">{errors.clientId}</p>}
          </div>
          <div>
            <label className="label" htmlFor="selleraccounts-secret">Secret</label>
            <input id="selleraccounts-secret" type="password" className={`input ${errors.clientSecret ? 'input-error' : ''}`} autoComplete="new-password" value={form.clientSecret} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} />
            {errors.clientSecret && <p className="mt-1 text-xs text-red-600">{errors.clientSecret}</p>}
          </div>
          <p className="text-xs text-slate-500 sm:col-span-2">
            Encrypted with AES-256 using the key in <code>backend/.env</code>. The secret is never shown again, not even to you.
          </p>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-secondary" onClick={() => { setOpen(false); setErrors({}) }}>Cancel</button>
            <button className="btn-primary" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Save credentials</button>
          </div>
        </form>
      )}
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Remove saved credentials?"
        message="The encrypted keys for this account will be deleted. Excel/CSV uploads keep working."
        confirmLabel="Remove"
        danger
        onConfirm={async () => {
          setConfirmRemove(false)
          await onRemove()
        }}
      />
    </div>
  )
}

export default function SellerAccounts() {
  const {
    accounts, accountsLoading, accountsError, reloadAccounts,
    addAccount, updateAccount, setAccountStatus, saveAccountCredentials, removeAccountCredentials, checkAccountConnection, removeAccount,
  } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [tab, setTab] = useState('All')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null) // account object or blank
  const [viewing, setViewing] = useState(null)
  const [confirmDeactivate, setConfirmDeactivate] = useState(null)
  const [deleting, setDeleting] = useState(null) // { account, usage }
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const list = accounts
    .filter((a) => tab === 'All' || a.marketplace === tab)
    .filter((a) => [a.label, a.storeName, a.sellerId, a.email].join(' ').toLowerCase().includes(q.toLowerCase()))

  // Listing counts per account and status, from the database. If they can't be loaded the page still works
  // and just shows 0.
  const [summary, setSummary] = useState([])
  useEffect(() => {
    let live = true
    listingsApi.summary().then((rows) => live && setSummary(Array.isArray(rows) ? rows : [])).catch(() => live && setSummary([]))
    return () => { live = false }
  }, [accounts.length])
  const countFor = (id, statuses) => summary.filter((r) => r.accountId === id && statuses.includes(r.status)).reduce((n, r) => n + r.count, 0)
  const liveCount = (id) => countFor(id, ['Uploaded'])

  // Latest listings of the account being viewed.
  const [viewListings, setViewListings] = useState(null)
  const viewingId = viewing?.id
  useEffect(() => {
    if (!viewingId) return
    let live = true
    setViewListings(null)
    listingsApi.list({ account: viewingId, limit: 20 }).then((r) => live && setViewListings(r.listings || [])).catch(() => live && setViewListings([]))
    return () => { live = false }
  }, [viewingId])

  // Throws on failure so AccountForm can show the server's field errors.
  const save = async (form) => {
    setSaving(true)
    try {
      if (form.id) {
        const a = await updateAccount(form.id, payloadFor(form))
        toast(`${a.label} updated.`)
      } else {
        const a = await addAccount(payloadFor(form))
        toast(`${a.storeName} (${a.marketplace}) added.`)
      }
      setEditing(null)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
      throw err
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async (a, status) => {
    try {
      await setAccountStatus(a.id, status)
      toast(`${a.label} ${status === 'active' ? 'activated' : 'deactivated'}.`, status === 'active' ? 'success' : 'warning')
    } catch (err) {
      toast(apiError(err).message, 'error')
    }
  }

  // Delete: look first at what is tied to the account, then ask.
  const askDelete = async (a) => {
    try {
      setDeleting({ account: a, usage: await accountsApi.usage(a.id) })
    } catch (err) {
      toast(apiError(err).message, 'error')
    }
  }
  const confirmDelete = async () => {
    const { account: a, usage } = deleting
    if (usage.madeHere > 0) {
      setDeleting(null)
      if (a.status === 'active') changeStatus(a, 'inactive')
      return
    }
    setDeleteBusy(true)
    try {
      const r = await removeAccount(a.id, usage.imported > 0)
      toast(`${a.label} deleted${r.removedListings ? ` with ${r.removedListings} imported listing${r.removedListings === 1 ? '' : 's'}` : ''}.`, 'warning')
      if (viewing?.id === a.id) setViewing(null)
      setDeleting(null)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
    } finally {
      setDeleteBusy(false)
    }
  }

  const toggle = (a) => {
    if (a.status === 'active') setConfirmDeactivate(a)
    else changeStatus(a, 'active')
  }

  const testConnection = async (a) => {
    setTesting(true)
    try {
      const result = await checkAccountConnection(a.id)
      toast(result.message, result.ok ? 'info' : 'warning', 'Check finished')
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      setTesting(false)
    }
  }

  // Keep the details modal in sync with the latest copy from the API.
  const viewingLive = viewing ? accounts.find((a) => a.id === viewing.id) || viewing : null

  return (
    <>
      <PageHeader
        title="Seller Accounts"
        subtitle="Each account has its own ID. Its catalogues are never mixed with another account's."
        actions={<button className="btn-primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> Add account</button>}
      />

      <div className="card overflow-hidden">
        {accounts.length > 0 && (
          <div className="flex flex-col gap-x-6 border-b border-slate-200 px-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-5" role="group" aria-label="Marketplace">
              {['All', 'Flipkart', 'Meesho'].map((t) => (
                <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={`tab -mb-px ${tab === t ? 'tab-active' : ''}`}>
                  {t} <span className="rounded bg-slate-100 px-1.5 text-xs leading-5 text-slate-600">{t === 'All' ? accounts.length : accounts.filter((a) => a.marketplace === t).length}</span>
                </button>
              ))}
            </div>
            <SearchInput value={q} onChange={setQ} placeholder="Search accounts…" className="py-2 sm:w-72" />
          </div>
        )}
        {accountsLoading && accounts.length === 0 ? (
          <div className="flex justify-center py-16"><Spinner className="h-7 w-7 text-indigo-600" /></div>
        ) : accountsError ? (
          <div className="p-4"><Alert title="The accounts could not be loaded" action={<button type="button" className="btn-secondary px-3 py-1.5" onClick={reloadAccounts}><RefreshCw className="h-4 w-4" /> Try again</button>}>{apiError(accountsError).message}</Alert></div>
        ) : accounts.length === 0 ? (
          <EmptyState icon={Store} title="No seller accounts yet" message="Add your first Flipkart or Meesho account to get started."
            action={<button type="button" className="btn-primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> Add account</button>} />
        ) : list.length === 0 ? (
          <EmptyState icon={Store} title="No accounts found" message="Try another search or marketplace." />
        ) : (
          <table className="stack-table w-full">
            <thead>
              <tr><th className="th">Account</th><th className="th">In use</th><th className="th">Connection</th><th className="th">Live listings</th><th className="th">Pending</th><th className="th">Refused</th><th className="th"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const c = connectionInfo[a.connection] || connectionInfo.not_configured
                const bad = countFor(a.id, ['Failed', 'Rejected'])
                return (
                  <tr key={a.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="td stack-title">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="font-semibold text-slate-900">{a.storeName}</h3>
                        <MarketplaceTag marketplace={a.marketplace} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">Seller ID {a.sellerId}</p>
                    </td>
                    <td className="td" data-label="In use">
                      <span className="flex items-center gap-2">
                        <Toggle label={`${a.label} is in use`} checked={a.status === 'active'} onChange={() => toggle(a)} />
                        <span className={a.status === 'active' ? 'text-slate-800' : 'text-slate-500'}>{a.status === 'active' ? 'Active' : 'Inactive'}</span>
                      </span>
                    </td>
                    <td className="td" data-label="Connection"><span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className={`h-2 w-2 rounded-full ${c.dot}`} aria-hidden="true" /> {c.label}</span></td>
                    <td className="td font-semibold text-slate-900" data-label="Live listings">{liveCount(a.id)}</td>
                    <td className="td" data-label="Pending">{countFor(a.id, ['Pending', 'Processing'])}</td>
                    <td className="td" data-label="Refused">{bad ? <Link to={`/listings?account=${a.id}`} className="font-semibold text-red-700 hover:underline">{bad}</Link> : 0}</td>
                    <td className="td stack-actions">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setViewing(a)}>Details</button>
                        <Menu label={`More actions for ${a.label}`} items={[
                          { label: 'Edit', icon: Pencil, onClick: () => setEditing(a) },
                          { label: 'Its catalogues', icon: Layers, onClick: () => navigate(`/catalogues?account=${a.id}`) },
                          { label: 'Its listings', icon: ListChecks, onClick: () => navigate(`/listings?account=${a.id}`) },
                          { label: 'Delete', icon: Trash2, danger: true, onClick: () => askDelete(a) },
                        ]} />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Edit ${editing.label}` : 'Add seller account'} size="lg">
        {editing && <AccountForm key={editing.id || 'new'} initial={editing} onCancel={() => setEditing(null)} onSave={save} saving={saving} />}
      </Modal>

      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewingLive?.label}
        subtitle={viewingLive?.storeName}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => testConnection(viewingLive)} disabled={testing}>
              {testing ? <Spinner className="h-4 w-4" /> : <PlugZap className="h-4 w-4" />} Check connection
            </button>
            <button className="btn-primary" onClick={() => { setEditing(viewingLive); setViewing(null) }}><Pencil className="h-4 w-4" /> Edit</button>
          </>
        }
      >
        {viewingLive && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <MarketplaceTag marketplace={viewingLive.marketplace} />
              <Badge status={viewingLive.status} />
              <span className="text-xs text-slate-500">Internal ID: {viewingLive.id}</span>
              {viewingLive.credentials?.configured && <span className="inline-flex items-center gap-1 text-xs text-green-700"><ShieldCheck className="h-3.5 w-3.5" /> API keys saved</span>}
            </div>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-2 text-slate-700"><Store className="h-4 w-4 text-slate-400" /> {viewingLive.sellerId}</p>
              <p className="flex items-center gap-2 text-slate-700"><Mail className="h-4 w-4 text-slate-400" /> {viewingLive.email}</p>
              <p className="flex items-center gap-2 text-slate-700"><Phone className="h-4 w-4 text-slate-400" /> {viewingLive.phone || '—'}</p>
              <p className="flex items-center gap-2 text-slate-700"><MapPin className="h-4 w-4 text-slate-400" /> Pickup {viewingLive.pickupPincode || '—'}</p>
              <p className="flex items-center gap-2 text-slate-700"><FileText className="h-4 w-4 text-slate-400" /> GSTIN {viewingLive.gstin || '—'}</p>
              <p className="flex items-center gap-2 text-slate-700"><PlugZap className="h-4 w-4 text-slate-400" /> {(connectionInfo[viewingLive.connection] || connectionInfo.not_configured).label}</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                ['Live', countFor(viewingLive.id, ['Uploaded'])],
                ['Pending', countFor(viewingLive.id, ['Pending', 'Processing'])],
                ['Failed', countFor(viewingLive.id, ['Failed', 'Rejected'])],
              ].map(([k, v]) => (
                <div key={k} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-xs text-slate-500">{k}</p>
                  <p className="text-xl font-semibold text-slate-900">{v}</p>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Listings in this account</p>
                <Link to={`/listings?account=${viewingLive.id}`} className="text-xs font-medium text-indigo-700 hover:underline">Open all / import CSV</Link>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
                {viewListings === null && <p className="flex justify-center px-3 py-4"><Spinner className="h-4 w-4 text-slate-400" /></p>}
                {viewListings?.length === 0 && (
                  <div className="flex flex-col items-center gap-2 px-3 py-4 text-center text-xs text-slate-500">
                    <p>No listings imported yet. Until you import them, the duplicate check has nothing to compare against in this account.</p>
                    <Link to={`/listings?account=${viewingLive.id}`} className="btn-secondary px-2.5 py-1 text-xs">Import</Link>
                  </div>
                )}
                {viewListings?.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0">
                    <span className="truncate text-xs">{l.catalogue ? `${l.catalogue.catalogueCode} · ` : ''}{l.sellerSku}</span>
                    <Badge status={l.status} />
                  </div>
                ))}
              </div>
            </div>
            <CredentialsPanel
              key={viewingLive.id}
              account={viewingLive}
              onSave={async (data) => {
                try {
                  await saveAccountCredentials(viewingLive.id, data)
                  toast('Credentials saved and encrypted.')
                } catch (err) {
                  toast(apiError(err).message, 'error', 'Not saved')
                  throw err
                }
              }}
              onRemove={async () => {
                try {
                  await removeAccountCredentials(viewingLive.id)
                  toast('Credentials removed.', 'warning')
                } catch (err) {
                  toast(apiError(err).message, 'error')
                }
              }}
            />
            {viewingLive.notes && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{viewingLive.notes}</p>}
            <p className="text-xs text-slate-400">Added {formatDate(viewingLive.createdAt)} · Last activity {formatDateTime(viewingLive.lastSync)} · Last checked {formatDateTime(viewingLive.lastCheckedAt)}</p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={deleteBusy}
        danger={!deleting?.usage.madeHere}
        title={deleting?.usage.madeHere ? 'This account can’t be deleted' : 'Delete account?'}
        confirmLabel={deleting?.usage.madeHere ? (deleting.account.status === 'active' ? 'Switch it off instead' : 'OK') : deleting?.usage.imported ? 'Delete account and listings' : 'Delete account'}
        message={
          !deleting ? null : deleting.usage.madeHere ? (
            <><b>{deleting.account.label}</b> has {deleting.usage.madeHere} catalogue{deleting.usage.madeHere === 1 ? '' : 's'} or listing{deleting.usage.madeHere === 1 ? '' : 's'} made through this app. They are needed for the duplicate check, so the account is kept. You can switch it off to hide it.</>
          ) : (
            <><b>{deleting.account.storeName}</b> ({deleting.account.marketplace}) will be removed for good
              {deleting.usage.imported ? <>, together with its <b>{deleting.usage.imported} imported listing{deleting.usage.imported === 1 ? '' : 's'}</b></> : null}. This can’t be undone.</>
          )
        }
      />

      <ConfirmDialog
        open={!!confirmDeactivate}
        onClose={() => setConfirmDeactivate(null)}
        title="Deactivate account?"
        message={<>
          <b>{confirmDeactivate?.label}</b> will be hidden from bulk upload. Its existing catalogues and history stay as
          they are.
        </>}
        confirmLabel="Deactivate"
        danger
        onConfirm={() => {
          changeStatus(confirmDeactivate, 'inactive')
          setConfirmDeactivate(null)
        }}
      />
    </>
  )
}
