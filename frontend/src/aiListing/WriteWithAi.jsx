import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ScanEye, Sparkles } from 'lucide-react'
import Spinner from '../components/ui/Spinner.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Modal from '../components/ui/Modal.jsx'
import Select from '../components/ui/Select.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import { StepSection } from '../components/wizard/parts.jsx'
import { apiError } from '../api/client.js'
import { sareeColourName } from '../utils/sareeSwatch.js'
import { aiListingApi } from './api.js'
import { ATTRIBUTES, FLIPKART, KEYWORDS, LANGUAGES, languagesFor, limitsOf, MAX_COLOURS, MAX_NOTES, MAX_PHOTOS, MEESHO, ROLES, TIPS } from './fields.js'
import { formDetails, withFormDetails } from './formDetails.js'
import { alreadyUsed, descriptionColumn, replacedParts, textIssues, textPatch, withoutDescription } from './toDesign.js'
import AnotherAi from './AnotherAi.jsx'
import AttributeEditor from './AttributeEditor.jsx'
import TitleList from './TitleList.jsx'
import ListingSection from './ListingSection.jsx'
import ColourSets from './ColourSets.jsx'
import { CopyButton, RegenerateButton } from './parts.jsx'

// The languages last ticked, for every design. All of them until you change it.
const LANGUAGES_KEY = 'cm:ai-languages'
const readLanguages = () => {
  try {
    const kept = JSON.parse(localStorage.getItem(LANGUAGES_KEY))
    if (Array.isArray(kept)) return kept
  } catch { /* the start value below */ }
  return LANGUAGES.map(([id]) => id)
}

// The way of writing last picked in the window.
const ENGINE_KEY = 'cm:ai-engine'

const asNotes = (value) => ({ value, confirmed: Boolean(value.trim()), source: 'you' })
const blank = (notes = '') => ({ id: '', photos: [], analysedNotes: '', attributes: notes ? { notes: asNotes(notes) } : {}, content: {}, generated: {}, warnings: [], isSaree: true })
const editsOf = (l) => ({ attributes: l.attributes, content: l.content })
const samePhotos = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// The AI service reads photos from Cloudinary only, so a pasted link to another website is left out.
const isUploaded = (url) => url.startsWith('https://res.cloudinary.com/')
const listOf = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])

const ENGINE_NAMES = { gemini: 'Gemini, free key (online)', groq: 'Groq, free key (online)', ollama: 'AI on this computer (Ollama)', basic: 'Without AI (fixed rules)' }
/** What a way of writing does, costs and sends, in one or two sentences. */
function aboutEngine({ id, label, model, usedToday, backup }) {
  if (id === 'basic') return 'Free, no limit, and no AI service is used. It finds the main colours in the photos and writes from the details you confirm, so describe the saree well. The wording is plainer.'
  if (id === 'ollama') return `Free, no limit, and your photos are not sent to an AI service. ${model} looks at the photos and can rewrite one text at a time. The full listing is written by fixed rules, because this model is small. It can take some minutes.`
  return `${model}, ${usedToday} request${usedToday === 1 ? '' : 's'} used today. Photos, your description and the saree details are sent to ${label}${backup ? `, or to your backup ${backup} when ${label} is at its limit or not answering` : ''}. Prices, SKUs and store names from the form are not. On a free plan it may use them to improve its products, so avoid photos with a recognisable face, and type no prices or private details. It costs nothing as long as billing is off for your key; the app can't check that.`
}

/**
 * Writes the name and description of one design on New Catalogue from colour 1's photos and a short description of
 * the seller's own. Nothing in the form changes until "Approve and insert" is pressed.
 *   platforms: the New marketplaces; used: { marketplace: template }; category: the saree category, for its saved details; accountIds: { marketplace: [id] }
 *   onKeep({ id, notes }) remembers this design's AI text, so it opens again; onUse(patch) fills the design.
 */
