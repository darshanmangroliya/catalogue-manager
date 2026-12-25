import { useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink } from 'lucide-react'
import Spinner from './ui/Spinner.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { photoHostingApi } from '../api/templates.js'

// Cloudinary keys, so the New Catalogue screen can turn photos into the web links marketplaces need.
export default function PhotoHostingSettings() {
  const toast = useToast()
  const [status, setStatus] = useState(null)
  const [form, setForm] = useState({ cloudName: '', apiKey: '', apiSecret: '' })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => { photoHostingApi.get().then(setStatus).catch(() => setStatus({ configured: false })) }, [])
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      setStatus(await photoHostingApi.save(form))
      setForm({ cloudName: '', apiKey: '', apiSecret: '' })
      setEditing(false)
      toast('Cloudinary is connected. You can now add photos on the New Catalogue screen.')
    } catch (err) {
      const { message, fields } = apiError(err)
      setErrors(fields || {})
      toast(message, 'error', 'Not connected')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <h2 className="text-base font-semibold text-slate-900">Photo hosting (Cloudinary)</h2>
      <p className="mt-1 text-sm text-slate-500">
        Meesho and Flipkart need each photo as a web link. The app uploads your photos to your own free Cloudinary account and puts the links in the file for you.
      </p>

      {status === null ? (
        <div className="py-6"><Spinner /></div>
      ) : status.configured && !editing ? (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="h-4 w-4" /> Connected to Cloudinary</p>
          <p className="mt-1">Cloud name: <b>{status.cloudName}</b> · API Key: {status.apiKeyHint}</p>
          <button className="btn-secondary mt-3" onClick={() => setEditing(true)}>Change keys</button>
        </div>
      ) : (
        <>
          <ol className="mt-4 list-decimal space-y-1 rounded-md bg-slate-50 p-4 pl-8 text-sm text-slate-700">
            <li>Open <a className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline" href="https://cloudinary.com/users/register_free" target="_blank" rel="noreferrer">cloudinary.com/users/register_free <ExternalLink className="h-3 w-3" /></a> and sign up (free, no card needed).</li>
            <li>After signing in, open <b>Settings</b> (gear icon, bottom left) → <b>API Keys</b>. Your <b>Cloud name</b> is shown at the top of that page.</li>
            <li>Copy the <b>Cloud name</b>, the <b>API Key</b> and the <b>API Secret</b> (click the eye icon to show it) into the boxes below, then press Connect.</li>
          </ol>
          <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-3">
            {[['cloudName', 'Cloud name'], ['apiKey', 'API Key'], ['apiSecret', 'API Secret']].map(([k, label]) => (
              <div key={k}>
                <label className="label" htmlFor={`ch-${k}`}>{label}</label>
                <input id={`ch-${k}`} className={`input ${errors[k] ? 'input-error' : ''}`} value={form[k]} onChange={set(k)}
                  type={k === 'apiSecret' ? 'password' : 'text'} autoComplete="off" spellCheck={false} />
                {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
              </div>
            ))}
            <div className="flex gap-2 sm:col-span-3">
              <button className="btn-primary" type="submit" disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} Connect</button>
              {status.configured && <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>}
            </div>
          </form>
          <p className="mt-3 text-xs text-slate-500">The API Secret is stored encrypted and is never shown again.</p>
        </>
      )}
    </>
  )
}
