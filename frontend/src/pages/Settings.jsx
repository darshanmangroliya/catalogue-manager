import { useState } from 'react'
import { User, PlugZap, ScanSearch, Image as ImageIcon, Bell, Database, Save, Download, Upload } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { apiError } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import Toggle from '../components/ui/Toggle.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import { sleep } from '../utils/format.js'

const TABS = [
  ['profile', 'Profile & security', User],
  ['integrations', 'Marketplace integrations', PlugZap],
  ['duplicates', 'Duplicate rules', ScanSearch],
  ['images', 'Image processing', ImageIcon],
  ['notifications', 'Notifications', Bell],
  ['data', 'Data & backup', Database],
]

function Row({ title, desc, children }) {
  return (
    <div className="flex flex-col gap-2 border-b border-slate-100 py-4 last:border-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="max-w-lg">
        <p className="text-sm font-medium text-slate-800">{title}</p>
        {desc && <p className="text-xs text-slate-500">{desc}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export default function Settings() {
  const { user, updateProfile, changePassword } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('profile')
  const [saving, setSaving] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [s, setS] = useState({
    name: user?.name || '', email: user?.email || '', current: '', next: '', confirm: '',
    sessionHours: '8',
    skuMatch: true, listingMatch: true, imageHash: true, titleSimilarity: true, similarityThreshold: 85, blockPossible: false,
    maxWidth: '1500', quality: 80, format: 'jpeg', minRes: '1000', maxMb: '5',
    notifyFailed: true, notifyPending: true, notifyDuplicate: true, dailySummary: false,
    autoBackup: true, backupPath: 'C:\\CatalogueManager\\backups',
  })
  const [errors, setErrors] = useState({})
  const set = (k) => (v) => setS({ ...s, [k]: v?.target ? v.target.value : v })

  const [savingPw, setSavingPw] = useState(false)

  // Name and email save on their own. The password fields are ignored here, even if the browser auto-filled them.
  const saveProfile = async () => {
    const e = {}
    if (!s.name.trim()) e.name = 'Name is required'
    if (!/^\S+@\S+\.\S+$/.test(s.email.trim())) e.email = 'Enter a valid email'
    setErrors(e)
    if (Object.keys(e).length) return toast('Fix the highlighted fields.', 'error')
    if (s.name.trim() === user.name && s.email.trim().toLowerCase() === user.email) return toast('Nothing to save.', 'info')
    setSaving(true)
    try {
      await updateProfile({ name: s.name, email: s.email })
      toast('Profile saved.')
    } catch (err) {
      const { message, fields = {} } = apiError(err)
      setErrors({ name: fields.name, email: fields.email })
      toast(message, 'error', 'Not saved')
    } finally {
      setSaving(false)
    }
  }

  // Changing the password is a separate action with its own button.
  const savePassword = async () => {
    const e = {}
    if (!s.current) e.current = 'Enter your current password'
    if (s.next.length < 8) e.next = 'At least 8 characters'
    if (s.next !== s.confirm) e.confirm = 'Passwords do not match'
    setErrors(e)
    if (Object.keys(e).length) return toast('Fix the highlighted fields.', 'error')
    setSavingPw(true)
    try {
      await changePassword({ currentPassword: s.current, newPassword: s.next })
      setS((x) => ({ ...x, current: '', next: '', confirm: '' }))
      toast('Password changed. Other browsers have been signed out.')
    } catch (err) {
      const { message, fields = {} } = apiError(err)
      setErrors({ current: fields.currentPassword, next: fields.newPassword })
      toast(message, 'error', 'Password not changed')
    } finally {
      setSavingPw(false)
    }
  }

  // The other tabs are still preview-only; their settings are stored in later phases.
  const save = async () => {
    setSaving(true)
    await sleep(500)
    setSaving(false)
    toast('Preview only: this setting is saved for real in a later phase.', 'info')
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Preferences for this app. Everything stays on your computer." />
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav className="card h-fit p-2">
          {TABS.map(([k, label, Icon]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium ${tab === k ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'}`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>

        <div className="card p-5">
          {tab === 'profile' && (
            <>
              <h2 className="font-semibold text-slate-900">Profile</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label">Name</label>
                  <input className={`input ${errors.name ? 'input-error' : ''}`} value={s.name} onChange={set('name')} />
                  {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
                </div>
                <div>
                  <label className="label">Email (used to sign in)</label>
                  <input className={`input ${errors.email ? 'input-error' : ''}`} value={s.email} onChange={set('email')} />
                  {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button className="btn-primary" onClick={saveProfile} disabled={saving}>
                  {saving ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Save profile
                </button>
              </div>
              <h2 className="mt-8 font-semibold text-slate-900">Change password</h2>
              <p className="mt-1 text-sm text-slate-500">Optional. Leave these empty if you only want to change your name or email.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {[['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['confirm', 'Confirm new password', 'new-password']].map(([k, l, ac]) => (
                  <div key={k}>
                    <label className="label">{l}</label>
                    <input type="password" autoComplete={ac} className={`input ${errors[k] ? 'input-error' : ''}`} value={s[k]} onChange={set(k)} />
                    {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button className="btn-secondary" onClick={savePassword} disabled={savingPw}>
                  {savingPw && <Spinner className="h-4 w-4" />} Change password
                </button>
              </div>
              <Row title="Stay signed in for" desc="Preview only for now. Sign-in lasts 8 hours, or 7 days with Remember me.">
                <Select
                  className="w-40"
                  value={s.sessionHours}
                  onChange={set('sessionHours')}
                  options={[{ value: '1', label: '1 hour' }, { value: '8', label: '8 hours' }, { value: '24', label: '24 hours' }, { value: '168', label: '7 days' }]}
                />
              </Row>
            </>
          )}

          {tab === 'integrations' && (
            <>
              <h2 className="font-semibold text-slate-900">Marketplace integrations</h2>
              <p className="mt-1 text-sm text-slate-500">The app will only connect through official, permitted channels. Until an official API is confirmed for your accounts, uploads use Excel/CSV files that you upload yourself.</p>
              <div className="mt-4 space-y-3">
                {[
                  ['Flipkart', 'API access not verified yet', 'We will check whether Flipkart’s official seller API covers creating new listings, who can get access, and whether it is free, before Phase 5.', 'bg-blue-50 text-blue-700'],
                  ['Meesho', 'API access not verified yet', 'We will check whether Meesho offers an official supplier API for catalogue upload. If not, the Excel/CSV route stays the default.', 'bg-fuchsia-50 text-fuchsia-700'],
                ].map(([m, status, desc, cls]) => (
                  <div key={m} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-md px-2 py-0.5 text-sm font-semibold ${cls}`}>{m}</span>
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">{status}</span>
                    </div>
                    <p className="mt-2 text-sm text-slate-600">{desc}</p>
                    <div className="mt-3 flex items-center gap-2 text-sm text-green-700"><span className="h-2 w-2 rounded-full bg-green-500" /> Excel / CSV export: available, free</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'duplicates' && (
            <>
              <h2 className="font-semibold text-slate-900">Duplicate detection rules</h2>
              <p className="mt-1 text-sm text-slate-500">These run separately for each seller account.</p>
              <Row title="Match on internal / seller SKU" desc="Same SKU in the same account means Already Exists"><Toggle checked={s.skuMatch} onChange={set('skuMatch')} /></Row>
              <Row title="Match on marketplace listing ID" desc="Uses listing IDs you confirmed after upload"><Toggle checked={s.listingMatch} onChange={set('listingMatch')} /></Row>
              <Row title="Image hash comparison" desc="Flags the same photo used under a different SKU as Possible Duplicate"><Toggle checked={s.imageHash} onChange={set('imageHash')} /></Row>
              <Row title="Title similarity warning" desc="A similar name alone is never treated as proof"><Toggle checked={s.titleSimilarity} onChange={set('titleSimilarity')} /></Row>
              <Row title={`Similarity threshold: ${s.similarityThreshold}%`} desc="Above this, a match is shown as Possible Duplicate">
                <input type="range" min="60" max="99" value={s.similarityThreshold} onChange={(e) => set('similarityThreshold')(Number(e.target.value))} className="w-48 accent-indigo-600" />
              </Row>
              <Row title="Block possible duplicates by default" desc="If off, they are excluded until you review them"><Toggle checked={s.blockPossible} onChange={set('blockPossible')} /></Row>
            </>
          )}

          {tab === 'images' && (
            <>
              <h2 className="font-semibold text-slate-900">Image processing</h2>
              <p className="mt-1 text-sm text-slate-500">Done on your computer with Sharp (free, open source). Images are stored in a local folder.</p>
              <Row title="Resize longest side to" desc="Pixels"><input className="input w-32" value={s.maxWidth} onChange={set('maxWidth')} /></Row>
              <Row title={`Compression quality: ${s.quality}`} desc="Lower means smaller files"><input type="range" min="50" max="100" value={s.quality} onChange={(e) => set('quality')(Number(e.target.value))} className="w-48 accent-indigo-600" /></Row>
              <Row title="Output format"><Select className="w-32" value={s.format} onChange={set('format')} options={[{ value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WEBP' }, { value: 'png', label: 'PNG' }]} /></Row>
              <Row title="Minimum resolution" desc="Reject images smaller than this (pixels)"><input className="input w-32" value={s.minRes} onChange={set('minRes')} /></Row>
              <Row title="Maximum upload size" desc="MB per image"><input className="input w-32" value={s.maxMb} onChange={set('maxMb')} /></Row>
            </>
          )}

          {tab === 'notifications' && (
            <>
              <h2 className="font-semibold text-slate-900">Notifications</h2>
              <p className="mt-1 text-sm text-slate-500">Shown inside the app (no email service needed).</p>
              <Row title="Failed or rejected uploads"><Toggle checked={s.notifyFailed} onChange={set('notifyFailed')} /></Row>
              <Row title="Uploads waiting for confirmation"><Toggle checked={s.notifyPending} onChange={set('notifyPending')} /></Row>
              <Row title="Possible duplicates found"><Toggle checked={s.notifyDuplicate} onChange={set('notifyDuplicate')} /></Row>
              <Row title="Daily summary on dashboard"><Toggle checked={s.dailySummary} onChange={set('dailySummary')} /></Row>
            </>
          )}

          {tab === 'data' && (
            <>
              <h2 className="font-semibold text-slate-900">Data & backup</h2>
              <Row title="Automatic daily backup" desc="Copies the local database and images to a folder"><Toggle checked={s.autoBackup} onChange={set('autoBackup')} /></Row>
              <Row title="Backup folder"><input className="input w-72 font-mono text-xs" value={s.backupPath} onChange={set('backupPath')} /></Row>
              <Row title="Backup now"><button className="btn-secondary" onClick={() => toast('Backup created (mock).')}><Download className="h-4 w-4" /> Create backup</button></Row>
              <Row title="Restore from backup"><button className="btn-secondary" onClick={() => toast('Restore is available in the real app.', 'info')}><Upload className="h-4 w-4" /> Choose file</button></Row>
              <Row title="Reset sample data" desc="Reloads the mockup's sample data"><button className="btn-danger" onClick={() => setConfirmReset(true)}>Reset</button></Row>
            </>
          )}

          {tab !== 'data' && tab !== 'integrations' && tab !== 'profile' && (
            <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
              <button className="btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Save changes</button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset sample data?"
        message="All changes you made while exploring the mockup will be lost."
        confirmLabel="Reset"
        danger
        onConfirm={() => window.location.reload()}
      />
    </>
  )
}
