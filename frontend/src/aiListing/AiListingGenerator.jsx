import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FilePlus2, History, ScanEye, Sparkles, Trash2 } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Modal from '../components/ui/Modal.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import { StepSection } from '../components/wizard/parts.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { draftsApi } from '../api/drafts.js'
import { photoHostingApi, templatesApi } from '../api/templates.js'
import { aiListingApi } from './api.js'
import { ALL_SECTIONS, FLIPKART, KEYWORDS, MEESHO, TIPS } from './fields.js'
import { buildDraft, templateFor } from './toDraft.js'
import PhotoPicker from './PhotoPicker.jsx'
import AttributeEditor from './AttributeEditor.jsx'
import TitleList from './TitleList.jsx'
import ListingSection from './ListingSection.jsx'
import UseInCatalogue from './UseInCatalogue.jsx'
import { RegenerateButton } from './parts.jsx'

// Photos added but not analysed yet are kept in this browser, so a refresh or a reached limit doesn't lose them.
// Everything after the analysis is saved in the database.
const PHOTOS_KEY = 'cm:ai-listing-photos'
const readPhotos = () => { try { const p = JSON.parse(localStorage.getItem(PHOTOS_KEY)); return Array.isArray(p) ? p : [] } catch { return [] } }

const blank = (photos = []) => ({ id: '', photos, attributes: {}, content: {}, warnings: [], transfers: [], marketplace: '', accountId: '', isSaree: true })
const editsOf = (l) => ({ attributes: l.attributes, content: l.content, marketplace: l.marketplace, accountId: l.accountId })
const samePhotos = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export default function AiListingGenerator() {
  const { accounts } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const wantedId = params.get('id') || ''
  const [ai, setAi] = useState(null)
  const [hosting, setHosting] = useState(null)
  const [templates, setTemplates] = useState([])
  const [l, setL] = useState(() => blank(wantedId ? [] : readPhotos()))
  const [seen, setSeen] = useState([]) // the photos the details on screen were made from
  const [busy, setBusy] = useState('') // 'analyse' | 'all' | a target such as 'flipkart.title' | 'use'
  const [error, setError] = useState('')
  const [saveState, setSaveState] = useState('') // '' | 'saving' | 'saved' | 'failed'
  const [earlier, setEarlier] = useState(null) // null: closed; otherwise the list (or 'loading')
  const saved = useRef('') // the edits as last saved, to know when something changed
  const latest = useRef(l)
  latest.current = l
  const working = useRef(false) // set at once, so a double click can't start a second request

  const loadStatus = useCallback(() => aiListingApi.status().then(setAi).catch((err) => setAi({ configured: false, message: apiError(err).message })), [])
  useEffect(() => {
    loadStatus()
    photoHostingApi.get().then(setHosting).catch(() => {})
    templatesApi.list().then(setTemplates).catch((err) => toast(apiError(err).message, 'error', 'Could not load the templates'))
  }, [loadStatus, toast])

  const show = useCallback((next) => {
    saved.current = JSON.stringify(editsOf(next))
    setL(next)
    setSeen(next.photos)
    setSaveState('')
  }, [])

  // The address keeps the listing (?id=…), so Back from New Catalogue and a refresh return to it.
  useEffect(() => {
    if (!wantedId || wantedId === latest.current.id) return
    aiListingApi.get(wantedId).then(show).catch((err) => { toast(apiError(err).message, 'error', 'Not opened'); setParams({}, { replace: true }) })
  }, [wantedId, show, setParams, toast])

  useEffect(() => { if (!l.id && !wantedId) localStorage.setItem(PHOTOS_KEY, JSON.stringify(l.photos)) }, [l.id, l.photos, wantedId])

  // ---- Saving your edits: a moment after you stop typing ----
  const save = useCallback(async (extra = {}) => {
    const now = latest.current
    const edits = JSON.stringify(editsOf(now))
    setSaveState('saving')
    try {
      const r = await aiListingApi.save(now.id, { ...editsOf(now), ...extra })
      saved.current = edits
      setL((x) => (x.id === r.id ? { ...x, warnings: r.warnings, transfers: r.transfers } : x))
      setSaveState('saved')
      return true
    } catch (err) {
      setSaveState('failed')
      setError(`Your last edits are not saved: ${apiError(err).message}`)
      return false
    }
  }, [])
  useEffect(() => {
    if (!l.id || busy || JSON.stringify(editsOf(l)) === saved.current) return undefined
    const t = setTimeout(() => save(), 800)
    return () => clearTimeout(t)
  }, [l, busy, save])

  // Leaving the page before that moment has passed: save right away.
  useEffect(() => () => {
    const now = latest.current
    if (now.id && JSON.stringify(editsOf(now)) !== saved.current) aiListingApi.save(now.id, editsOf(now))?.catch?.(() => {})
  }, [])

  // ---- AI requests: one at a time ----
  const run = async (name, work) => {
    if (working.current) return
    working.current = true
    setBusy(name)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      working.current = false
      setBusy('')
    }
  }
  const analyse = (fresh = false) => run('analyse', async () => {
    const next = await aiListingApi.analyse({ ...(l.id ? { id: l.id } : {}), photos: l.photos, fresh })
    show(next)
    localStorage.removeItem(PHOTOS_KEY)
    setParams({ id: next.id }, { replace: true })
    loadStatus()
  })
  const generate = (targets, { all = false, fresh = true } = {}) => run(all ? 'all' : targets[0], async () => {
    const sent = latest.current
    const r = await aiListingApi.generate(sent.id, { attributes: sent.attributes, content: sent.content, targets, fresh })
    // Only the parts that were asked for change; anything you typed elsewhere meanwhile stays.
    setL((x) => {
      if (x.id !== r.id) return x
      const content = { ...x.content }
      for (const t of targets) {
        const [s, f] = t.split('.')
        content[s] = f ? { ...content[s], [f]: r.content[s][f] } : r.content[s]
      }
      return { ...x, content, warnings: r.warnings }
    })
    loadStatus()
  })

  const setContent = (section, field, value) => setL((x) => ({ ...x, content: { ...x.content, [section]: { ...x.content[section], [field]: value } } }))
  const startNew = () => { setL(blank()); setSeen([]); setError(''); saved.current = ''; localStorage.removeItem(PHOTOS_KEY); setParams({}, { replace: true }) }
  const openEarlier = () => {
    setEarlier('loading')
    aiListingApi.list().then(setEarlier).catch((err) => { setEarlier(null); toast(apiError(err).message, 'error') })
  }
  const removeEarlier = async (id) => {
    try {
      await aiListingApi.remove(id)
      setEarlier((xs) => xs.filter((x) => x.id !== id))
      if (id === l.id) startNew()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
    }
  }

  // ---- Use in Catalogue ----
  const account = accounts.find((a) => a.id === l.accountId && a.marketplace === l.marketplace && a.status === 'active') || null
  const template = templateFor(templates, l.marketplace)
  const useInCatalogue = () => run('use', async () => {
    const draft = await draftsApi.create(buildDraft({ content: l.content, photos: l.photos, marketplace: l.marketplace, account, template }))
    // The draft exists now; if noting it here fails, the listing itself is still fine.
    await save({ transfer: { draftId: draft.id, marketplace: l.marketplace, accountId: account.id } })
    navigate(`/new-catalogue?draft=${draft.id}`)
  })

  const ready = Boolean(ai?.configured)
  const analysed = Boolean(l.id)
  const written = ALL_SECTIONS.some((s) => l.content[s])
  const photosChanged = analysed && !samePhotos(l.photos, seen)
  const shared = { content: l.content, warnings: l.warnings, busy, disabled: !ready, onChange: setContent, onRegenerate: generate }

  return (
    <div>
      <PageHeader title="AI Listing Generator" subtitle="Turn saree photos into a name, description and keywords for each marketplace. You check and edit everything before it goes to New Catalogue."
        actions={<>
          <button type="button" className="btn-secondary" onClick={openEarlier}><History className="h-4 w-4" /> Earlier listings</button>
          {(analysed || l.photos.length > 0) && <button type="button" className="btn-secondary" disabled={Boolean(busy)} onClick={startNew}><FilePlus2 className="h-4 w-4" /> New listing</button>}
        </>} />

      {ai && !ready && (
        <div className="mb-5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">AI is not set up yet</p>
          <p>{ai.message} The steps are in docs/AI_LISTING.md. <Link className="font-medium underline" to="/new-catalogue">New Catalogue</Link> works without it.</p>
        </div>
      )}
      {error && <div role="alert" className="mb-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

      <div className="space-y-5">
        <StepSection title="Photos" hint="Up to 8 photos of one saree. Say what each one shows; the front view becomes the main photo.">
          {hosting && !hosting.configured
            ? <p className="text-sm text-slate-600">To upload photos, <Link className="font-medium text-indigo-600 underline" to="/settings?tab=photos">add your Cloudinary keys in Settings</Link> first.</p>
            : <PhotoPicker photos={l.photos} disabled={Boolean(busy)} onChange={(photos) => setL((x) => ({ ...x, photos }))} />}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className={analysed && !photosChanged ? 'btn-secondary' : 'btn-primary'} disabled={!ready || !l.photos.length || Boolean(busy)} onClick={() => analyse(analysed && !photosChanged)}>
              {busy === 'analyse' ? <Spinner className="h-4 w-4 text-current" /> : <ScanEye className="h-4 w-4" />} {busy === 'analyse' ? 'Looking at the photos…' : analysed ? 'Analyse again' : 'Analyse photos'}
            </button>
            {photosChanged && <p className="text-sm text-amber-800">The photos changed. Analyse again to update the details below; this replaces your corrections, except the details only you know.</p>}
          </div>
          {ready && (
            <p className="mt-3 text-xs text-slate-500">
              {ai.provider} ({ai.model}), {ai.usedToday} request{ai.usedToday === 1 ? '' : 's'} used today{ai.backup ? `, ${ai.backup} as backup` : ''}.{' '}
              {l.photos.length > ai.maxImages && `It looks at the first ${ai.maxImages} photos. `}
              {ai.private ? 'Photos stay on this computer’s AI.' : 'Photos are sent to this service. On a free plan it may use them to improve its products, so avoid photos with a recognisable face.'}
            </p>
          )}
        </StepSection>

        {analysed && (
          <StepSection title="Saree details" hint="Correct anything that is wrong. Only ticked details are stated in the listing.">
            {!l.isSaree && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">The AI did not recognise a saree in these photos. Check the photos, or fill the details yourself.</p>}
            <AttributeEditor attributes={l.attributes} onChange={(attributes) => setL((x) => ({ ...x, attributes }))} />
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" className={written ? 'btn-secondary' : 'btn-primary'} disabled={!ready || Boolean(busy)} onClick={() => generate(ALL_SECTIONS, { all: true, fresh: written })}>
                {busy === 'all' ? <Spinner className="h-4 w-4 text-current" /> : <Sparkles className="h-4 w-4" />} {busy === 'all' ? 'Writing the listing…' : written ? 'Generate everything again' : 'Generate listing'}
              </button>
              {written && <p className="text-sm text-slate-500">This replaces all the text below, with your edits. To change one part only, use its own Regenerate button.</p>}
            </div>
          </StepSection>
        )}

        {written && (
          <>
            <StepSection title="Title ideas" hint="Pick one for each marketplace, or keep the names written below." action={<RegenerateButton big target="titles" label="all titles" busy={busy} disabled={!ready} onClick={generate} />}>
              <TitleList titles={l.content.titles} {...shared} />
            </StepSection>
            <div className="grid gap-5 xl:grid-cols-2">
              <ListingSection section="meesho" name="Meesho listing" title={<span className="flex items-center gap-2"><MarketplaceTag marketplace="Meesho" /> listing</span>} fields={MEESHO} {...shared} />
              <ListingSection section="flipkart" name="Flipkart listing" title={<span className="flex items-center gap-2"><MarketplaceTag marketplace="Flipkart" /> listing</span>} fields={FLIPKART} {...shared} />
            </div>
            <ListingSection section="keywords" name="keywords" title="SEO keywords" hint="Chosen for how well they fit this saree. They are not based on search volume data." fields={KEYWORDS} columns="md:grid-cols-3" {...shared} />
            <ListingSection section="tips" name="suggestions" title="Selling suggestions" hint="Ideas to consider. They don't promise more sales." fields={TIPS} columns="md:grid-cols-2" {...shared} />
            <UseInCatalogue content={l.content} photos={l.photos} marketplace={l.marketplace} account={account} accounts={accounts} template={template} transfers={l.transfers} warnings={l.warnings} busy={Boolean(busy)}
              onMarketplace={(marketplace) => setL((x) => {
                const only = accounts.filter((a) => a.status === 'active' && a.marketplace === marketplace)
                return { ...x, marketplace, accountId: only.length === 1 ? only[0].id : '' }
              })}
              onAccount={(a) => setL((x) => ({ ...x, accountId: a.id }))} onUse={useInCatalogue} />
          </>
        )}
        {analysed && <p className="text-right text-xs text-slate-500" aria-live="polite">{saveState === 'saving' ? 'Saving…' : saveState === 'failed' ? 'Not saved' : 'Your edits are saved automatically.'}</p>}
      </div>

      <Modal open={earlier !== null} onClose={() => setEarlier(null)} title="Earlier listings" subtitle="The latest 30. Deleting one keeps its photos and any catalogue made from it." size="lg">
        {earlier === 'loading' ? <Spinner /> : !earlier?.length ? <p className="text-sm text-slate-500">Nothing here yet. Add photos and press Analyse photos.</p> : (
          <ul className="divide-y divide-slate-100">
            {earlier.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2">
                <img src={x.photo} alt="" className="h-14 w-11 rounded object-cover" />
                <button type="button" className="min-w-0 flex-1 text-left text-sm hover:text-indigo-700" disabled={Boolean(busy)} onClick={() => { setEarlier(null); setError(''); setParams({ id: x.id }) }}>
                  <span className="block truncate font-medium">{x.name || 'Text not written yet'}</span>
                  <span className="text-slate-500">{new Date(x.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                </button>
                <button type="button" className="btn-ghost px-2 text-slate-400 hover:text-red-600" onClick={() => removeEarlier(x.id)} aria-label={`Delete ${x.name || 'this listing'}`}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  )
}