export default function WriteWithAi({ design, label, platforms: picked, used, category, accountIds, onKeep, onUse, onClose }) {
  const first = design.colours[0]
  const many = design.colours.length > 1
  const colour = sareeColourName(first.extra)
  const uploaded = first.images.filter(isUploaded)
  const keptId = design.ai?.id || ''
  const [market, setMarket] = useState('') // '' = every marketplace of this catalogue
  const platforms = market ? [market] : picked
  const [languages, setLanguages] = useState(readLanguages)
  // The other colours by name: listings of the same colour (Make photo listings) share one set.
  const names = [...new Set(design.colours.slice(1).map((c) => sareeColourName(c.extra)))].filter((n) => n && n !== colour).slice(0, MAX_COLOURS)
  const colours = names.map((name, i) => ({ name, languages: languagesFor(languages, i + 1) }))
  const unnamed = design.colours.slice(1).some((c) => !sareeColourName(c.extra))
  const sections = ['titles', ...platforms.map((m) => m.toLowerCase()), 'keywords', 'tips', ...(colours.length ? ['colours'] : [])]

  const [ai, setAi] = useState(null)
  const [chosen, setChosen] = useState(() => localStorage.getItem(ENGINE_KEY))
  const [asking, setAsking] = useState(null) // a question before text of yours is replaced: { title, message, label, go }
  const [l, setL] = useState(() => blank(design.ai?.notes))
  const [roles, setRoles] = useState({}) // photo link → what it shows
  const [busy, setBusy] = useState(keptId ? 'open' : '') // 'open' | 'analyse' | 'all' | a target such as 'flipkart.title'
  const [error, setError] = useState('')
  const [failed, setFailed] = useState(null) // the step that failed, to do it with another AI instead
  const [hand, setHand] = useState(null) // the step being done with another AI: { analyse: true } or { name, body }
  const [saveState, setSaveState] = useState('') // '' | 'saving' | 'saved' | 'failed'
  const saved = useRef('') // the edits as last saved, to know when something changed
  const latest = useRef(l)
  latest.current = l
  const working = useRef(false) // set at once, so a double click can't start a second request

  const form = useRef(null) // the details the form and the category already have
  form.current = formDetails({ design, category, platforms: picked, used })

  const photos = uploaded.slice(0, MAX_PHOTOS).map((url, i) => ({ url, role: roles[url] || (i === 0 ? 'front' : 'other') }))

  const loadStatus = useCallback(() => aiListingApi.status().then(setAi).catch((err) => setAi({ engines: [], message: apiError(err).message })), [])
  useEffect(() => { loadStatus() }, [loadStatus])

  // The colour picked in the form is the one the file gets, and the one swapped for the design's other colours. So the
  // text must use that name, not the AI's own word for it. A base colour you typed here yourself stays.
  const show = useCallback((next) => {
    saved.current = JSON.stringify(editsOf(next))
    const own = next.attributes.baseColour?.source === 'you'
    const attributes = withFormDetails(next.attributes, form.current)
    setL({ ...next, attributes: colour && !own ? { ...attributes, baseColour: { value: colour, confirmed: true, source: 'form' } } : attributes })
    setRoles(Object.fromEntries(next.photos.map((p) => [p.url, p.role])))
    setSaveState('')
  }, [colour])

  useEffect(() => {
    if (!keptId || keptId === latest.current.id) return undefined
    let open = true
    aiListingApi.get(keptId)
      .then((r) => open && show(r))
      .catch((err) => { if (open && err.response?.status !== 404) setError(`The earlier AI text could not be opened: ${apiError(err).message}`) })
      .finally(() => open && setBusy(''))
    return () => { open = false }
  }, [keptId, show])

  // ---- Saving your edits: a moment after you stop typing ----
  const save = useCallback(async () => {
    const now = latest.current
    const edits = JSON.stringify(editsOf(now))
    setSaveState('saving')
    try {
      const r = await aiListingApi.save(now.id, editsOf(now))
      saved.current = edits
      setL((x) => (x.id === r.id ? { ...x, warnings: r.warnings } : x))
      setSaveState('saved')
    } catch (err) {
      setSaveState('failed')
      setError(`Your last edits are not saved: ${apiError(err).message}`)
    }
  }, [])
  useEffect(() => {
    if (!l.id || busy || JSON.stringify(editsOf(l)) === saved.current) return undefined
    const t = setTimeout(save, 800)
    return () => clearTimeout(t)
  }, [l, busy, save])

  // Closing before that moment has passed: save right away.
  useEffect(() => () => {
    const now = latest.current
    if (now.id && JSON.stringify(editsOf(now)) !== saved.current) aiListingApi.save(now.id, editsOf(now))?.catch?.(() => {})
  }, [])

  // ---- AI requests: one at a time ----
  const run = async (name, step, work) => {
    if (working.current) return
    working.current = true
    setBusy(name)
    setError('')
    setFailed(null)
    try {
      await work()
      setHand(null)
    } catch (err) {
      setError(apiError(err).message)
      // At the limit or down: the same step can be done with another AI. A pasted answer that can't be read stays open.
      if ([429, 503].includes(err.response?.status)) setFailed(step)
    } finally {
      working.current = false
      setBusy('')
    }
  }
  const notes = l.attributes.notes?.value || ''
  const analyseBody = () => ({ ...(l.id ? { id: l.id } : {}), photos, notes: notes.trim(), engine: engine?.id })
  const analyse = (fresh, { answer, engine: other } = {}) => run('analyse', { analyse: true, fresh }, async () => {
    const next = await aiListingApi.analyse({ ...analyseBody(), ...(other && { engine: other }), fresh, ...(answer ? { answer } : {}) })
    onKeep({ id: next.id }) // also when this window was closed meanwhile: the result is there when it opens again
    show(next)
    loadStatus()
  })
  const lookAgain = (fresh, options) => {
    const corrected = ATTRIBUTES.some(([k]) => l.attributes[k]?.source === 'you' && l.attributes[k].value.trim())
    if (!l.id || !corrected) { analyse(fresh, options); return }
    setAsking({ title: 'Replace your corrections?', message: 'You corrected some of the saree details. Analysing again replaces them. The fabric, saree type, work and other facts you typed stay.', label: 'Analyse again', go: () => analyse(fresh, options) })
  }
  // One writing step: { name: what is busy, targets, colours: the names of the other colours to write }.
  const stepFor = (targets, { name = targets[0], colourNames = names } = {}) => ({ name, targets, colours: targets.includes('colours') ? colours.filter((c) => colourNames.includes(c.name)) : [] })
  const bodyOf = (step) => ({ attributes: latest.current.attributes, content: latest.current.content, targets: step.targets, languages: languagesFor(languages, 0), colours: step.colours, limits: limitsOf(picked, used, descriptionColumn), engine: engine?.id })
  const write = (step, { fresh = true, answer, engine: other } = {}) => run(step.name, step, async () => {
    const { targets } = step
    const r = await aiListingApi.generate(latest.current.id, { ...bodyOf(step), ...(other && { engine: other }), fresh, ...(answer ? { answer } : {}) })
    // Only the parts that were asked for change; anything you typed elsewhere meanwhile stays.
    setL((x) => {
      if (x.id !== r.id) return x
      const content = { ...x.content }
      for (const t of targets) {
        const [s, f] = t.split('.')
        if (s === 'colours') {
          const fresh = r.content.colours.filter((c) => step.colours.some((x) => x.name === c.name))
          content.colours = [...(content.colours || []).filter((c) => !fresh.some((x) => x.name === c.name)), ...fresh]
        } else content[s] = f ? { ...content[s], [f]: r.content[s][f] } : r.content[s]
      }
      return { ...x, content, generated: r.generated, provider: r.provider, warnings: r.warnings }
    })
    loadStatus()
  })

  // Your own words are never replaced without asking.
  const isEdited = (step) => step.targets.some((t) => {
    const [s, f] = t.split('.')
    const [now, was] = [l.content, l.generated || {}].map((c) => (s === 'colours' ? c.colours?.filter((x) => step.colours.some((y) => y.name === x.name)).sort((a, b) => a.name.localeCompare(b.name)) : c[s]))
    if (!now || !was) return false
    const keys = f ? [f] : Object.keys(now)
    return s === 'colours' ? JSON.stringify(now) !== JSON.stringify(was) : keys.some((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k]))
  })
  const rewrite = (step, options) => {
    if (!isEdited(step)) { write(step, options); return }
    setAsking({ title: 'Replace your changes?', message: 'You changed some of this text, or picked a title for it. Writing it again replaces your version.', label: 'Write again', go: () => write(step, options) })
  }
  const generate = (targets) => rewrite(stepFor(targets))
  const setColourText = (name, field, value) => setL((x) => ({ ...x, content: { ...x.content, colours: x.content.colours.map((c) => (c.name === name ? { ...c, [field]: value } : c)) } }))
  const toggleLanguage = (id) => {
    const next = languages.includes(id) ? languages.filter((x) => x !== id) : [...languages, id]
    localStorage.setItem(LANGUAGES_KEY, JSON.stringify(next))
    setLanguages(next)
  }
  const setNotes = (value) => {
    setL((x) => ({ ...x, attributes: { ...x.attributes, notes: asNotes(value) } }))
    if (!l.id) onKeep({ id: '', notes: value }) // not in the database yet, so the form keeps it
  }
  const setContent = (section, field, value) => setL((x) => ({ ...x, content: { ...x.content, [section]: { ...x.content[section], [field]: value } } }))

  const engines = ai?.engines || []
  // Your choice is remembered on this computer only. Without one: the main AI if it is set up here, or else Without AI. A
  // chosen way that is not ready says so; another one is never used in its place.
  const engine = engines.find((e) => e.id === chosen) || engines.find((e) => e.id === ai.main && e.ready) || engines.find((e) => e.id === 'basic')
  const ready = Boolean(engine?.ready)
  const limits = limitsOf(picked, used, descriptionColumn)
  const analysed = Boolean(l.id)
  const sets = l.content.colours || []
  const missingColours = names.filter((n) => !sets.some((s) => s.name === n))
  const missing = sections.filter((s) => (s === 'colours' ? missingColours.length : !l.content[s]))
  const written = sections.some((s) => s !== 'colours' && l.content[s])
  const everything = stepFor(sections, { name: 'all' })
  const theMissing = stepFor(missing, { name: 'missing', colourNames: missingColours })
  const changed = analysed && (!samePhotos(photos, l.photos) || notes.trim() !== (l.analysedNotes || ''))
  const shared = { content: l.content, warnings: l.warnings, limits: { 'meesho.productName': limits.Meesho?.name, 'meesho.description': limits.Meesho?.description, 'flipkart.description': limits.Flipkart?.description }, busy, disabled: !ready, onChange: setContent, onRegenerate: generate }

  // ---- Approve and insert ----
  const issues = written ? textIssues({ content: l.content, platforms, used }) : []
  const patch = written && !issues.length ? textPatch({ design, content: l.content, platforms, used, baseColour: l.attributes.baseColour?.value }) : null
  const replaced = patch ? replacedParts(design, patch) : []
  const copyOnly = withoutDescription(platforms, used)
  const sentTexts = platforms.flatMap((m) => (m === 'Meesho' ? ['meesho.productName', 'meesho.description'] : ['flipkart.description', 'flipkart.keyFeatures', 'flipkart.searchKeywords']))
    .concat(names.flatMap((n) => [...(platforms.includes('Meesho') ? [`colours.${n}.productName`, `colours.${n}.line`] : []), ...(platforms.includes('Flipkart') ? [`colours.${n}.keywords`, `colours.${n}.flipkartLine`] : [])]))
  const open = l.warnings.filter((w) => sentTexts.includes(w.path)).length
  const use = () => {
    onUse(patch)
    // A note of where the text was used; the form has the text already, so a failure here changes nothing for you.
    saved.current = JSON.stringify(editsOf(l))
    aiListingApi.save(l.id, { ...editsOf(l), transfers: platforms.flatMap((m) => accountIds[m].map((accountId) => ({ marketplace: m, accountId }))) }).catch(() => {})
    onClose()
  }
  const insert = () => (replaced.length
    ? setAsking({ title: 'Replace what is in the form?', message: `This design already has its own ${listOf(replaced)}. Inserting replaces it.`, label: 'Replace and insert', go: use })
    : use())

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2">
      <p className={`w-full min-w-0 text-sm sm:w-auto sm:flex-1 ${issues.length || open ? 'text-amber-800' : 'text-slate-600'}`}>
        {!written ? 'Nothing in the form changes until you press Approve and insert.'
          : issues.length ? issues.join(' ')
            : <>{open > 0 && `Check ${open} warning${open === 1 ? '' : 's'} on text that goes into your file. `}{replaced.length ? `Replaces the ${listOf(replaced)} now in this design.` : alreadyUsed(design, patch) ? 'This text is already in the design.' : 'Fills only the empty text boxes of this design.'}{copyOnly.length > 0 && ` Your ${listOf(copyOnly)} template has no description to fill, so copy that text yourself.`}</>}
      </p>
      <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
      <button type="button" className="btn-primary" disabled={!patch || Boolean(busy)} onClick={insert}><Check className="h-4 w-4" /> Approve and insert</button>
    </div>
  )

  return (
    <>
    <Modal open onClose={asking ? undefined : onClose} size="xl" title={`Write with AI: ${label}`} footer={footer}
      subtitle={many ? 'Written for colour 1. The other colours get it with their own colour name, and their own search words.' : 'From the photos and your own description. You check and edit everything.'}>
      {ai && (
        <section aria-label="Way of writing" className="mb-5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm font-medium text-slate-700">Write with</span>
            <Select className="w-full sm:w-80" aria-label="Write with" value={engine?.id || ''} isDisabled={Boolean(busy)} options={engines.map((e) => ({ value: e.id, label: ENGINE_NAMES[e.id] }))}
              onChange={(id) => { localStorage.setItem(ENGINE_KEY, id); setChosen(id) }} />
          </div>
          <p className="mt-2 text-sm text-slate-600">{engine ? (engine.ready ? aboutEngine(engine) : <span className="text-amber-800">{engine.message} The steps are in docs/AI_LISTING.md. You can also pick Without AI, or press Use another AI below.</span>) : ai.message}</p>
        </section>
      )}
      {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        <p>{error}</p>
        {failed && !hand && (
          <div className="mt-2 flex flex-wrap gap-2">
            {engine?.id !== 'basic' && <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => (failed.analyse ? analyse(failed.fresh, { engine: 'basic' }) : write(failed, { engine: 'basic' }))}>Do this step without AI</button>}
            <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => { setHand(failed); setError('') }}>Do this step with another AI</button>
          </div>
        )}
      </div>}

      {busy === 'open' ? <Spinner /> : (
        <div className="space-y-5">
          <StepSection title="Photos and your description" hint={`${many ? "Colour 1's photos" : 'The photos'} from the form. Say what each one shows.`}>
            <div className="flex flex-wrap gap-3">
              {photos.map((p, i) => (
                <figure key={p.url} className="w-36">
                  <img src={p.url} alt={ROLES.find(([r]) => r === p.role)?.[1]} className="h-44 w-full rounded-lg border border-slate-200 bg-slate-50 object-cover" />
                  <Select className="mt-1.5" value={p.role} isDisabled={Boolean(busy)} aria-label={`Photo ${i + 1} shows`} options={ROLES.map(([value, name]) => ({ value, label: name }))} onChange={(role) => setRoles((x) => ({ ...x, [p.url]: role }))} />
                </figure>
              ))}
            </div>
            {!photos.length && <p className="text-sm text-amber-800">Close this and use Add photos in the form first. Photos added with Paste link from another website can't be read.</p>}
            {photos.length > 0 && uploaded.length < first.images.length && <p className="mt-2 text-sm text-slate-600">Photos added with Paste link from another website are left out: the AI can't read them.</p>}
            <div className="mt-5 max-w-3xl">
              <label className="text-sm font-medium text-slate-700" htmlFor="ai-notes">Your description of this saree (optional)</label>
              <p id="ai-notes-hint" className="mb-1 text-sm text-slate-500">A few words are enough: fabric, border, work, blouse piece, length. The AI treats this as fact and uses it with the photos.</p>
              <textarea id="ai-notes" aria-describedby="ai-notes-hint" rows={3} maxLength={MAX_NOTES} className="input" value={notes} disabled={busy === 'analyse'}
                placeholder="e.g. Soft art silk saree, 4 inch zari border with peacock design, contrast pallu, 0.8 m unstitched blouse piece" onChange={(e) => setNotes(e.target.value)} />
            </div>
            {many && !colour && <p className="mt-3 text-sm text-amber-800">Pick colour 1's Color in the form first. Its name is what gets changed for the other colours.</p>}
            {unnamed && <p className="mt-3 text-sm text-amber-800">Some other colours have no Color picked in the form yet. Pick it to get their own search words.</p>}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" className={analysed && !changed ? 'btn-secondary' : 'btn-primary'} disabled={!ready || !photos.length || Boolean(busy)} onClick={() => lookAgain(analysed && !changed)}>
                {busy === 'analyse' ? <Spinner className="h-4 w-4 text-current" /> : <ScanEye className="h-4 w-4" />} {busy === 'analyse' ? 'Looking at the photos…' : analysed ? 'Analyse again' : 'Analyse photos'}
              </button>
              <button type="button" className="btn-ghost" disabled={!photos.length || Boolean(busy)} onClick={() => setHand({ analyse: true })}>Use another AI</button>
              {changed && <p className="text-sm text-amber-800">The photos or your description changed. Analyse again to update the details below.</p>}
            </div>
            {hand?.analyse && (
              <AnotherAi title="Analyse the photos" photos={photos.length} busy={Boolean(busy)} loadPrompt={() => aiListingApi.analysePrompt(analyseBody())} onAnswer={(answer) => lookAgain(false, { answer })} onClose={() => setHand(null)} />
            )}
            {engine && photos.length > engine.maxImages && <p className="mt-3 text-xs text-slate-500">{engine.label} looks at the first {engine.maxImages} photos.</p>}
          </StepSection>

          {analysed && (
            <StepSection title="Saree details" hint="Correct anything that is wrong. Only ticked details are stated in the listing. Details your form or category already has are filled in for you. Changing them here does not change the form.">
              {!l.isSaree && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The AI did not recognise a saree in these photos. Check the photos, or fill the details yourself.</p>}
              <AttributeEditor attributes={l.attributes} onChange={(attributes) => setL((x) => ({ ...x, attributes }))} />
              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-slate-900">Words village buyers search with</legend>
                <p className="mb-2 text-sm text-slate-500">Their own language, typed in English letters, such as “lal shaadi wali sadi”. Every colour gets all the ticked languages. Hindi and one state's language, a different one for each colour, go in Flipkart's 5 keywords. Check the words you know.</p>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {LANGUAGES.map(([id, name, states]) => (
                    <label key={id} className="inline-flex items-center gap-2 text-sm text-slate-700" title={states}>
                      <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={languages.includes(id)} disabled={Boolean(busy)} onChange={() => toggleLanguage(id)} /> {name}
                    </label>
                  ))}
                </div>
              </fieldset>
              {picked.length > 1 && (
                <div role="group" aria-label="Marketplace" className="mt-5">
                  <p className="text-sm font-semibold text-slate-900">Write and insert for</p>
                  <div className="mt-2 inline-flex overflow-hidden rounded-lg border border-slate-300 shadow-xs">
                    {['', ...picked].map((m) => (
                      <button key={m} type="button" aria-pressed={market === m} disabled={Boolean(busy)} onClick={() => setMarket(m)}
                        className={`border-l border-slate-300 px-4 py-2 text-sm font-semibold first:border-l-0 ${market === m ? 'bg-indigo-50 text-indigo-700' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>{m || 'Both'}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {written && missing.length > 0 && (
                  // A marketplace or colour added after the text was written: only its part is asked for, and your edits stay.
                  <button type="button" className="btn-primary" disabled={!ready || Boolean(busy)} onClick={() => write(theMissing)}>
                    {busy === 'missing' ? <Spinner className="h-4 w-4 text-current" /> : <Sparkles className="h-4 w-4" />} Write the missing text
                  </button>
                )}
                <button type="button" className={written ? 'btn-secondary' : 'btn-primary'} disabled={!ready || Boolean(busy)} onClick={() => rewrite(everything, { fresh: written })}>
                  {busy === 'all' ? <Spinner className="h-4 w-4 text-current" /> : <Sparkles className="h-4 w-4" />} {busy === 'all' ? 'Writing the listing…' : written ? 'Generate everything again' : 'Generate listing'}
                </button>
                <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => setHand(written && missing.length ? theMissing : everything)}>Use another AI</button>
                {written && <p className="text-sm text-slate-500">Generating again writes all the text below new. To change one part only, use its own Regenerate button.</p>}
              </div>
              {hand?.targets && (
                <AnotherAi key={JSON.stringify([hand.targets, hand.colours])} title={hand.name === 'all' ? 'Write the listing' : 'Write this part'} busy={Boolean(busy)} loadPrompt={() => aiListingApi.generatePrompt(l.id, bodyOf(hand))} onAnswer={(answer) => rewrite(hand, { answer })} onClose={() => setHand(null)} />
              )}
            </StepSection>
          )}

          {written && (
            <>
              <StepSection title="Title ideas" hint={platforms.length > 1 ? 'Pick one for each marketplace, or keep the names written below.' : 'Pick one, or keep the name written below.'} action={<RegenerateButton big target="titles" label="all titles" busy={busy} disabled={!ready} onClick={generate} />}>
                <TitleList titles={l.content.titles} platforms={platforms} {...shared} />
              </StepSection>
              <div className={`grid gap-5 ${platforms.length > 1 ? 'lg:grid-cols-2' : ''}`}>
                {platforms.map((m) => (
                  <ListingSection key={m} section={m.toLowerCase()} name={`${m} listing`} title={<span className="flex items-center gap-2"><MarketplaceTag marketplace={m} /> listing</span>} fields={m === 'Meesho' ? MEESHO : FLIPKART} {...shared} />
                ))}
              </div>
              {colours.length > 0 && <ColourSets colours={colours} sets={sets} platforms={platforms} busy={busy} disabled={!ready} warnings={l.warnings} onChange={setColourText} onRegenerate={(colourNames, name) => rewrite(stepFor(['colours'], { name, colourNames }))} />}
              <ListingSection section="keywords" name="keywords" title="Keyword suggestions" hint="Suggestions chosen for how well they fit this saree. They are not market research: nobody has checked how often buyers search for them." fields={KEYWORDS} columns="md:grid-cols-2"
                extra={<CopyButton label="all keywords" text={[...new Set(KEYWORDS.flatMap(([k]) => l.content.keywords?.[k] || []))].join('\n')} />} {...shared} />
              <ListingSection section="tips" name="suggestions" title="Selling suggestions" hint="Ideas to consider. They don't promise more sales." fields={TIPS} columns="md:grid-cols-2" {...shared} />
            </>
          )}
          {analysed && <p className="text-right text-xs text-slate-500" aria-live="polite">{saveState === 'saving' ? 'Saving…' : saveState === 'failed' ? 'Not saved' : 'Your edits here are saved automatically.'}{l.provider && ` Last written: ${l.provider}.`}</p>}
        </div>
      )}
    </Modal>
    <ConfirmDialog open={Boolean(asking)} onClose={() => setAsking(null)} title={asking?.title} message={asking?.message} confirmLabel={asking?.label} onConfirm={() => { setAsking(null); asking.go() }} />
    </>
  )
}
