import { useState } from 'react'
import { Plus, Pencil, Eye, Store, Mail, Phone, MapPin, FileText, PlugZap, Info } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Modal from '../components/ui/Modal.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Toggle from '../components/ui/Toggle.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import SearchInput from '../components/ui/SearchInput.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { formatDate, formatDateTime, sleep } from '../utils/format.js'

const connectionInfo = {
  csv_only: { label: 'CSV / Excel export', cls: 'text-sky-700 bg-sky-50', dot: 'bg-sky-500' },
  connected: { label: 'API connected', cls: 'text-green-700 bg-green-50', dot: 'bg-green-500' },
  error: { label: 'Needs attention', cls: 'text-red-700 bg-red-50', dot: 'bg-red-500' },
  not_configured: { label: 'Not configured', cls: 'text-slate-600 bg-slate-100', dot: 'bg-slate-400' },
}

const blank = { marketplace: 'Flipkart', storeName: '', sellerId: '', email: '', phone: '', gstin: '', pickupPincode: '', status: 'active', notes: '' }

function AccountForm({ initial, onCancel, onSave, saving }) {
  const [form, setForm] = useState(initial)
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
    if (!Object.keys(er).length) onSave(form)
  }

  const field = (k, label, props = {}) => (
    <div>
      <label className="label">{label}</label>
      <input className={`input ${errors[k] ? 'input-error' : ''}`} value={form[k]} onChange={set(k)} {...props} />
      {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
    </div>
  )

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label">Marketplace</label>
          <div className="grid grid-cols-2 gap-2">
            {['Flipkart', 'Meesho'].map((m) => (
              <button
                type="button"
                key={m}
                disabled={!!initial.id}
                onClick={() => setForm({ ...form, marketplace: m })}
                className={`rounded-lg border px-3 py-2.5 text-sm font-medium disabled:opacity-60 ${
                  form.marketplace === m ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-300 text-slate-600'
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
          <label className="label">Notes</label>
          <textarea className="input" rows={2} value={form.notes} onChange={set('notes')} />
        </div>
        <div className="flex gap-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 sm:col-span-2">
          <Info className="h-4 w-4 shrink-0" />
          API keys are not collected in this mockup. Credentials will only be stored (encrypted, on your computer) if an
          official marketplace API is confirmed to be available to you. Until then, accounts use CSV/Excel export.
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

export default function SellerAccounts() {
  const { accounts, catalogues, addAccount, updateAccount } = useApp()
  const toast = useToast()
  const [tab, setTab] = useState('All')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null) // account object or blank
  const [viewing, setViewing] = useState(null)
  const [confirmDeactivate, setConfirmDeactivate] = useState(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const list = accounts
    .filter((a) => tab === 'All' || a.marketplace === tab)
    .filter((a) => [a.label, a.storeName, a.sellerId, a.email].join(' ').toLowerCase().includes(q.toLowerCase()))

  const liveCount = (id) => catalogues.filter((c) => c.listings.some((l) => l.accountId === id && l.status === 'Uploaded')).length

  const save = async (form) => {
    setSaving(true)
    await sleep(700)
    if (form.id) {
      updateAccount(form.id, form)
      toast(`${form.storeName} updated.`)
    } else {
      addAccount(form)
      toast(`${form.marketplace} account “${form.storeName}” added.`)
    }
    setSaving(false)
    setEditing(null)
  }

  const toggle = (a) => {
    if (a.status === 'active') setConfirmDeactivate(a)
    else {
      updateAccount(a.id, { status: 'active' })
      toast(`${a.label} activated.`)
    }
  }

  const testConnection = async (a) => {
    setTesting(true)
    await sleep(1200)
    setTesting(false)
    if (a.connection === 'error') toast('Last catalogue file for this account was rejected. Check upload history.', 'warning', 'Check finished')
    else toast('No API configured. This account uses CSV/Excel export, which needs no connection.', 'info', 'Check finished')
  }

  return (
    <>
      <PageHeader
        title="Seller Accounts"
        subtitle="Each account has its own ID. Its catalogues are never mixed with another account's."
        actions={<button className="btn-primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> Add account</button>}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          {['All', 'Flipkart', 'Meesho'].map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === t ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {t} <span className="ml-1 opacity-70">{t === 'All' ? accounts.length : accounts.filter((a) => a.marketplace === t).length}</span>
            </button>
          ))}
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Search accounts…" className="sm:w-72" />
      </div>

      {list.length === 0 ? (
        <div className="card"><EmptyState icon={Store} title="No accounts found" message="Try another search or add a new account." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => {
            const c = connectionInfo[a.connection]
            return (
              <div key={a.id} className={`card flex flex-col p-5 ${a.status === 'inactive' ? 'opacity-70' : ''}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <MarketplaceTag marketplace={a.marketplace} />
                    <h3 className="mt-2 font-semibold text-slate-900">{a.label}</h3>
                    <p className="text-sm text-slate-500">{a.storeName}</p>
                  </div>
                  <Toggle checked={a.status === 'active'} onChange={() => toggle(a)} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-xs text-slate-500">Seller ID</dt><dd className="font-mono text-xs text-slate-800">{a.sellerId}</dd></div>
                  <div><dt className="text-xs text-slate-500">Live catalogues</dt><dd className="font-semibold text-slate-900">{liveCount(a.id)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Status</dt><dd><Badge status={a.status} /></dd></div>
                  <div><dt className="text-xs text-slate-500">Last activity</dt><dd className="text-slate-700">{a.lastSync ? formatDate(a.lastSync) : '—'}</dd></div>
                </dl>
                <div className={`mt-4 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${c.cls}`}>
                  <span className={`h-2 w-2 rounded-full ${c.dot}`} /> {c.label}
                </div>
                <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
                  <button className="btn-secondary flex-1" onClick={() => setViewing(a)}><Eye className="h-4 w-4" /> Details</button>
                  <button className="btn-secondary flex-1" onClick={() => setEditing(a)}><Pencil className="h-4 w-4" /> Edit</button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Edit ${editing.label}` : 'Add seller account'} size="lg">
        {editing && <AccountForm key={editing.id || 'new'} initial={editing} onCancel={() => setEditing(null)} onSave={save} saving={saving} />}
      </Modal>

      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing?.label}
        subtitle={viewing?.storeName}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => testConnection(viewing)} disabled={testing}>
              {testing ? <Spinner className="h-4 w-4" /> : <PlugZap className="h-4 w-4" />} Check connection
            </button>
            <button className="btn-primary" onClick={() => { setEditing(viewing); setViewing(null) }}><Pencil className="h-4 w-4" /> Edit</button>
          </>
        }
      >
        {viewing && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <MarketplaceTag marketplace={viewing.marketplace} />
              <Badge status={viewing.status} />
              <span className="font-mono text-xs text-slate-500">Internal ID: {viewing.id}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-2 text-slate-700"><Store className="h-4 w-4 text-slate-400" /> {viewing.sellerId}</p>
              <p className="flex items-center gap-2 text-slate-700"><Mail className="h-4 w-4 text-slate-400" /> {viewing.email}</p>
              <p className="flex items-center gap-2 text-slate-700"><Phone className="h-4 w-4 text-slate-400" /> {viewing.phone || '—'}</p>
              <p className="flex items-center gap-2 text-slate-700"><MapPin className="h-4 w-4 text-slate-400" /> Pickup {viewing.pickupPincode || '—'}</p>
              <p className="flex items-center gap-2 text-slate-700"><FileText className="h-4 w-4 text-slate-400" /> GSTIN {viewing.gstin || '—'}</p>
              <p className="flex items-center gap-2 text-slate-700"><PlugZap className="h-4 w-4 text-slate-400" /> {connectionInfo[viewing.connection].label}</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                ['Live', catalogues.filter((c) => c.listings.some((l) => l.accountId === viewing.id && l.status === 'Uploaded')).length],
                ['Pending', catalogues.filter((c) => c.listings.some((l) => l.accountId === viewing.id && ['Pending', 'Processing'].includes(l.status))).length],
                ['Failed', catalogues.filter((c) => c.listings.some((l) => l.accountId === viewing.id && ['Failed', 'Rejected'].includes(l.status))).length],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-3 text-center">
                  <p className="text-xl font-semibold text-slate-900">{v}</p>
                  <p className="text-xs text-slate-500">{k}</p>
                </div>
              ))}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-700">Catalogues in this account</p>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
                {catalogues.filter((c) => c.listings.some((l) => l.accountId === viewing.id)).map((c) => {
                  const l = c.listings.find((x) => x.accountId === viewing.id)
                  return (
                    <div key={c.id} className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-sm last:border-0">
                      <span className="font-mono text-xs">{c.id} · {l.sellerSku}</span>
                      <Badge status={l.status} />
                    </div>
                  )
                })}
              </div>
            </div>
            {viewing.notes && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{viewing.notes}</p>}
            <p className="text-xs text-slate-400">Added {formatDate(viewing.createdAt)} · Last activity {formatDateTime(viewing.lastSync)}</p>
          </div>
        )}
      </Modal>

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
          updateAccount(confirmDeactivate.id, { status: 'inactive' })
          toast(`${confirmDeactivate.label} deactivated.`, 'warning')
          setConfirmDeactivate(null)
        }}
      />
    </>
  )
}
