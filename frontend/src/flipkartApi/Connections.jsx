import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Toggle from '../components/ui/Toggle.jsx'
import { apiError } from '../api/client.js'
import { formatDate, formatDateTime } from '../utils/format.js'
import { flipkartApi } from './api.js'
import ConnectionStatus from './ConnectionStatus.jsx'

const CONFIRM = {
  disconnect: {
    title: 'Disconnect',
    message: 'The app forgets its access to this store. The saved keys stay, so you can connect again later.',
    label: 'Disconnect',
  },
  remove: {
    title: 'Remove the keys of',
    message: 'The saved Application ID and Secret are deleted from this app. Excel files keep working. To cancel the keys themselves, delete the application in Flipkart.',
    label: 'Remove keys',
  },
}

function KeysForm({ connection, onSave, onCancel, busy }) {
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [errors, setErrors] = useState({})

  const submit = async (e) => {
    e.preventDefault()
    const er = {}
    if (!clientId.trim()) er.clientId = 'Application ID is required'
    if (!clientSecret.trim()) er.clientSecret = 'Application Secret is required'
    setErrors(er)
    if (Object.keys(er).length) return
    setErrors((await onSave({ clientId, clientSecret })) || {})
  }

  const field = (name, label, value, set, props) => {
    const id = `${name}-${connection.accountId}`
    return (
      <div>
        <label className="label" htmlFor={id}>{label}</label>
        <input id={id} className={`input ${errors[name] ? 'input-error' : ''}`} value={value} onChange={(e) => set(e.target.value)} {...props} />
        {errors[name] && <p className="mt-1 text-xs text-red-600">{errors[name]}</p>}
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
      <p className="text-sm text-slate-700 sm:col-span-2">Keys for <b>{connection.label}</b> (seller ID {connection.sellerId})</p>
      {field('clientId', 'Application ID', clientId, setClientId, { autoComplete: 'off' })}
      {field('clientSecret', 'Application Secret', clientSecret, setClientSecret, { type: 'password', autoComplete: 'new-password' })}
      <div className="flex justify-end gap-3 sm:col-span-2">
        {onCancel && <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>}
        <button className="btn-primary" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Save and test</button>
      </div>
    </form>
  )
}

function ConnectionCard({ connection: c, reload }) {
  const { saveAccountCredentials, removeAccountCredentials } = useApp()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(null) // 'disconnect' | 'remove'

  const runTest = async () => {
    const r = await flipkartApi.test(c.accountId)
    if (r.status === 'connected') toast(`${c.label} is connected to Flipkart.`)
    else toast(r.message, 'error', `${c.label} is not connected`)
  }
  // Whatever happens, show the state the server has now.
  const run = async (work) => {
    setBusy(true)
    try {
      await work()
    } catch (err) {
      toast(apiError(err).message, 'error')
    } finally {
      await reload()
      setBusy(false)
    }
  }

  const save = async (keys) => {
    setBusy(true)
    try {
      await saveAccountCredentials(c.accountId, keys)
    } catch (err) {
      const e = apiError(err)
      toast(e.message, 'error', 'Keys not saved')
      setBusy(false)
      return e.fields
    }
    setEditing(false)
    await run(runTest)
    return null
  }

  const confirmed = async () => {
    const what = confirm
    await run(async () => {
      await flipkartApi.disconnect(c.accountId)
      if (what === 'remove') await removeAccountCredentials(c.accountId)
      toast(what === 'remove' ? `Keys of ${c.label} removed.` : `${c.label} disconnected.`)
    })
    setConfirm(null)
  }

  return (
    <section className="card p-5" aria-label={c.label}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{c.label}</h2>
          <p className="text-xs text-slate-500">Seller ID {c.sellerId}</p>
        </div>
        <ConnectionStatus status={c.status} />
      </div>

      {!c.active && <p className="mt-3 text-sm text-amber-800">This account is switched off. Turn it on in Seller Accounts to connect it.</p>}
      {c.message && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm break-words text-red-700">{c.message}</p>}

      {c.keysSaved && (
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-xs text-slate-500">Application ID</dt><dd className="text-slate-700">{c.applicationIdHint}</dd></div>
          <div><dt className="text-xs text-slate-500">Last tested</dt><dd className="text-slate-700">{formatDateTime(c.lastTestedAt)}</dd></div>
          {c.status === 'connected' && (
            <>
              <div><dt className="text-xs text-slate-500">Valid until</dt><dd className="text-slate-700">{formatDate(c.tokenExpiresAt)}</dd></div>
              <div><dt className="text-xs text-slate-500">Listings found</dt><dd className="text-slate-700">{c.moreListings ? `More than ${c.listingCount}` : c.listingCount}</dd></div>
            </>
          )}
        </dl>
      )}

      {c.active && c.status === 'connected' && (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4" role="group" aria-label={`Price and stock changes for ${c.label}`}>
          <div>
            <p className="text-sm font-medium text-slate-900">Allow price and stock changes</p>
            <p className="text-xs text-slate-500">{c.changesAllowed ? `On. You can change ${c.label}'s listings from this app.` : 'Off. This app can only read this store.'}</p>
          </div>
          <Toggle label="Allow changes on this store" checked={c.changesAllowed} disabled={busy} onChange={(allowed) => run(() => flipkartApi.allowChanges(c.accountId, allowed))} />
        </div>
      )}

      {c.active && (editing || !c.keysSaved) && <KeysForm connection={c} busy={busy} onSave={save} onCancel={c.keysSaved ? () => setEditing(false) : null} />}

      {c.keysSaved && !editing && (
        <div className="mt-5 flex flex-wrap gap-2">
          {c.active && <button className="btn-primary" disabled={busy} onClick={() => run(runTest)}>{busy && <Spinner className="h-4 w-4 text-white" />} Test connection</button>}
          {c.active && <button className="btn-secondary" disabled={busy} onClick={() => setEditing(true)}>Replace keys</button>}
          {c.status === 'connected' && <button className="btn-secondary" disabled={busy} onClick={() => setConfirm('disconnect')}>Disconnect</button>}
          <button className="btn-ghost text-red-700" disabled={busy} onClick={() => setConfirm('remove')}>Remove keys</button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={confirmed}
        loading={busy}
        danger
        title={`${CONFIRM[confirm]?.title} ${c.label}?`}
        message={CONFIRM[confirm]?.message}
        confirmLabel={CONFIRM[confirm]?.label}
      />
    </section>
  )
}

export default function Connections({ connections, reload }) {
  return (
    <>
      <div className="card mb-6 p-5 text-sm text-slate-700">
        <h2 className="text-base font-semibold text-slate-900">Get the keys for each store</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Sign in to that store's Flipkart Seller Dashboard.</li>
          <li>Open <b>Manage Profile</b>, then <b>Developer Access</b>.</li>
          <li>Create a new access and choose a name, such as Catalogue Manager.</li>
          <li>Copy the Application ID and Application Secret into the same store below.</li>
        </ol>
        <p className="mt-3 flex items-start gap-2 text-slate-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          Keys are encrypted before they are saved and are never shown again. Don't send them to anyone. Testing only reads from Flipkart.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {connections.map((c) => <ConnectionCard key={c.accountId} connection={c} reload={reload} />)}
      </div>
    </>
  )
}
