import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { User, PlugZap, ScanSearch, Image as ImageIcon, Bell, Database, Save, Download, Upload, Cloud, Ban } from 'lucide-react'
import PhotoHostingSettings from '../components/PhotoHostingSettings.jsx'
import MeeshoWordsSettings from '../components/MeeshoWordsSettings.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { apiError } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import Alert from '../components/ui/Alert.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import Select from '../components/ui/Select.jsx'
import Toggle from '../components/ui/Toggle.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import useCurrentInView from '../utils/useCurrentInView.js'

const TABS = [
  ['profile', 'Profile & security', User],
  ['photos', 'Photo hosting', Cloud],
  ['meesho-words', 'Listing words', Ban],
  ['integrations', 'Marketplace integrations', PlugZap],
  ['duplicates', 'Duplicate rules', ScanSearch],
  ['images', 'Image processing', ImageIcon],
  ['notifications', 'Notifications', Bell],
  ['data', 'Data & backup', Database],
]

// Screens drawn for a later version. Nothing on them is saved yet, so they are shown but can't be changed.
const PLANNED = ['images', 'notifications', 'data']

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
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState(TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'profile')
  const openTab = (k) => { setTab(k); setErrors({}); setParams(k === 'profile' ? {} : { tab: k }, { replace: true }) }
  const tabs = useCurrentInView(tab)
  const [saving, setSaving] = useState(false)
  const [s, setS] = useState({
    name: user?.name || '', email: user?.email || '', current: '', next: '', confirm: '',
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


  return (
    <>
      <PageHeader title="Settings" subtitle="Your profile, photo hosting, listing words and rules" />
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav ref={tabs} aria-label="Settings" className="card flex h-fit gap-0.5 overflow-x-auto p-1.5 lg:block">
          {TABS.map(([k, label, Icon]) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => openTab(k)} className={`flex w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium max-lg:w-auto ${tab === k ? 'bg-slate-100 text-slate-900 [&>svg]:text-indigo-600' : 'text-slate-600 hover:bg-slate-50 [&>svg]:text-slate-400'}`}>
              <Icon className="h-4 w-4 shrink-0" /> <span className="whitespace-nowrap">{label}</span>{PLANNED.includes(k) && <span className="ml-auto rounded bg-slate-100 px-1.5 text-xs font-medium text-slate-600">Planned</span>}
            </button>
          ))}
        </nav>

        <div className="card min-w-0 p-4 sm:p-6">
          {PLANNED.includes(tab) && <Alert tone="info" className="mb-5" title="Planned, not working yet">These settings are not connected to the app, so they can't be changed here. {tab === 'data' ? 'Until then, back up by copying the backend\\uploads folder and running mongodump.' : 'The app works with its normal values.'}</Alert>}
          {tab === 'profile' && (
            <>
              <h2 className="text-base font-semibold text-slate-900">Profile</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="settings-name">Name</label>
                  <input id="settings-name" className={`input ${errors.name ? 'input-error' : ''}`} value={s.name} onChange={set('name')} />
                  {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="settings-email-used-to-sign-in">Email (used to sign in)</label>
                  <input id="settings-email-used-to-sign-in" className={`input ${errors.email ? 'input-error' : ''}`} value={s.email} onChange={set('email')} />
                  {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                </div>
              </div>
              <div className="mt-4 flex justify-end">
                <button className="btn-primary" onClick={saveProfile} disabled={saving}>
                  {saving ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Save profile
                </button>
              </div>
              <h2 className="mt-8 text-base font-semibold text-slate-900">Change password</h2>
              <p className="mt-1 text-sm text-slate-500">Optional. Leave these empty if you only want to change your name or email.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {[['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['confirm', 'Confirm new password', 'new-password']].map(([k, l, ac]) => (
                  <div key={k}>
                    <label className="label" htmlFor={`settings-${k}`}>{l}</label>
                    <input id={`settings-${k}`} type="password" autoComplete={ac} className={`input ${errors[k] ? 'input-error' : ''}`} value={s[k]} onChange={set(k)} />
                    {errors[k] && <p className="mt-1 text-xs text-red-600">{errors[k]}</p>}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button className="btn-secondary" onClick={savePassword} disabled={savingPw}>
                  {savingPw && <Spinner className="h-4 w-4" />} Change password
                </button>
              </div>
              <Row title="How long you stay signed in" desc="7 days when you tick Remember me on the sign-in page."><span className="text-sm font-medium text-slate-700">8 hours</span></Row>
            </>
          )}

          {tab === 'photos' && <PhotoHostingSettings />}
          {tab === 'meesho-words' && <MeeshoWordsSettings />}

          {tab === 'integrations' && (
            <>
              <h2 className="text-base font-semibold text-slate-900">Marketplace integrations</h2>
              <p className="mt-1 text-sm text-slate-500">The app will only connect through official, permitted channels. Neither marketplace lets an app create new listings, so you upload the Excel files yourself and track them on Catalogues.</p>
              <div className="mt-4 space-y-3">
                {[
                  ['Flipkart', 'Checked: can’t create listings', 'Flipkart’s free Seller API only works on listings that already exist (price, stock, on/off). Every new saree still goes through the Excel template upload in Seller Hub.', 'bg-blue-50 text-blue-700'],
                  ['Meesho', 'Checked: no seller API', 'Meesho offers no API to ordinary suppliers. Catalogues are uploaded as the Excel template in the Supplier Panel.', 'bg-fuchsia-50 text-fuchsia-700'],
                ].map(([m, status, desc, cls]) => (
                  <div key={m} className="rounded-lg border border-slate-200 p-4">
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
              <h2 className="text-base font-semibold text-slate-900">Duplicate rules</h2>
              <p className="mt-1 text-sm text-slate-500">Fixed and strict. Each seller account is checked on its own, automatically before every upload and whenever you click Check now.</p>
              <Row title="Same SKU" desc="The account already has a listing with this catalogue's SKU as its seller SKU (letter case ignored). Upload blocked."><span className="text-sm font-medium text-red-700">Always blocks</span></Row>
              <Row title="Same main photo" desc="The main (first) photo is the same picture as the main photo of a catalogue already listed. The other photos may be reused, so one design can be listed again with another photo first. Blocked."><span className="text-sm font-medium text-red-700">Always blocks</span></Row>
              <Row title="Similar names or SKUs, other photos" desc="Never treated as duplicates. The same pose in another colour is not the same photo."><span className="text-sm text-slate-500">Ignored</span></Row>
            </>
          )}

          {tab === 'images' && (
            <>
              <h2 className="text-base font-semibold text-slate-900">Image processing</h2>
              <p className="mt-1 text-sm text-slate-500">Done on your computer with Sharp (free, open source). Images are stored in a local folder.</p>
              <Row title="Resize longest side to" desc="Pixels"><input className="input w-32" value={s.maxWidth} aria-label="Longest side in pixels" disabled /></Row>
              <Row title={`Compression quality: ${s.quality}`} desc="Lower means smaller files"><input type="range" min="50" max="100" value={s.quality} aria-label="Compression quality" disabled className="w-48" /></Row>
              <Row title="Output format"><Select className="w-32" value={s.format} aria-label="Output format" isDisabled options={[{ value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WEBP' }, { value: 'png', label: 'PNG' }]} /></Row>
              <Row title="Minimum resolution" desc="Reject images smaller than this (pixels)"><input className="input w-32" value={s.minRes} aria-label="Minimum resolution in pixels" disabled /></Row>
              <Row title="Maximum upload size" desc="MB per image"><input className="input w-32" value={s.maxMb} aria-label="Maximum size in MB" disabled /></Row>
            </>
          )}

          {tab === 'notifications' && (
            <>
              <h2 className="text-base font-semibold text-slate-900">Notifications</h2>
              <p className="mt-1 text-sm text-slate-500">Shown inside the app (no email service needed).</p>
              <Row title="Failed or rejected uploads"><Toggle label="Failed or rejected uploads" checked={s.notifyFailed} disabled /></Row>
              <Row title="Uploads waiting for confirmation"><Toggle label="Uploads waiting for confirmation" checked={s.notifyPending} disabled /></Row>
              <Row title="Duplicates found"><Toggle label="Duplicates found" checked={s.notifyDuplicate} disabled /></Row>
              <Row title="Daily summary on dashboard"><Toggle label="Daily summary on dashboard" checked={s.dailySummary} disabled /></Row>
            </>
          )}

          {tab === 'data' && (
            <>
              <h2 className="text-base font-semibold text-slate-900">Data & backup</h2>
              <Row title="Automatic daily backup" desc="Copies the local database and images to a folder"><Toggle label="Automatic daily backup" checked={s.autoBackup} disabled /></Row>
              <Row title="Backup folder"><input className="input w-72 max-w-full" value={s.backupPath} aria-label="Backup folder" disabled /></Row>
              <Row title="Backup now" desc="Built in a later phase. Until then, copy the backend\\uploads folder and use mongodump."><button className="btn-secondary" disabled><Download className="h-4 w-4" /> Create backup</button></Row>
              <Row title="Restore from backup" desc="Built in a later phase."><button className="btn-secondary" disabled><Upload className="h-4 w-4" /> Choose file</button></Row>
            </>
          )}
        </div>
      </div>

    </>
  )
}
