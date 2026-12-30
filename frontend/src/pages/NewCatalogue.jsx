import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, Copy, Download, Eraser, FilePlus2, FolderOpen,
  ImagePlus, Link2, Palette, Plus, RotateCcw, Save, ShoppingBag, Sparkles, Store, Trash2, TrendingUp, X,
} from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Badge from '../components/ui/Badge.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { builderApi, flipkartFeesApi, photoHostingApi, templatesApi } from '../api/templates.js'
import { draftsApi } from '../api/drafts.js'
import { sareeCategoriesApi } from '../api/sareeCategories.js'
import { FeeSettingsModal, SettlementPanel } from '../components/FlipkartSettlement.jsx'
import FlipkartListingCheck from '../components/FlipkartListingCheck.jsx'
import MeeshoWordSwaps from '../components/MeeshoWordSwaps.jsx'
import ComplianceReport from '../components/words/ComplianceReport.jsx'
import LiveWordCheck from '../components/words/LiveWordCheck.jsx'
import useWordRules from '../components/words/useWordRules.js'
import MeeshoListingCheck from '../components/MeeshoListingCheck.jsx'
import LiveListingAudit from '../components/LiveListingAudit.jsx'
import StepBar from '../components/ui/StepBar.jsx'
import BatchList, { RemakePrompts } from '../components/wizard/BatchList.jsx'
import PasteLinkModal from '../components/wizard/PasteLinkModal.jsx'
import DraftsModal from '../components/wizard/DraftsModal.jsx'
import AuditMenu from '../components/wizard/AuditMenu.jsx'
import { ExistingCatalogueDetails, ExistingCataloguePicker } from '../components/wizard/ExistingCatalogue.jsx'
import { CharCount, Choice, DesignJump, DesignPart, FreshTemplateBox, PlatformField, Swatch } from '../components/wizard/designParts.jsx'
import { SelectCard, StepChecklist, StepHeading, StepSection, TypeTag } from '../components/wizard/parts.jsx'
import ColourOwnText from '../aiListing/ColourOwnText.jsx'
import WriteWithAi from '../aiListing/WriteWithAi.jsx'
import BestSellerStyle from '../components/BestSellerStyle.jsx'
import FinalText from '../components/FinalText.jsx'
import { normaliseFees } from '../utils/flipkartFees.js'
import { detailGaps } from '../utils/listingChecks.js'
import { auditDesign } from '../utils/flipkartAudit.js'
import { auditMeesho } from '../utils/meeshoAudit.js'
import { addColour, blankDesign, countSarees, colourText, flattenDesigns, isColourField, isDescriptionField, listingPerPhoto } from '../utils/designs.js'
import useTakenSkus, { keyOf } from '../utils/useTakenSkus.js'
import { colourSwatch, sareeColourName, swatchBackground } from '../utils/sareeSwatch.js'
import { PLATFORMS, designFields, fieldValue, flipkartPrice, formFields, imageSlotsOf, platformRows, setFieldValue, setSameDescription } from '../utils/platforms.js'
import { liveIssues } from '../utils/wordCheck.js'
import {
  STEP, STEPS, TYPE_LABEL, accountIssues, blankWizard, designIssues, detailIssues, draftNameFor, hasWork, reachableStep, sareeCountText,
  savedState, selectionOf, typeIssues, wizardFromSaved, workOf,
} from '../utils/wizard.js'

// This browser's copy of the work in progress (kept on every change, so a refresh never loses it).
const DRAFT_KEY = 'cm:new-catalogue-draft'
const MAX_PHOTO_MB = 10
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const PLATFORM_INFO = {
  Meesho: { icon: ShoppingBag, text: 'Supplier Panel bulk upload. One file for each Meesho account.' },
  Flipkart: { icon: Store, text: 'Seller Hub catalogue template. Each account needs its own fresh template.' },
}

function download(url) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

const readLocal = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY)) || {} } catch { return {} } }

export default function NewCatalogue() {
  const { accounts } = useApp()
  const toast = useToast()
  const [templates, setTemplates] = useState([])
  const [categories, setCategories] = useState([])
  const [photoHosting, setPhotoHosting] = useState(null)
  const [batches, setBatches] = useState([])
  const [loaded, setLoaded] = useState(false)

  // The whole wizard: marketplaces, accounts, New/Existing per marketplace, category, templates, sarees, step.
  const saved = useMemo(readLocal, [])
  const [w, setW] = useState(() => wizardFromSaved(saved, []))
  const [accountFiles, setAccountFiles] = useState({}) // `${templateId}:${accountId}` → that account's own template file name
  const [result, setResult] = useState(null) // { problems, duplicates, accountProblems, warnings } after a blocked save
  const [finished, setFinished] = useState(null) // { batches: [made], remade: [batch] } after the final action
  const [liveAudit, setLiveAudit] = useState(null) // { market, context } while a Listing Audit of a live listing is open
  const [saving, setSaving] = useState(false)
  const [uploadingKey, setUploadingKey] = useState(null)
  const [freshBusy, setFreshBusy] = useState(null) // account id, or 'Meesho', while its fresh template uploads
  const [clearing, setClearing] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [showErrors, setShowErrors] = useState(false) // mark every missing field in step 4, after "Show what's missing"
  const [styling, setStyling] = useState(null) // key of the design open in Best seller style
  const [writing, setWriting] = useState(null) // key of the design open in Write with AI
  // Flipkart rate card for the bank settlement estimate (starting values until the seller saves theirs).
  const [fees, setFees] = useState(() => normaliseFees(null))
  const [feesOpen, setFeesOpen] = useState(false)
  // Drafts in the database.
  const [draftsOpen, setDraftsOpen] = useState(false)
  const [pasting, setPasting] = useState(null) // { d, c } while photo links are pasted for a colour
  const [params, setParams] = useSearchParams()
  const [drafts, setDrafts] = useState(null)
  const [draftBusy, setDraftBusy] = useState(null) // 'save' | draft id
  const [openingDraft, setOpeningDraft] = useState(null) // a draft to open after confirming the current work is replaced
  const [savedWork, setSavedWork] = useState(() => (saved.draftId ? workOf(wizardFromSaved(saved, [])) : null))
  const [savedAt, setSavedAt] = useState(null)
  // Making a file again for an Existing catalogue (asked again on the review step).
  const [remaking, setRemaking] = useState(null)
  const [remakeAsk, setRemakeAsk] = useState(null) // { id, fields, values }
  const [remakeWarn, setRemakeWarn] = useState(null) // { id, warnings, body }
  const topRef = useRef(null)

  const loadBatches = useCallback(() => builderApi.batches().then((b) => { setBatches(b); return b }).catch(() => []), [])
  useEffect(() => {
    Promise.all([templatesApi.list(), sareeCategoriesApi.list(), photoHostingApi.get().catch(() => null)])
      .then(([t, c, p]) => { setTemplates(t); setCategories(c); setPhotoHosting(p) })
      .catch((err) => toast(apiError(err).message, 'error', 'Could not load'))
      .finally(() => setLoaded(true))
    loadBatches()
    flipkartFeesApi.get().then((f) => f && setFees(normaliseFees(f))).catch(() => {})
  }, [toast, loadBatches])

  const saveFees = async (f) => {
    try {
      setFees(normaliseFees(await flipkartFeesApi.save(f)))
      setFeesOpen(false)
      toast('Fee settings saved. The bank settlement uses them now.')
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
    }
  }

  // Keep the work in progress in this browser, so a refresh doesn't lose it.
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(savedState(w)))
  }, [w])

  // ---- What is picked ----
  const activeAccounts = accounts.filter((a) => a.status === 'active')
  const activeCategories = categories.filter((c) => c.active)
  const accountsOf = (m) => activeAccounts.filter((a) => a.marketplace === m)
  const templatesOf = (m) => templates.filter((t) => t.marketplace === m)
  const sel = selectionOf(w, activeAccounts)
  const { chosenBy, newPlatforms, existingPlatforms } = sel
  // The sarees typed in step 4 go to the New marketplaces only.
  const platforms = newPlatforms
  const newBy = Object.fromEntries(PLATFORMS.map((m) => [m, platforms.includes(m) ? chosenBy[m] : []]))
  const chosenNew = PLATFORMS.flatMap((m) => newBy[m])
  const both = platforms.length > 1
  const hasM = newBy.Meesho.length > 0
  const hasF = newBy.Flipkart.length > 0
  const designs = w.designs
  // Meesho accounts that take photo listings (switched on in Seller Accounts), and those that get the first listing only.
  const mPhotoOn = newBy.Meesho.filter((a) => a.meeshoPhotoListings)
  const mPhotoOff = newBy.Meesho.filter((a) => !a.meeshoPhotoListings)
  const photoNote = !hasM ? ''
    : !mPhotoOff.length ? 'They go to Meesho too (photo listings are on for these Meesho accounts). Try one design first and check QC.'
      : !mPhotoOn.length ? 'They go to Flipkart only. To send them to Meesho too, switch on photo listings for the account in Seller Accounts.'
        : `They go to Flipkart and to ${mPhotoOn.map((a) => a.label).join(', ')}; ${mPhotoOff.map((a) => a.label).join(', ')} get${mPhotoOff.length === 1 ? 's' : ''} the first listing of each colour only.`
  const templateOf = (m) => templates.find((t) => t.id === w.templateIds[m])
  // The templates in use: one per New marketplace.
  const used = Object.fromEntries(PLATFORMS.map((m) => [m, platforms.includes(m) ? templateOf(m) || null : null]))
  const usedTemplates = platforms.map((m) => used[m]).filter(Boolean)
  const existingBatch = (m) => (existingPlatforms.includes(m) ? batches.find((b) => b.id === w.existing[m]) || null : null)

  // ---- Changing the state ----
  const update = (patch) => { setW((x) => ({ ...x, ...(typeof patch === 'function' ? patch(x) : patch) })); setResult(null); setFinished(null) }
  const setDesigns = (fn) => update((x) => ({ designs: fn(x.designs) }))

  // A saved copy from the older one-page screen knows its accounts, not its marketplaces: once the accounts load,
  // its marketplaces are those of its accounts, as New catalogues.
  const upgraded = useRef(false)
  useEffect(() => {
    if (upgraded.current || !accounts.length) return
    upgraded.current = true
    if (!saved.platforms && Array.isArray(saved.accountIds) && saved.accountIds.length) {
      const up = wizardFromSaved(saved, accounts)
      setW((x) => ({ ...x, platforms: up.platforms, types: up.types }))
    }
  }, [accounts, saved])

  // Accounts that are gone or switched off leave the selection; a single active account is picked for you.
  useEffect(() => {
    if (!loaded) return
    const valid = w.accountIds.filter((id) => activeAccounts.some((a) => a.id === id))
    if (valid.length !== w.accountIds.length) setW((x) => ({ ...x, accountIds: valid }))
    else if (!valid.length && !w.platforms.length && activeAccounts.length === 1) setW((x) => ({ ...x, platforms: [activeAccounts[0].marketplace], accountIds: [activeAccounts[0].id] }))
    const next = { ...w.templateIds }
    let changed = false
    for (const m of PLATFORMS) {
      const want = templatesOf(m).some((t) => t.id === next[m]) ? next[m] : templatesOf(m)[0]?.id || ''
      if ((next[m] || '') !== want) { next[m] = want; changed = true }
    }
    if (changed) setW((x) => ({ ...x, templateIds: next }))
  }, [loaded, accounts, templates, w.accountIds, w.templateIds, w.platforms.length])

  // Flipkart: the name of each account's own copy of the template (the New template, and an Existing catalogue's).
  const flipkartTemplateIds = [...new Set([w.templateIds.Flipkart, existingBatch('Flipkart')?.template?.id].filter(Boolean))].join(',')
  useEffect(() => {
    if (!flipkartTemplateIds) return
    Promise.all(flipkartTemplateIds.split(',').map((tid) => templatesApi.accountFiles(tid).then((files) => (files || []).map((f) => [`${tid}:${f.accountId}`, f.fileName])).catch(() => [])))
      .then((lists) => setAccountFiles(Object.fromEntries(lists.flat())))
  }, [flipkartTemplateIds])

  const category = categories.find((c) => c.id === w.categoryId)
  // Photos: as many as the template that takes the most; a template that takes fewer gets the first ones.
  const imageSlots = usedTemplates.length ? Math.max(...usedTemplates.map(imageSlotsOf)) : 4
  const fewerPhotos = both && usedTemplates.length === 2 && imageSlotsOf(used.Meesho) !== imageSlotsOf(used.Flipkart)
    ? (imageSlotsOf(used.Meesho) < imageSlotsOf(used.Flipkart) ? ['Meesho', imageSlotsOf(used.Meesho)] : ['Flipkart', imageSlotsOf(used.Flipkart)])
    : null
  const fields = useMemo(() => formFields(used), [used.Meesho, used.Flipkart])
  // Typed once per design, and typed for each colour (saree colour, blouse colour …).
  const sharedDesignFields = fields.shared.filter((f) => !f.colour)
  const onlyDesignFields = Object.fromEntries(PLATFORMS.map((m) => [m, fields.only[m].filter((f) => !f.colour)]))
  const colourFields = [...fields.shared.filter((f) => f.colour), ...PLATFORMS.flatMap((m) => fields.only[m].filter((f) => f.colour))]
  const allDesignFields = [...sharedDesignFields, ...PLATFORMS.flatMap((m) => onlyDesignFields[m])]
  const descriptionField = allDesignFields.find((f) => isDescriptionField(f.column.header))
  // Blocked words, checked while typing with the list from Settings (the backend checks every file again).
  const { rules: wordRules, offline: wordRulesOffline } = useWordRules(category?.name)
  const checkedDesigns = useDeferredValue(designs)
  const wordIssues = useMemo(() => liveIssues(checkedDesigns, { used, category, rules: wordRules }), [checkedDesigns, used.Meesho, used.Flipkart, category, wordRules])
  const descriptionHeaders = descriptionField ? descriptionField.links.map((l) => l.column.header) : []
  // Fields whose problems belong to one colour rather than the whole design.
  const colourHeaders = new Set(['sku', 'images', ...usedTemplates.flatMap((t) => t.columns.filter((c) => c.rowField === 'sku' || c.rowField?.startsWith('image') || (c.source === 'row' && isColourField(c.header))).map((c) => c.header))])
  // Flipkart writes its own product title, so its template has no product name column.
  const askName = usedTemplates.some((t) => t.columns.some((c) => c.rowField === 'productName'))
  const skuLimits = usedTemplates.map((t) => t.columns.find((c) => c.rowField === 'sku' && c.maxLength)?.maxLength).filter(Boolean)
  const skuLimit = skuLimits.length ? Math.min(...skuLimits) : undefined
  // Flipkart takes each downloaded template file only once ("Feed is already present in our system. Please
  // download a new file."). A Flipkart account whose template file already made a catalogue here needs a new one.
  const flipkartFileOf = (a, tid = w.templateIds.Flipkart) => accountFiles[`${tid}:${a.id}`] || templates.find((t) => t.id === tid)?.fileName
  const usedFileBatch = (a, tid = w.templateIds.Flipkart) => batches.find((b) => b.marketplace === 'Flipkart' && b.account.id === a.id && b.downloadName && b.downloadName === flipkartFileOf(a, tid))
  const reusedFiles = newBy.Flipkart.map((a) => [a, usedFileBatch(a)]).filter(([, b]) => b)
  const accountProblem = (id) => result?.accountProblems?.find((p) => p.accountId === id)

  // ---- What each step still needs (worked out on every change, so going back and changing something
  // re-checks every later step, and a later step locks again until it is fixed) ----
  const formIssues = useMemo(
    () => (platforms.length ? designIssues(designs, { fields, askName, skuLimit, separatePrice: both, hasFlipkart: hasF }) : []),
    [designs, fields, askName, skuLimit, both, hasF, platforms.length],
  )
  // A SKU that any account already has, on Meesho or Flipkart, stops this step. When only accounts that aren't
  // ticked have it, the seller can say it is the same saree: the colour then remembers that SKU (sameSaree).
  const { takenOf, check: checkSkus } = useTakenSkus(platforms.length ? designs.flatMap((dz) => dz.colours.map((cz) => cz.sku)) : [], chosenNew.map((a) => a.id), batches)
  const isSameSaree = (cz) => Boolean(cz.sameSaree) && cz.sameSaree === keyOf(cz.sku)
  const [checkingSkus, setCheckingSkus] = useState(false)
  const skuIssues = platforms.length
    ? designs.flatMap((dz, d) => dz.colours.map((cz, c) => ({ d, c, field: 'sku', taken: takenOf(cz.sku), same: isSameSaree(cz) }))).filter((x) => x.taken && !(x.taken.confirm && x.same)).map((x) => ({ ...x, message: x.taken.message }))
    : []
  const issues = [
    accountIssues(w, activeAccounts),
    typeIssues(w, activeAccounts),
    loaded ? detailIssues(w, { sel, category, used, reusedFiles, batches }) : [{ message: 'Loading templates and categories…' }],
    [...skuIssues, ...formIssues],
    [],
  ]
  // After the files are made the review shows what was made, even though the sarees now start empty again.
  const step = finished ? STEP.review : loaded ? reachableStep(w.step, issues) : w.step
  const stepStatus = (i) => {
    if (i === step) return 'current'
    if (reachableStep(i, issues) < i) return 'locked'
    if (i === STEP.review) return finished ? 'complete' : 'upcoming'
    if (!issues[i].length && (i < step || i <= w.furthest)) return 'complete'
    return 'upcoming'
  }
  // What was chosen in each finished step, shown in the step bar.
  const pickedMarkets = PLATFORMS.filter((m) => chosenBy[m].length)
  const chosenIn = {
    accounts: pickedMarkets.flatMap((m) => chosenBy[m]).map((a) => a.storeName).join(', '),
    type: new Set(pickedMarkets.map((m) => w.types[m])).size > 1 ? 'New and existing' : TYPE_LABEL[w.types[pickedMarkets[0]]],
    details: [platforms.length ? category?.name : '', ...existingPlatforms.map((m) => existingBatch(m)?.batchCode)].filter(Boolean).join(', '),
    sarees: platforms.length ? sareeCountText(designs) : '',
  }
  const goTo = async (i) => {
    const to = reachableStep(i, issues)
    if (to > STEP.sarees && step <= STEP.sarees && platforms.length) {
      // The review opens only when every SKU is new, also for a SKU typed a moment ago.
      setCheckingSkus(true)
      try {
        const confirmed = new Set(designs.flatMap((dz) => dz.colours.filter(isSameSaree).map((cz) => cz.sameSaree)))
        const taken = (await checkSkus()).filter((x) => !(x.confirm && confirmed.has(keyOf(x.sku))))
        if (taken.length) return toast(taken.length === 1 ? taken[0].message : `${taken.length} SKUs already exist in your accounts. They are marked in red.`, 'error', 'This SKU already exists')
      } catch (err) {
        return toast(apiError(err).message, 'error', 'Could not check the SKUs')
      } finally {
        setCheckingSkus(false)
      }
    }
    setW((x) => ({ ...x, step: to, furthest: Math.max(x.furthest, to) }))
    setShowErrors(false)
    requestAnimationFrame(() => topRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }))
  }

  // ---- Step 1 and 2 ----
  const togglePlatform = (m) => update((x) => {
    const on = x.platforms.includes(m)
    return {
      platforms: on ? x.platforms.filter((p) => p !== m) : PLATFORMS.filter((p) => p === m || x.platforms.includes(p)),
      // Un-picking a marketplace un-ticks its accounts, so nothing goes to them by mistake.
      accountIds: on ? x.accountIds.filter((id) => !accountsOf(m).some((a) => a.id === id)) : x.accountIds,
      types: on ? { ...x.types, [m]: '' } : x.types,
      existing: { ...x.existing, [m]: '' },
    }
  })
  const toggleAccount = (a) => update((x) => ({
    accountIds: x.accountIds.includes(a.id) ? x.accountIds.filter((id) => id !== a.id) : [...x.accountIds, a.id],
    // An existing catalogue belongs to one account: changing the accounts means picking it again.
    existing: { ...x.existing, [a.marketplace]: '' },
  }))
  const setType = (m, t) => update((x) => ({ types: { ...x.types, [m]: t }, existing: { ...x.existing, [m]: t === 'existing' ? x.existing[m] : '' } }))

  // ---- Step 3: fresh templates ----
  // A fresh Flipkart template for one account (Flipkart puts the seller ID in it and takes each file once).
  const freshFlipkart = async (a, file, tid = w.templateIds.Flipkart) => {
    if (!tid) return toast('Upload a Flipkart template on Platform Templates first.', 'error')
    setFreshBusy(a.id)
    try {
      const res = await templatesApi.uploadAccountFile(tid, a.id, file)
      setAccountFiles((x) => ({ ...x, [`${tid}:${a.id}`]: res.fileName }))
      setResult(null)
      toast(res.newFields?.length ? `${a.storeName}: new template added. It has new fields: ${res.newFields.join(', ')}. Save will say if any need a value.` : `${a.storeName}: fresh template added. Your saved details are kept.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Template not added')
    } finally {
      setFreshBusy(null)
    }
  }
  // A fresh Meesho template: one file for every Meesho account; replaces the main one and keeps its settings.
  const freshMeesho = async (file) => {
    setFreshBusy('Meesho')
    try {
      const res = await templatesApi.upload(file, 'Meesho')
      setTemplates(await templatesApi.list())
      setW((x) => ({ ...x, templateIds: { ...x.templateIds, Meesho: res.template.id } }))
      setResult(null)
      toast(res.replaced ? 'Fresh Meesho template added. Your saved settings are kept.' : `New Meesho template “${res.template.name}” added. Fill its details on Platform Templates if Save asks for them.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Template not added')
    } finally {
      setFreshBusy(null)
    }
  }

  // What's still missing in the saved setup for each platform's template, its chosen accounts and the category.
  const setupGaps = useMemo(() => {
    const gaps = []
    for (const m of platforms) {
      const template = used[m]
      if (!template) continue
      const tag = (x) => (both ? `${m}: ${x}` : x)
      const categoryValues = category?.presets.find((p) => p.template === template.id)?.values || {}
      for (const c of template.columns) {
        if (c.required && !c.hidden && ((c.source === 'fixed' && !c.fixedValue) || (c.source === 'category' && category && !categoryValues[c.header] && !c.defaultValue))) gaps.push(tag(c.header))
      }
      for (const a of newBy[m]) {
        for (const c of template.columns) {
          if (c.required && c.source === 'account' && !(a.listingDefaults || {})[c.header]) gaps.push(`${c.header} (${a.label})`)
        }
      }
    }
    return gaps
  }, [platforms.join(), used.Meesho, used.Flipkart, chosenNew.map((a) => a.id).join(), category])

  // Optional details still empty (buyers filter by them) and fabric fields using the template's default, per platform.
  const gaps = useMemo(() => {
    const out = { recommended: [], defaults: [] }
    for (const m of platforms) {
      const g = detailGaps({ template: used[m], category, accounts: newBy[m], designs })
      out.recommended.push(...g.recommended.map((x) => ({ ...x, platform: m })))
      out.defaults.push(...g.defaults.map((x) => ({ ...x, platform: m })))
    }
    return out
  }, [platforms.join(), used.Meesho, used.Flipkart, category, chosenNew.map((a) => a.id).join(), designs])
  const gapGroups = useMemo(() => {
    const by = new Map()
    for (const g of gaps.recommended) {
      const k = `${g.platform}|${g.where}`
      if (!by.has(k)) by.set(k, { platform: g.platform, where: g.where, fields: [] })
      by.get(k).fields.push(g.field)
    }
    return [...by.values()]
  }, [gaps])

  // ---- Step 4: sarees ----
  // Values from the listing checks. The description is typed once for both platforms, so it goes into each
  // platform's description field, unless the design has its own text for each.
  const fillListing = (d, values) => setDesigns((ds) => ds.map((x, j) => {
    if (j !== d) return x
    let extra = { ...x.extra }
    for (const [header, value] of Object.entries(values)) {
      extra = isDescriptionField(header) && descriptionField && x.dSame !== false ? setFieldValue(descriptionField, extra, value) : { ...extra, [header]: value }
    }
    return { ...x, extra }
  }))
  const setDesign = (d, patch) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, ...patch } : x)))
  // Write with AI finds its design by key: a result can arrive after designs above it were added or removed.
  const patchDesign = (key, patch) => setDesigns((ds) => ds.map((x) => (x.key === key ? { ...x, ...patch } : x)))
  const setColour = (d, c, patch) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.map((y, k) => (k === c ? { ...y, ...patch } : y)) } : x)))
  const removeColour = (d, c) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.filter((_, k) => k !== c) } : x)))
  // Which design and colour each saree row sent on Save is, so problems show in the right place.
  const { place } = useMemo(() => flattenDesigns(designs), [designs])
  // Photo listings a marketplace may refuse as the same product: take them all out of the form at once
  // (a design left with no colour goes too), then Save again.
  const leaveOutWarned = () => {
    const out = new Set((result?.warnings || []).map((x) => place[x.row]).filter(Boolean).map((p) => `${p.d}:${p.c}`))
    setDesigns((ds) => ds.map((x, d) => ({ ...x, colours: x.colours.filter((_, c) => !out.has(`${d}:${c}`)) })).filter((x) => x.colours.length))
    toast(`Left out ${out.size} listing${out.size === 1 ? '' : 's'}. Press ${finalLabel} again.`)
  }

  const fileInputs = useRef({})
  // Photos are checked here first (type and size), then uploaded; they land on the colour with this key, even if
  // rows above it are removed while uploading.
  const addPhotos = async (d, c, files) => {
    const target = designs[d].colours[c]
    const room = imageSlots - target.images.length
    const all = [...files]
    const bad = all.filter((f) => !PHOTO_TYPES.includes(f.type))
    const big = all.filter((f) => PHOTO_TYPES.includes(f.type) && f.size > MAX_PHOTO_MB * 1024 * 1024)
    if (bad.length) toast(`${bad.map((f) => f.name).join(', ')}: only JPG, PNG or WEBP photos can be added.`, 'error', 'Photo not added')
    if (big.length) toast(`${big.map((f) => f.name).join(', ')}: larger than ${MAX_PHOTO_MB} MB. Save a smaller copy and add it again.`, 'error', 'Photo not added')
    const ok = all.filter((f) => !bad.includes(f) && !big.includes(f))
    const list = ok.slice(0, room)
    if (!ok.length) return
    if (!list.length) return toast(`This platform takes up to ${imageSlots} photos per saree.`, 'info')
    if (ok.length > list.length) toast(`Only ${list.length} more photo${list.length === 1 ? '' : 's'} fit${list.length === 1 ? 's' : ''} (up to ${imageSlots} per saree). The rest were not added.`, 'info')
    setUploadingKey(target.key)
    try {
      const imgs = await builderApi.uploadImages(list)
      setDesigns((ds) => ds.map((x) => ({ ...x, colours: x.colours.map((y) => (y.key === target.key ? { ...y, images: [...y.images, ...imgs.map((m) => m.url)].slice(0, imageSlots) } : y)) })))
      toast(`${imgs.length} photo${imgs.length === 1 ? '' : 's'} uploaded.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Photo not added')
    } finally {
      setUploadingKey(null)
    }
  }
  // One listing per photo: the same saree again with each other photo first and its own SKU (… 001 → 002, 003 …).
  const makeListingPerPhoto = (d, c) => {
    const cz = designs[d].colours[c]
    if (!cz.sku.trim()) return toast('Type the SKU first, e.g. DOT SQUARE - BLACK 001. The new listings get 002, 003 …', 'info')
    const next = listingPerPhoto(designs, d, c, skuLimit)
    const made = next[d].colours.slice(c + 1, c + cz.images.length).map((x) => x.sku)
    setDesigns(() => next)
    toast(`Added ${made.length} listing${made.length === 1 ? '' : 's'}: ${made.join(', ')}. Each has a different main photo. You can change the SKUs.${photoNote ? ` ${photoNote}` : ''}`)
  }
  const pasteLink = (d, c) => {
    setPasting({ d, c })
  }

  // Problems from the server (after a blocked save) and, once asked, everything the form still needs.
  const allIssues = [
    ...(result?.duplicates || []).filter((x) => !skuIssues.some((s) => s.message === x.message)).map((x) => ({ row: x.row, dup: true, colour: true, message: x.message })),
    ...(result?.problems || []).map((p) => ({ row: p.row, dup: false, colour: colourHeaders.has(p.field), message: p.message })),
  ].map((x) => ({ ...x, at: place[x.row] })).filter((x) => x.at)
    .concat(skuIssues.map((x) => ({ ...x, dup: true, colour: true, at: { d: x.d, c: x.c } })))
    .concat(showErrors ? formIssues.filter((x) => x.d !== undefined).map((x) => ({ ...x, colour: x.c !== undefined, at: { d: x.d, c: x.c } })) : [])
  const colourIssues = (d, c) => allIssues.filter((x) => x.colour && x.at.d === d && x.at.c === c)
  // A missing price is the same problem for every colour: show it once, on the design.
  const designIssuesOf = (d) => [...new Map(allIssues.filter((x) => !x.colour && x.at.d === d).map((x) => [x.message, x])).values()]

  // ---- Existing catalogues: live status and making the file again ----
  const saveLive = async (b, skus) => {
    try {
      const nb = await builderApi.markLive(b.id, skus)
      setBatches((bs) => bs.map((x) => (x.id === nb.id ? nb : x)))
      const n = nb.rows.filter((r) => r.live).length
      toast(n ? `${n} saree${n === 1 ? ' is' : 's are'} marked live on ${nb.account.label}. A file made again leaves ${n === 1 ? 'it' : 'them'} out.` : 'No sarees are marked live.')
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
    }
  }
  // Flipkart refused a file ("Feed is already present"): after a new template is uploaded for the account, the same
  // catalogue is made again from its saved sarees, for that account only. Returns the new batch, or null.
  const remakeBatch = async (b, body = {}) => {
    setRemaking(b.id)
    try {
      const nb = await builderApi.remakeBatch(b.id, body)
      setRemakeAsk(null)
      setRemakeWarn(null)
      toast(`${nb.batchCode} remade for ${nb.account.label}${nb.downloadName ? ` as ${nb.downloadName}` : ''}. Downloading…`, 'success')
      download(builderApi.batchFileUrl(nb.id))
      loadBatches()
      return nb
    } catch (err) {
      const data = err.response?.data
      const ask = data?.ask
      if (ask?.length) setRemakeAsk({ id: b.id, fields: ask, values: Object.fromEntries(ask.map((f) => [f, ''])) })
      else if (data?.error?.code === 'LOOKALIKE') { setRemakeAsk(null); setRemakeWarn({ id: b.id, warnings: data.warnings || [], body }) }
      else toast(apiError(err).message, 'error', 'Not remade')
      return null
    } finally {
      setRemaking(null)
    }
  }

  // ---- Final action ----
  const existingToMake = existingPlatforms.map((m) => existingBatch(m)).filter((b) => b && b.rows.some((r) => !r.live))
  const existingAllLive = existingPlatforms.map((m) => existingBatch(m)).filter((b) => b && !b.rows.some((r) => !r.live))
  const finalLabel = platforms.length && existingToMake.length ? 'Generate & prepare files'
    : platforms.length ? (chosenNew.length > 1 ? 'Generate upload files' : 'Generate upload file')
      : existingToMake.length ? 'Prepare updated file' : 'Nothing to make'
  const allValid = issues.every((x) => !x.length)
  const canFinish = allValid && (platforms.length > 0 || existingToMake.length > 0)

  const newRequest = () => ({
    categoryId: w.categoryId,
    groups: platforms.map((m) => ({
      templateId: used[m].id,
      accountIds: newBy[m].map((a) => a.id),
      rows: platformRows(designs, m, used[m], { separatePrice: both }),
    })),
  })
  const finish = async ({ acceptWarnings = false } = {}) => {
    if (!canFinish) return
    setSaving(true)
    setResult(null)
    const made = []
    const remade = []
    try {
      if (platforms.length) {
        // One group per New marketplace: its template, its chosen accounts, and the sarees as that marketplace's rows.
        const out = await builderApi.generateMulti({
          ...newRequest(),
          ...(acceptWarnings ? { acceptWarnings: true } : {}),
          sameSaree: designs.flatMap((dz) => dz.colours.filter(isSameSaree).map((cz) => cz.sku.trim())),
        })
        made.push(...out)
        toast(`${out.length} file${out.length === 1 ? '' : 's'} ready: ${out.map((b) => `${b.account.label} (${b.rows.length})`).join(', ')}. Downloading…`, 'success', 'All clear')
        download(out.length === 1 ? builderApi.batchFileUrl(out[0].id) : builderApi.zipUrl(out.map((b) => b.id)))
      }
      for (const b of existingToMake) {
        const nb = await remakeBatch(b)
        if (nb) remade.push(nb)
      }
      const allDone = remade.length === existingToMake.length
      if (made.length || remade.length) {
        setFinished({ batches: made, remade })
        // Made: the sarees start empty for the next catalogue; marketplaces, accounts and category stay picked.
        setW((x) => ({ ...x, designs: made.length ? [blankDesign()] : x.designs, step: STEP.review, furthest: STEP.review, ...(allDone ? { draftId: '', draftName: '' } : {}) }))
        if (allDone && w.draftId) {
          // The draft is now a catalogue: it leaves the drafts list.
          draftsApi.remove(w.draftId).catch(() => {})
          setSavedWork(null)
        }
        loadBatches()
      }
    } catch (err) {
      const data = err.response?.data
      if (err.response?.status === 409 && (data?.duplicates || data?.problems)) {
        setResult({ problems: data.problems || [], duplicates: data.duplicates || [], accountProblems: data.accountProblems || [], warnings: data.warnings || [] })
        toast(data.error.message, 'error', 'Nothing was made')
      } else {
        const { message, fields: errFields } = apiError(err)
        // Field errors from the form check look like "groups.1.rows.2.price" (platform 1, saree 2).
        const rowErrors = Object.entries(errFields || {}).map(([k, v]) => [/^groups\.(\d+)\.rows\.(\d+)\.?(\w*)/.exec(k), v]).filter(([m]) => m)
        if (rowErrors.length) setResult({ problems: rowErrors.map(([m, v]) => ({ row: Number(m[2]), field: m[3], message: both ? `${platforms[Number(m[1])]}: ${v}` : v })), duplicates: [] })
        toast(message, 'error', 'Not saved')
      }
    } finally {
      setSaving(false)
    }
  }

  const blocked = result && (result.duplicates.length > 0 || result.problems.length > 0 || result.accountProblems?.length > 0)
  const onlyBlockedWords = blocked && !result.duplicates.length && !result.accountProblems?.length && result.problems.every((p) => p.blockedWord)
  const onlyWarnings = result && !blocked && result.warnings?.length > 0

  // ---- Drafts ----
  const dirty = hasWork(w) && workOf(w) !== savedWork
  const draftSummary = () => ({ step, platforms: w.platforms, types: Object.fromEntries(w.platforms.map((m) => [m, w.types[m]])), accountIds: sel.chosen.map((a) => a.id), sarees: platforms.length ? countSarees(designs) : 0 })
  const saveDraft = async () => {
    setDraftBusy('save')
    try {
      const name = w.draftName || draftNameFor(w)
      const state = { ...savedState(w), step, draftId: undefined, draftName: undefined }
      const d = w.draftId
        ? await draftsApi.update(w.draftId, { name, state, summary: draftSummary() }).catch((err) => (err.response?.status === 404 ? draftsApi.create({ name, state, summary: draftSummary() }) : Promise.reject(err)))
        : await draftsApi.create({ name, state, summary: draftSummary() })
      setW((x) => ({ ...x, draftId: d.id, draftName: d.name }))
      setSavedWork(workOf(w))
      setSavedAt(new Date())
      setDrafts(null)
      toast(`Saved as draft “${d.name}”. Open it later from Drafts, on this or any other computer.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Draft not saved')
    } finally {
      setDraftBusy(null)
    }
  }
  const openDrafts = () => {
    setDraftsOpen(true)
    setDrafts(null)
    draftsApi.list().then(setDrafts).catch((err) => { setDrafts([]); toast(apiError(err).message, 'error', 'Could not load drafts') })
  }
  const loadDraft = async (d) => {
    setDraftBusy(d.id)
    try {
      const full = await draftsApi.get(d.id)
      const next = wizardFromSaved({ ...full.state, draftId: full.id, draftName: full.name }, accounts)
      const gone = next.accountIds.filter((id) => !activeAccounts.some((a) => a.id === id))
      setW(next)
      setSavedWork(workOf(next))
      setSavedAt(new Date(full.updatedAt))
      setResult(null)
      setFinished(null)
      setDraftsOpen(false)
      setOpeningDraft(null)
      toast(gone.length ? `Opened “${full.name}”. ${gone.length} seller account${gone.length === 1 ? ' in it is' : 's in it are'} no longer active and ${gone.length === 1 ? 'was' : 'were'} taken out.` : `Opened “${full.name}”.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Draft not opened')
    } finally {
      setDraftBusy(null)
    }
  }
  // The Dashboard's "unfinished drafts" opens this page with the list of drafts.
  useEffect(() => {
    if (!params.get('drafts')) return
    openDrafts()
    setParams({}, { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const askOpenDraft = (d) => (dirty && d.id !== w.draftId ? setOpeningDraft(d) : loadDraft(d))
  const deleteDraft = async (d) => {
    setDraftBusy(d.id)
    try {
      await draftsApi.remove(d.id)
      setDrafts((xs) => (xs || []).filter((x) => x.id !== d.id))
      if (d.id === w.draftId) { setW((x) => ({ ...x, draftId: '', draftName: '' })); setSavedWork(null) }
      toast(`Draft “${d.name}” deleted.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
    } finally {
      setDraftBusy(null)
    }
  }

  // Leaving or refreshing the page with work that isn't saved as a draft: the browser asks first. (This browser
  // also keeps a copy, so a refresh brings the work back either way.)
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const startOver = () => {
    const next = blankWizard()
    setW(next)
    setSavedWork(null)
    setSavedAt(null)
    setResult(null)
    setFinished(null)
    setRestarting(false)
    toast('Started a new catalogue. Saved drafts and files already made are not touched.')
  }

  // ---- Screens ----
  const stepIssues = issues[step]
  const accountLine = (m) => chosenBy[m].map((a) => a.storeName).join(', ')

  const renderAccounts = () => (
    <>
      <StepHeading title="Marketplace & seller accounts" hint="Pick where this catalogue goes. A saree can go to Meesho and Flipkart together; each account gets its own file and its own records." />
      <div className="space-y-5">
        <StepSection title="Marketplace" hint="Pick one or both.">
          <div className="grid gap-3 sm:grid-cols-2">
            {PLATFORMS.map((m) => {
              const Icon = PLATFORM_INFO[m].icon
              const n = accountsOf(m).length
              return (
                <SelectCard key={m} multi selected={w.platforms.includes(m)} onClick={() => togglePlatform(m)} icon={Icon} title={m}
                  subtitle={`${n} active account${n === 1 ? '' : 's'}`} label={`${m} marketplace`}>
                  {PLATFORM_INFO[m].text}
                </SelectCard>
              )
            })}
          </div>
        </StepSection>
        {w.platforms.map((m) => (
          <StepSection key={m} title={<span className="flex items-center gap-2"><MarketplaceTag marketplace={m} /> accounts</span>}
            hint={`Only ${m} accounts are shown. Tick one or more: every ticked account gets the catalogue.`}>
            {accountsOf(m).length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {accountsOf(m).map((a) => (
                  <SelectCard key={a.id} multi selected={w.accountIds.includes(a.id)} onClick={() => toggleAccount(a)} title={a.storeName}
                    subtitle={`Seller ID ${a.sellerId}`} label={a.storeName}>
                    {m === 'Meesho' ? (a.meeshoPhotoListings ? 'Photo listings on' : 'Photo listings off') : (a.email || '')}
                  </SelectCard>
                ))}
              </div>
            ) : <p className="text-sm text-slate-500">No active {m} accounts. <Link className="font-medium text-indigo-700 hover:underline" to="/accounts">Add one in Seller Accounts</Link>.</p>}
          </StepSection>
        ))}
        {!activeAccounts.length && (
          <p className="text-sm text-slate-500">No active seller accounts. <Link className="font-medium text-indigo-700 hover:underline" to="/accounts">Add one in Seller Accounts</Link>.</p>
        )}
        {sel.chosen.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <span className="font-semibold">Selected: </span>
            {w.platforms.filter((m) => chosenBy[m].length).map((m, k) => <span key={m}>{k > 0 && ' · '}<b>{m}</b> → {accountLine(m)}</span>)}
          </div>
        )}
      </div>
    </>
  )

  const renderType = () => (
    <>
      <StepHeading title="Catalogue type" hint="Choose for each marketplace on its own. A saree can be a new catalogue on Meesho and an existing one on Flipkart." />
      <div className="space-y-5">
        {w.platforms.map((m) => {
          const accts = chosenBy[m]
          const theirs = batches.filter((b) => b.marketplace === m && accts.some((a) => a.id === b.account?.id)).length
          return (
            <StepSection key={m} title={<span className="flex flex-wrap items-center gap-2"><MarketplaceTag marketplace={m} /> <span className="text-sm font-medium text-slate-600">{accountLine(m)}</span></span>}>
              <div className="grid gap-3 md:grid-cols-2" role="group" aria-label={`${m} catalogue type`}>
                <SelectCard selected={w.types[m] === 'new'} onClick={() => setType(m, 'new')} icon={FilePlus2} title="New catalogue"
                  subtitle={`A catalogue that isn't on ${m} yet`} label={`${m}: New catalogue`}>
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>Type the sarees, upload photos</li>
                    <li>Set SKU, MRP and selling price</li>
                    <li>Audit as a new {m} listing</li>
                    <li>Generate the {m} upload file</li>
                  </ul>
                </SelectCard>
                <SelectCard selected={w.types[m] === 'existing'} onClick={() => setType(m, 'existing')} icon={FolderOpen} title="Existing catalogue"
                  subtitle={theirs ? `${theirs} catalogue${theirs === 1 ? '' : 's'} made here for ${accts.length === 1 ? 'this account' : 'these accounts'}` : 'None made here for this account yet'}
                  label={`${m}: Existing catalogue`}>
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>Pick a catalogue of the {m} account</li>
                    <li>Load its saved sarees and details</li>
                    <li>Mark live sarees, make the file again</li>
                    <li>Audit against the existing {m} listing</li>
                  </ul>
                </SelectCard>
              </div>
            </StepSection>
          )
        })}
        {w.platforms.length > 0 && (
          <div className="card overflow-hidden">
            <table className="w-full">
              <thead><tr><th className="th">Marketplace</th><th className="th">Seller account</th><th className="th">Catalogue type</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {w.platforms.map((m) => (
                  <tr key={m}><td className="td"><MarketplaceTag marketplace={m} /></td><td className="td">{accountLine(m) || '—'}</td><td className="td">{w.types[m] ? <TypeTag type={w.types[m]} /> : <span className="text-slate-400">Not chosen</span>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {stepIssues.some((x) => x.step === STEP.accounts) && (
          <button type="button" className="btn-secondary" onClick={() => goTo(STEP.accounts)}><ArrowLeft className="h-4 w-4" /> Change the accounts in step 1</button>
        )}
      </div>
    </>
  )

  const renderDetails = () => (
    <>
      <StepHeading title="Catalogue details" hint={platforms.length && existingPlatforms.length ? 'The category and template for the new catalogue, and the existing catalogue to work on.' : platforms.length ? 'The category fills the fabric details saved for it (HSN, weight, purity …); the template is the marketplace file it goes into.' : 'Pick the existing catalogue to work on.'} />
      <div className="space-y-5">
        {platforms.length > 0 && (
          <StepSection title={<span className="flex flex-wrap items-center gap-2">New catalogue {platforms.map((m) => <MarketplaceTag key={m} marketplace={m} />)}</span>}
            hint="Saved category details and account details are filled in for you; you type only what changes from saree to saree.">
            <div className="space-y-4">
              <div>
                <p className="label">Saree category <span className="text-red-700">*</span></p>
                {activeCategories.length ? (
                  <div className="flex flex-wrap gap-2">
                    {activeCategories.map((c) => <Choice key={c.id} active={w.categoryId === c.id} onClick={() => update({ categoryId: c.id })}>{c.name}</Choice>)}
                  </div>
                ) : <p className="text-sm text-slate-500"><Link className="font-medium text-indigo-700 hover:underline" to="/categories">Add a saree category</Link> first.</p>}
              </div>
              {platforms.filter((m) => templatesOf(m).length > 1).map((m) => (
                <div key={m}>
                  <p className="label">{m} template</p>
                  <div className="flex flex-wrap gap-2">
                    {templatesOf(m).map((t) => <Choice key={t.id} active={w.templateIds[m] === t.id} onClick={() => update((x) => ({ templateIds: { ...x.templateIds, [m]: t.id } }))}>{t.name}</Choice>)}
                  </div>
                </div>
              ))}
              {platforms.map((m) => used[m] && (
                <p key={m} className="text-sm text-slate-600"><MarketplaceTag marketplace={m} /> <span className="ml-1">Template: <b>{used[m].name}</b>{category ? <> · {category.name} details {category.presets?.some((p) => p.template === used[m].id) ? 'saved' : 'not saved yet'}</> : null}</span></p>
              ))}
              {hasF && newBy.Flipkart.map((a) => {
                const usedBy = usedFileBatch(a)
                const bad = usedBy || accountProblem(a.id)
                return (
                  <FreshTemplateBox key={a.id} marketplace="Flipkart" label={a.storeName} fileName={templateOf('Flipkart') ? flipkartFileOf(a) : ''} busy={freshBusy === a.id}
                    status={!templateOf('Flipkart') ? { bad: true, text: 'No Flipkart template yet' } : bad ? { bad: true, text: usedBy ? `Already used for ${usedBy.batchCode}: add a fresh one` : 'Already used: add a fresh one' } : { text: 'Not used yet' }}
                    onFile={(f) => freshFlipkart(a, f)} />
                )
              })}
              {hasM && (
                <FreshTemplateBox marketplace="Meesho" label={newBy.Meesho.length === 1 ? newBy.Meesho[0].storeName : `all ${newBy.Meesho.length} Meesho accounts (one file for all)`} fileName={templateOf('Meesho')?.fileName || ''} busy={freshBusy === 'Meesho'}
                  status={templateOf('Meesho') ? { text: `Added ${new Date(templateOf('Meesho').updatedAt || templateOf('Meesho').createdAt).toLocaleDateString()}` } : { bad: true, text: 'No Meesho template yet' }}
                  onFile={freshMeesho} />
              )}
              {reusedFiles.length > 0 && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                  <p className="font-semibold">Flipkart takes each template file only once</p>
                  {reusedFiles.map(([a, b]) => (
                    <p key={a.id}>{a.storeName}'s template file was already used for {b.batchCode} ({new Date(b.createdAt).toLocaleDateString()}). Flipkart will refuse it with “Feed is already present”.</p>
                  ))}
                  <p>In Flipkart Seller Hub, signed in to that account, download a fresh template, then add it in the <b>Fresh template</b> box above.</p>
                </div>
              )}
              {loaded && platforms.filter((m) => !used[m]).map((m) => (
                <p key={m} className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  No {m} template yet. <Link className="font-medium underline" to="/templates">Upload it on Platform Templates</Link>.
                </p>
              ))}
              {setupGaps.length > 0 && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {setupGaps.length} required detail{setupGaps.length === 1 ? ' is' : 's are'} not saved yet ({setupGaps.slice(0, 4).join(', ')}{setupGaps.length > 4 ? '…' : ''}).{' '}
                  <Link className="font-medium underline" to="/templates">Fill them in on Platform Templates</Link>.
                </p>
              )}
              {photoHosting && !photoHosting.configured && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  To upload photos here, <Link className="font-medium text-indigo-600 underline" to="/settings?tab=photos">add your Cloudinary keys in Settings</Link>. Until then you can paste image links.
                </p>
              )}
            </div>
          </StepSection>
        )}
        {existingPlatforms.map((m) => {
          const a = chosenBy[m][0]
          const b = existingBatch(m)
          const tid = b?.template?.id
          const usedBy = m === 'Flipkart' && a && tid ? usedFileBatch(a, tid) : null
          return (
            <StepSection key={m} title={`Existing ${m} catalogue`} hint={`Only catalogues of ${a?.storeName || 'the account'} are listed.`}>
              <ExistingCataloguePicker marketplace={m} account={a} batches={batches} value={w.existing[m]} onChange={(id) => update((x) => ({ existing: { ...x.existing, [m]: id } }))} />
              {m === 'Flipkart' && a && b && (
                <FreshTemplateBox marketplace="Flipkart" label={`${a.storeName}, to make ${b.batchCode} again`} fileName={flipkartFileOf(a, tid) || ''} busy={freshBusy === a.id}
                  status={usedBy ? { bad: true, text: `Already used for ${usedBy.batchCode}: add a fresh one before making the file again` } : { text: 'Not used yet' }}
                  onFile={(f) => freshFlipkart(a, f, tid)} />
              )}
            </StepSection>
          )
        })}
      </div>
    </>
  )

  const renderDesign = (dz, d) => {
    const shared = designIssuesOf(d)
    const many = dz.colours.length > 1
    const anyIssue = shared.length > 0 || dz.colours.some((_, c) => colourIssues(d, c).length > 0)
    return (
      <article key={dz.key} aria-label={`Design ${d + 1}`} className={`card overflow-hidden ${anyIssue ? 'border-red-300 ring-1 ring-red-200' : ''}`}>
        {/* The pallu: one band of cloth per colour of this design, dyed as each colour is picked. */}
        <div aria-hidden="true" className="flex h-2.5">
          {dz.colours.map((cz) => {
            const swatch = colourSwatch(cz.extra)
            return <span key={cz.key} className={`flex-1 ${swatch ? '' : 'swatch-empty'}`} style={swatch ? { background: swatchBackground(swatch) } : undefined} />
          })}
        </div>
        <header className="flex items-start gap-4 px-4 pt-4 pb-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <h3 className="text-lg leading-tight font-semibold text-slate-900">Design {d + 1}</h3>
            <p className={`mt-0.5 truncate text-sm ${dz.productName ? 'text-slate-600' : 'text-slate-400'}`}>
              {dz.productName || (askName ? 'No product name yet' : 'Flipkart writes the title from the details below')}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden items-center gap-1 sm:flex" aria-label={`${dz.colours.length} colour${many ? 's' : ''}`}>
              {dz.colours.map((cz, c) => <Swatch key={cz.key} extra={cz.extra} n={c + 1} className="h-7 w-5 text-[11px]" />)}
            </div>
            <span className="text-sm whitespace-nowrap text-slate-500">{dz.colours.length} colour{many ? 's' : ''}</span>
            {designs.length > 1 && (
              <button className="btn-ghost px-2 text-slate-400 hover:text-red-600" onClick={() => setDesigns((ds) => ds.filter((_, j) => j !== d))} aria-label={`Remove design ${d + 1}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>
        <DesignJump label={`Parts of design ${d + 1}`} parts={[
          [`${dz.key}-colours`, many ? 'Colours and photos' : 'Colour and photos', dz.colours.some((_, c) => colourIssues(d, c).length > 0)],
          (askName || descriptionField) && [`${dz.key}-title`, 'Title and description'],
          [`${dz.key}-details`, 'Details', shared.length > 0],
          [`${dz.key}-price`, 'Price'],
          ((hasM && used.Meesho) || (hasF && used.Flipkart)) && [`${dz.key}-check`, 'Listing check'],
          [`${dz.key}-final`, 'Final text'],
        ].filter(Boolean)} />

        <DesignPart id={`${dz.key}-colours`} title={many ? 'Colours and photos' : 'Colour and photos'} hint={many ? 'SKU, colour and photos for each' : 'SKU, colour and photos'}>
          <div className="space-y-3">
            {dz.colours.map((cz, c) => {
              const cIssues = colourIssues(d, c)
              const listed = cIssues.filter((x) => !x.taken?.confirm) // "Is this the same saree?" has its own box
              return (
                <div key={cz.key} className={`relative overflow-hidden rounded-md border py-3 pr-3 pl-7 ${cIssues.length ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50/60'}`}>
                  <Swatch extra={cz.extra} n={c + 1} className="absolute inset-y-0 left-0 w-4 items-start rounded-none pt-2 text-[11px]" />
                  <div className="flex items-start gap-3">
                    <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div><label className="label" htmlFor={`${cz.key}-sku-7`}>SKU <span className="text-red-700">*</span></label><input id={`${cz.key}-sku-7`} className="input" value={cz.sku} maxLength={skuLimit || undefined} onChange={(e) => setColour(d, c, { sku: e.target.value })}
                        placeholder={c > 0 && dz.colours[0].sku ? `e.g. ${dz.colours[0].sku} - RED` : 'e.g. NEW MORLO - BLUE 004'} /><CharCount value={cz.sku} max={skuLimit} /></div>
                      {colourFields.map((f) => (
                        <div key={f.key}>
                          <PlatformField field={both && f.links.length === 1 ? { ...f, column: { ...f.column, header: `${f.column.header} (${f.links[0].platform} only)` } } : f}
                            extra={cz.extra} onExtra={(extra) => setColour(d, c, { extra })} />
                        </div>
                      ))}
                    </div>
                    {many && (
                      <button className="btn-ghost mt-6 px-2 text-slate-400 hover:text-red-600" onClick={() => removeColour(d, c)} aria-label={`Remove colour ${c + 1} of design ${d + 1}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <div className="mt-3">
                    <p className="label">Photos <span className="text-red-700">*</span> <span className="font-normal text-slate-400">({cz.images.length}/{imageSlots}, the first is the main photo{fewerPhotos ? `. ${fewerPhotos[0]} takes the first ${fewerPhotos[1]}` : ''}. JPG, PNG or WEBP up to {MAX_PHOTO_MB} MB. Keep the same order for every colour, e.g. front, pallu, blouse, border. Only the SKU and the main photo are checked for duplicates)</span></p>
                    <div className="flex flex-wrap items-center gap-2">
                      {cz.images.map((url, k) => (
                        <div key={url + k} className="relative h-28 w-21 overflow-hidden rounded-md border border-slate-200 bg-slate-50">
                          <img src={url} alt={k === 0 ? 'Main photo' : `Photo ${k + 1}`} loading="lazy" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.opacity = 0.2; e.currentTarget.parentElement.title = 'This photo link does not open. Check it or add the photo again.' }} />
                          <button className="absolute top-0.5 right-0.5 cursor-pointer rounded bg-white p-1 text-slate-700 shadow-sm hover:text-red-600" onClick={() => setColour(d, c, { images: cz.images.filter((_, j) => j !== k) })} aria-label="Remove photo">
                            <X className="h-3.5 w-3.5" />
                          </button>
                          <span className="absolute bottom-0 left-0 rounded-tr bg-black/60 px-1 text-[10px] font-semibold text-white">{k === 0 ? 'Main' : k + 1}</span>
                          {k > 0 && (
                            // Same order for every colour (e.g. 1 front, 2 pallu, 3 blouse, 4 border): move a photo one place earlier.
                            <button className="absolute right-0.5 bottom-0.5 cursor-pointer rounded bg-white p-1 text-slate-700 shadow-sm hover:text-indigo-600" aria-label={`Move photo ${k + 1} to place ${k}`} title="Move one place earlier"
                              onClick={() => setColour(d, c, { images: cz.images.map((u, j) => (j === k - 1 ? cz.images[k] : j === k ? cz.images[k - 1] : u)) })}>
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      {cz.images.length < imageSlots && (
                        <>
                          <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" ref={(el) => { fileInputs.current[cz.key] = el }}
                            onChange={(e) => { addPhotos(d, c, e.target.files); e.target.value = '' }} />
                          <button className="btn-secondary h-28 flex-col border-dashed px-4" disabled={uploadingKey !== null || !photoHosting?.configured} onClick={() => fileInputs.current[cz.key]?.click()}
                            title={photoHosting?.configured ? '' : 'Add your Cloudinary keys in Settings first'}>
                            {uploadingKey === cz.key ? <Spinner className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />} {uploadingKey === cz.key ? 'Uploading…' : 'Add photos'}
                          </button>
                          <button className="btn-ghost h-28 flex-col px-4 text-xs" onClick={() => pasteLink(d, c)}><Link2 className="h-4 w-4" /> Paste link</button>
                        </>
                      )}
                    </div>
                    {cz.images.length > 1 && (
                      <button className="btn-secondary mt-3" onClick={() => makeListingPerPhoto(d, c)}
                        title={`Adds ${cz.images.length - 1} more listing${cz.images.length === 2 ? '' : 's'} of this saree, each with another photo first and the next SKU number (… 001 → … 002)`}>
                        <Copy className="h-5 w-5" /> Make photo listings
                      </button>
                    )}
                    {cz.images.length > 1 && hasM && (
                      <p className="mt-1 text-xs text-slate-500">Photo listings: {photoNote}</p>
                    )}
                  </div>
                  {c > 0 && askName && dz.productName && (
                    <p className="mt-3 truncate text-xs text-slate-500">
                      <span className="font-medium text-slate-600">Product name for this colour:</span> {colourText(dz, c).productName}
                    </p>
                  )}
                  {c > 0 && descriptionField && designFields([descriptionField], dz).filter((f) => fieldValue(f, dz.extra)).map((f) => (
                    <p key={f.key} className="mt-1 line-clamp-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-600">{f.label || f.column.header} for this colour:</span> {fieldValue(f, colourText(dz, c).extra)}
                    </p>
                  ))}
                  {c > 0 && cz.text && <ColourOwnText colour={cz} onChange={(text) => setColour(d, c, { text })} />}
                  {takenOf(cz.sku)?.confirm && (isSameSaree(cz) ? (
                    <p className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0" /> Same saree as in {takenOf(cz.sku).accounts.join(', ')}, so it keeps this SKU.
                      <button type="button" className="font-semibold text-indigo-700 underline" onClick={() => setColour(d, c, { sameSaree: '' })}>Undo</button>
                    </p>
                  ) : (
                    <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                      <p className="min-w-0 flex-1"><b>SKU {cz.sku.trim()} is already in {takenOf(cz.sku).accounts.join(', ')}.</b> Is this the same saree? If not, type a new SKU.</p>
                      <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setColour(d, c, { sameSaree: keyOf(cz.sku) })}>Yes, same saree</button>
                    </div>
                  ))}
                  {listed.length > 0 && (
                    <ul className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                      {listed.map((x, k) => <li key={k}>{x.dup ? '⛔ ' : '• '}{x.message}</li>)}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
          <button className="btn-secondary mt-3" onClick={() => setDesigns((ds) => ds.map((x, j) => (j === d ? addColour(x) : x)))}>
            <Palette className="h-4 w-4" /> Add another colour of this design
          </button>
        </DesignPart>

        {(askName || descriptionField) && (
          <DesignPart id={`${dz.key}-title`} title="Best seller style" hint="A title in the order of a listing that sells well, and a matching description">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" className="btn-primary" onClick={() => setStyling(dz.key)}><TrendingUp className="h-4 w-4" /> Write in best seller style</button>
              <p className="min-w-0 flex-1 text-sm text-slate-500">Free, without AI. It uses the category's details and the colours you picked, so fill {many ? "every colour's" : 'the'} Color and Blouse Color first. You check the text before it fills this design.</p>
            </div>
          </DesignPart>
        )}

        <DesignPart title="Write with AI" hint="Extra: for search keywords, or fresh ideas from the photos">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {dz.colours[0].images.length > 0
              ? <button type="button" className="btn-secondary text-indigo-700" onClick={() => setWriting(dz.key)}><Sparkles className="h-4 w-4" /> Write with AI</button>
              : <button type="button" className="btn-secondary" disabled={uploadingKey !== null || !photoHosting?.configured} onClick={() => fileInputs.current[dz.colours[0].key]?.click()}
                title={photoHosting?.configured ? '' : 'Add your Cloudinary keys in Settings first'}><ImagePlus className="h-4 w-4" /> Add photos first</button>}
            <p className="min-w-0 flex-1 text-sm text-slate-500">{dz.colours[0].images.length > 0 ? `Uses ${many ? "colour 1's" : 'this saree\'s'} photos and a short description you type. You check the text before it fills this design.` : `The AI looks at the photos${many ? ' of colour 1' : ''}. They show above, with ${many ? 'each colour' : 'the colour'}.`}</p>
          </div>
        </DesignPart>

        <DesignPart id={`${dz.key}-details`} title="Details" hint={both ? 'Same on Meesho and Flipkart, for every colour' : 'Same for every colour'}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {askName && <div className="sm:col-span-2 lg:col-span-4"><label className="label" htmlFor={`${dz.key}-product-name-0`}>Product name <span className="text-red-700">*</span> {hasF && hasM && <span className="font-normal text-slate-400">(Meesho uses it; Flipkart writes its own title)</span>}</label><input id={`${dz.key}-product-name-0`} className="input" value={dz.productName} onChange={(e) => setDesign(d, { productName: e.target.value })} placeholder="e.g. Royal Peacock Motif & Floral Border Saree" /><CharCount value={dz.productName} show />
              {many && <p className="mt-1 text-xs text-slate-500">If it names colour 1's colour, each other colour gets its own colour name here too.</p>}</div>}
            {designFields(sharedDesignFields, dz).map((f) => (
              <PlatformField key={f.key} field={f} extra={dz.extra} onExtra={(extra) => setDesign(d, { extra })} price={dz.price} colourName={dz.colours[0].extra.Color?.split('::')[0]} many={many} />
            ))}
            {descriptionField?.links.length > 1 && (
              <label className="inline-flex items-center gap-2 text-sm text-slate-600 sm:col-span-2 lg:col-span-4">
                <input type="checkbox" className="h-4 w-4" checked={dz.dSame !== false} onChange={(e) => setDesign(d, setSameDescription(descriptionField, dz, e.target.checked))} /> Same description on Meesho and Flipkart
              </label>
            )}
          </div>
          {shared.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {shared.map((x, k) => <li key={k}>• {x.message}</li>)}
            </ul>
          )}
          <LiveWordCheck issues={wordIssues[d]} offline={wordRulesOffline} designs={designs} onDesigns={setDesigns} descriptionHeaders={descriptionHeaders} />
        </DesignPart>

        <DesignPart id={`${dz.key}-price`} title="Price" hint={hasF ? 'With what reaches your bank from Flipkart' : 'Per saree, in rupees'}>
          {!both && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div><label className="label" htmlFor={`${dz.key}-selling-price-1`}>Selling price (₹)</label><input id={`${dz.key}-selling-price-1`} className="input" inputMode="decimal" value={dz.price} onChange={(e) => setDesign(d, { price: e.target.value })} /></div>
              <div><label className="label" htmlFor={`${dz.key}-mrp-2`}>MRP (₹)</label><input id={`${dz.key}-mrp-2`} className="input" inputMode="decimal" value={dz.mrp} onChange={(e) => setDesign(d, { mrp: e.target.value })} /></div>
            </div>
          )}
          {both && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-fuchsia-100 bg-fuchsia-50/30 p-3">
                <p className="mb-2"><MarketplaceTag marketplace="Meesho" /></p>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label" htmlFor={`${dz.key}-selling-price-3`}>Selling price (₹)</label><input id={`${dz.key}-selling-price-3`} className="input" inputMode="decimal" value={dz.price} onChange={(e) => setDesign(d, { price: e.target.value })} /></div>
                  <div><label className="label" htmlFor={`${dz.key}-mrp-4`}>MRP (₹)</label><input id={`${dz.key}-mrp-4`} className="input" inputMode="decimal" value={dz.mrp} onChange={(e) => setDesign(d, { mrp: e.target.value })} /></div>
                </div>
              </div>
              <div className="rounded-lg border border-blue-100 bg-blue-50/30 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <MarketplaceTag marketplace="Flipkart" />
                  <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                    <input type="checkbox" className="h-4 w-4" checked={dz.fSame !== false}
                      onChange={(e) => setDesign(d, e.target.checked ? { fSame: true } : { fSame: false, fPrice: dz.fPrice || dz.price, fMrp: dz.fMrp || dz.mrp })} /> Same as Meesho
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label" htmlFor={`${dz.key}-selling-price-5`}>Selling price (₹)</label><input id={`${dz.key}-selling-price-5`} className="input disabled:bg-slate-50 disabled:text-slate-500" inputMode="decimal" disabled={dz.fSame !== false} value={flipkartPrice(dz, true).price ?? ''} onChange={(e) => setDesign(d, { fPrice: e.target.value })} /></div>
                  <div><label className="label" htmlFor={`${dz.key}-mrp-6`}>MRP (₹)</label><input id={`${dz.key}-mrp-6`} className="input disabled:bg-slate-50 disabled:text-slate-500" inputMode="decimal" disabled={dz.fSame !== false} value={flipkartPrice(dz, true).mrp ?? ''} onChange={(e) => setDesign(d, { fMrp: e.target.value })} /></div>
                </div>
              </div>
            </div>
          )}
          {hasF && (
            <SettlementPanel price={flipkartPrice(dz, both).price} fees={fees} onEditFees={() => setFeesOpen(true)}
              onUsePrice={(p) => setDesign(d, both ? { fSame: false, fPrice: String(p), fMrp: dz.fMrp || dz.mrp } : { price: String(p) })} />
          )}
        </DesignPart>

        {((hasM && used.Meesho) || (hasF && used.Flipkart)) && (
          <DesignPart id={`${dz.key}-check`} title="Listing check" hint="Audited as a new listing on each marketplace: the score, and what to fix">
            <div className={`grid gap-4 [&>*]:mt-0 ${hasM && used.Meesho && hasF && used.Flipkart ? '2xl:grid-cols-2' : ''}`}>
              {hasM && used.Meesho && (
                <MeeshoListingCheck template={used.Meesho} category={category} design={dz} imageSlots={imageSlotsOf(used.Meesho)}
                  context={{ type: 'new', account: newBy.Meesho.map((a) => a.storeName).join(', ') }}
                  onName={(name) => { setDesign(d, { productName: name }); toast(`Product name set for design ${d + 1}. Check every word is true for this saree.`) }}
                  onFill={(values, fromButton) => { fillListing(d, values); if (fromButton) toast(`Filled ${Object.keys(values).join(', ')} for design ${d + 1}. Read it through and correct anything that isn't true for this saree.`) }} />
              )}
              {hasF && used.Flipkart && (
                <FlipkartListingCheck template={used.Flipkart} category={category} design={dz} price={flipkartPrice(dz, both).price} mrp={flipkartPrice(dz, both).mrp}
                  context={{ type: 'new', account: newBy.Flipkart.map((a) => a.storeName).join(', ') }}
                  imageSlots={imageSlotsOf(used.Flipkart)} onFill={(values, fromButton) => { fillListing(d, values); if (fromButton) toast(`Filled ${Object.keys(values).join(', ')} for design ${d + 1}. Read it through and correct anything that isn't true for this saree.`) }} />
              )}
            </div>
          </DesignPart>
        )}
        {PLATFORMS.some((m) => onlyDesignFields[m].length > 0) && (
          <DesignPart title="More details" hint={both ? 'Asked by one platform only' : undefined}>
            <div className={`grid gap-3 ${both ? 'xl:grid-cols-2' : ''}`}>
              {PLATFORMS.filter((m) => onlyDesignFields[m].length > 0).map((m) => (
                <div key={m} className={`rounded-md border p-3 ${m === 'Flipkart' ? 'border-blue-100' : 'border-fuchsia-100'}`}>
                  {both && <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700"><MarketplaceTag marketplace={m} /> only</p>}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {onlyDesignFields[m].map((f) => (
                      <PlatformField key={f.key} field={f} extra={dz.extra} onExtra={(extra) => setDesign(d, { extra })} price={dz.price} colourName={dz.colours[0].extra.Color?.split('::')[0]} many={many} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </DesignPart>
        )}
        <div id={`${dz.key}-final`} className="scroll-mt-32 border-t border-slate-200 p-4 sm:p-5"><FinalText design={dz} used={used} category={category} /></div>
      </article>
    )
  }

  const serverBanners = (
    <>
      {result?.warnings?.length > 0 && (
        <div className="mb-4 flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{result.warnings.length} photo listing{result.warnings.length === 1 ? '' : 's'} may be refused as the same product</p>
            <p className="mb-1">Their main photo looks very close to another listing of the same colour. Flipkart refuses such a listing as a duplicate, and then fails its whole colour group.</p>
            <ul className="mb-2 list-disc pl-5">{result.warnings.map((x) => <li key={x.row}>{both && x.marketplace ? `${x.marketplace}: ` : ''}{x.message}</li>)}</ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary px-3 py-1.5" onClick={leaveOutWarned}>Leave {result.warnings.length === 1 ? 'it' : 'them'} out</button>
              {onlyWarnings && <button type="button" className="btn-secondary px-3 py-1.5" disabled={saving} onClick={() => finish({ acceptWarnings: true })}>Make the file anyway</button>}
            </div>
          </div>
        </div>
      )}
      {blocked && (
        <div className="mb-4 flex gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Nothing was made for any account{both ? ', on Meesho or Flipkart' : ''}.</p>
            {result.accountProblems?.map((p) => <p key={p.accountId} className="mb-1">{p.message}</p>)}
            {step === STEP.review && onlyBlockedWords ? <p>The listing text has blocked words. Change them in the blocked words report below, then press {finalLabel} again.</p> : <p>{result.duplicates.length ? `${result.duplicates.length} SKU or main photo clash${result.duplicates.length === 1 ? '' : 'es'} found in your accounts. ` : ''}Fix the parts marked in red{step !== STEP.sarees ? ' in step 4' : ' below'} and press {finalLabel} again.</p>}
            {step !== STEP.sarees && <button type="button" className="btn-secondary mt-2 px-3 py-1.5" onClick={() => goTo(STEP.sarees)}>Go to step 4, Sarees & photos</button>}
          </div>
        </div>
      )}
    </>
  )

  const stylingDesign = step === STEP.sarees && platforms.length > 0 ? designs.find((x) => x.key === styling) : null
  const writingDesign = step === STEP.sarees && platforms.length > 0 ? designs.find((x) => x.key === writing) : null

  const renderSarees = () => (
    <>
      <StepHeading title="Sarees & photos" hint={platforms.length ? 'Type each design once. Its colours get their own SKU, colour and photos. The listing check audits each design as a new listing while you type.' : 'What the existing catalogue holds, and what you can change and audit here.'} />
      <div className="space-y-5">
        {platforms.length > 0 && (
          <section aria-label="New catalogue sarees">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">{platforms.map((m) => <MarketplaceTag key={m} marketplace={m} />)} <TypeTag type="new" /> <span>{sareeCountText(designs)}{usedTemplates.length > 0 && <>. Up to {Math.min(...usedTemplates.map((t) => t.maxRows))} per file</>}.</span></p>
                <p className="mt-0.5 text-sm text-slate-500">Same design in more colours? Fill the design once, then press <b>Add another colour of this design</b>.</p>
                {chosenNew.length > 1 && (
                  <p className="mt-0.5 text-sm text-slate-500">These sarees go to <b>{chosenNew.map((a) => a.storeName).join(', ')}</b> with the same SKUs and photos. Each account gets its own file{hasF ? ', and each Flipkart file keeps that account\'s template name' : ''}.</p>
                )}
              </div>
              <button className="btn-ghost text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => setClearing(true)}><Eraser className="h-4 w-4" /> Clear form</button>
            </div>
            {serverBanners}
            <div className="space-y-4">{designs.map(renderDesign)}</div>
            <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white/60 px-4 py-4 text-sm font-semibold text-slate-700 transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-700" onClick={() => setDesigns((ds) => [...ds, blankDesign()])}><Plus className="h-4 w-4" /> Add another design</button>
          </section>
        )}
        {existingPlatforms.map((m) => {
          const b = existingBatch(m)
          if (!b) return null
          const a = chosenBy[m][0]
          return (
            <ExistingCatalogueDetails key={`${b.id}:${b.rows.filter((r) => r.live).map((r) => r.sku).join()}`} batch={b} account={a}
              template={templates.find((t) => t.id === b.template?.id)} category={categories.find((c) => c.id === b.category?.id)}
              onSaveLive={(skus) => saveLive(b, skus)}
              onAuditLive={() => setLiveAudit({ market: m, context: { type: 'existing', account: a?.storeName, catalogue: b.batchCode }, templateId: b.template?.id })} />
          )
        })}
      </div>
    </>
  )

  // The listing check scores for the review, per New marketplace and design.
  const reviewAudits = step === STEP.review && !finished ? designs.map((dz) => Object.fromEntries(platforms.filter((m) => used[m]).map((m) => [m, m === 'Flipkart'
    ? auditDesign({ template: used.Flipkart, category, design: dz, price: flipkartPrice(dz, both).price, mrp: flipkartPrice(dz, both).mrp, imageSlots: imageSlotsOf(used.Flipkart) })
    : auditMeesho({ template: used.Meesho, category, design: dz, imageSlots: imageSlotsOf(used.Meesho) })]))) : []
  const money = (v) => (String(v ?? '').trim() ? `₹${v}` : '—')

  const renderReview = () => (
    <>
      <StepHeading title="Review & generate" hint="Check everything once more. Nothing is uploaded to Meesho or Flipkart: you get the file to upload on the seller panel yourself." />
      {finished ? (
        <div className="card p-5">
          <p className="flex items-center gap-2 text-lg font-semibold text-emerald-800"><CheckCircle2 className="h-5 w-5" /> {finished.batches.length + finished.remade.length} file{finished.batches.length + finished.remade.length === 1 ? '' : 's'} ready</p>
          <p className="mt-1 text-sm text-slate-600">They are downloading now. Upload each one on its own account's seller panel, then record it on <Link className="font-semibold text-indigo-700 underline" to="/catalogues">Catalogues</Link>.</p>
          <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {[...finished.batches.map((b) => ['new', b]), ...finished.remade.map((b) => ['existing', b])].map(([t, b]) => (
              <li key={`${t}:${b.id}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="font-semibold">{b.batchCode}</span>
                {b.marketplace && <MarketplaceTag marketplace={b.marketplace} />}
                <TypeTag type={t} />
                <span className="text-slate-600">{b.account?.label} · {b.rows?.length} saree{b.rows?.length === 1 ? '' : 's'}</span>
                <a className="btn-secondary ml-auto px-2.5 py-1" href={builderApi.batchFileUrl(b.id)}><Download className="h-4 w-4" /> File</a>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {platforms.length > 0 && <button type="button" className="btn-primary" onClick={() => { setFinished(null); goTo(STEP.sarees) }}><Plus className="h-4 w-4" /> Next catalogue, same accounts</button>}
            <button type="button" className="btn-secondary" onClick={startOver}><RotateCcw className="h-4 w-4" /> Start over</button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {issues.some((x) => x.length) ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Fix these before the file can be made</p>
              <ul className="mt-1 space-y-1">
                {issues.flatMap((x, i) => x.map((y) => [i, y])).slice(0, 12).map(([i, y], k) => (
                  <li key={k} className="flex flex-wrap items-center gap-2">• {y.message} <button type="button" className="text-xs font-semibold text-indigo-700 underline" onClick={() => goTo(i)}>Fix in step {i + 1}</button></li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4 shrink-0" /> Every required detail is filled in. {canFinish ? `Press ${finalLabel} to check the text and make the file${existingToMake.length + chosenNew.length > 1 ? 's' : ''}.` : ''}</p>
          )}
          {serverBanners}
          {platforms.length > 0 && allValid && <ComplianceReport request={JSON.stringify(newRequest())} designs={designs} onDesigns={setDesigns} descriptionHeaders={descriptionHeaders} />}
          {hasM && <MeeshoWordSwaps designs={designs} />}
          {platforms.length > 0 && designs.map((dz, d) => <FinalText key={dz.key} design={dz} used={used} category={category} label={designs.length > 1 ? `Design ${d + 1}` : ''} onEdit={() => goTo(STEP.sarees)} />)}

          <div className="grid gap-4 lg:grid-cols-2">
            {w.platforms.map((m) => {
              const t = w.types[m]
              const b = existingBatch(m)
              return (
                <div key={m} className="card p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-2"><MarketplaceTag marketplace={m} /><TypeTag type={t} /><button type="button" className="ml-auto text-xs font-semibold text-indigo-700 underline" onClick={() => goTo(STEP.type)}>Change</button></div>
                  <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-y-1.5 text-sm">
                    <dt className="text-slate-500">Seller account{chosenBy[m].length > 1 ? 's' : ''}</dt><dd className="font-medium text-slate-800">{accountLine(m)}</dd>
                    <dt className="text-slate-500">Catalogue type</dt><dd className="font-medium text-slate-800">{TYPE_LABEL[t]}</dd>
                    {t === 'new' ? (
                      <>
                        <dt className="text-slate-500">Category</dt><dd className="font-medium text-slate-800">{category?.name || '—'}</dd>
                        <dt className="text-slate-500">Template</dt><dd className="font-medium text-slate-800">{used[m]?.name || '—'}</dd>
                        <dt className="text-slate-500">Sarees</dt><dd className="font-medium text-slate-800">{sareeCountText(designs)}</dd>
                        <dt className="text-slate-500">You get</dt><dd className="text-slate-800">{newBy[m].length} file{newBy[m].length === 1 ? '' : 's'}, one per account</dd>
                      </>
                    ) : b ? (
                      <>
                        <dt className="text-slate-500">Catalogue</dt><dd className="font-medium text-slate-800">{b.batchCode} · {b.category?.name}</dd>
                        <dt className="text-slate-500">Status</dt><dd>{b.uploadStatus ? <Badge status={b.uploadStatus} /> : '—'}</dd>
                        <dt className="text-slate-500">Sarees</dt><dd className="text-slate-800">{b.rows.length}, {b.rows.filter((r) => r.live).length} live</dd>
                        <dt className="text-slate-500">You get</dt><dd className="text-slate-800">{b.rows.some((r) => !r.live) ? `${b.batchCode} made again with the current template, without its ${b.rows.filter((r) => r.live).length} live saree${b.rows.filter((r) => r.live).length === 1 ? '' : 's'}` : 'Nothing to make: every saree is live. The audit in step 4 is what you can do.'}</dd>
                      </>
                    ) : <><dt className="text-slate-500">Catalogue</dt><dd className="text-amber-800">Not picked</dd></>}
                  </dl>
                  {b && <RemakePrompts batch={b} ask={remakeAsk} setAsk={setRemakeAsk} warn={remakeWarn} setWarn={setRemakeWarn} remaking={remaking} remake={remakeBatch} />}
                </div>
              )
            })}
          </div>

          {platforms.length > 0 && (
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <h3 className="text-base font-semibold text-slate-900">Sarees in the new catalogue</h3>
                <button type="button" className="text-xs font-semibold text-indigo-700 underline" onClick={() => goTo(STEP.sarees)}>Edit in step 4</button>
              </div>
              <div className="overflow-x-auto">
                <table className="stack-table w-full">
                  <thead><tr><th className="th">Saree</th><th className="th">SKU</th><th className="th">Price</th><th className="th">MRP</th><th className="th">Photos</th>{platforms.map((m) => <th key={m} className="th">{m} check</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {designs.flatMap((dz, d) => dz.colours.map((cz, c) => (
                      <tr key={cz.key}>
                        <td className="td stack-title">
                          <div className="flex items-center gap-3">
                            <span className="h-12 w-9 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-50">{cz.images[0] && <img src={cz.images[0]} alt="" className="h-full w-full object-cover" />}</span>
                            <span className="min-w-0">
                              <span className="block max-w-[16rem] truncate font-medium text-slate-900">{colourText(dz, c).productName || `Design ${d + 1}`}</span>
                              <span className="block text-xs text-slate-500">Design {d + 1}{dz.colours.length > 1 ? `, colour ${c + 1}` : ''}{sareeColourName(cz.extra) ? ` · ${sareeColourName(cz.extra)}` : ''}</span>
                            </span>
                          </div>
                        </td>
                        <td className="td font-medium" data-label="SKU">{cz.sku || <span className="text-red-600">Missing</span>}</td>
                        <td className="td whitespace-nowrap" data-label="Price">{money(dz.price)}{both && dz.fSame === false ? <span className="block text-xs text-slate-500">Flipkart {money(dz.fPrice)}</span> : null}</td>
                        <td className="td whitespace-nowrap" data-label="MRP">{money(dz.mrp)}{both && dz.fSame === false ? <span className="block text-xs text-slate-500">Flipkart {money(dz.fMrp)}</span> : null}</td>
                        <td className="td" data-label="Photos">{cz.images.length ? cz.images.length : <span className="text-red-600">None</span>}</td>
                        {platforms.map((m) => {
                          const a = reviewAudits[d]?.[m]
                          return <td key={m} className="td" data-label={`${m} check`}>{a ? <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${a.score >= 85 ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : a.score >= 60 ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-red-50 text-red-800 ring-red-200'}`} title={`New ${m} listing: ${a.issues.length} thing${a.issues.length === 1 ? '' : 's'} to improve`}>{a.score}/100</span> : '—'}</td>
                        })}
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {platforms.length > 0 && (gaps.defaults.length > 0 || gapGroups.length > 0) && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {gaps.defaults.length > 0 && category && (
                <div>
                  <p className="font-semibold">Check these match the {category.name} fabric</p>
                  <p>
                    {category.name} has no value of its own for {gaps.defaults.map((g) => `${both ? `${g.platform} ` : ''}${g.field} (using ${g.value})`).join(', ')}.
                    {' '}A cotton, silk or art silk saree usually needs a different HSN, weight and purity. Check the HSN on your supplier's invoice, then{' '}
                    <Link className="font-medium underline" to="/templates">set it for {category.name} on Platform Templates → Category details</Link>.
                  </p>
                </div>
              )}
              {gapGroups.length > 0 && (
                <div>
                  <p className="font-semibold">Recommended details still empty</p>
                  <p className="mb-1">They're optional, so you can still make the file. Buyers filter by them, so filling them helps your sarees show up in more searches.</p>
                  <ul className="space-y-0.5">
                    {gapGroups.map(({ platform, where, fields: fs }) => (
                      <li key={`${platform}|${where}`}>
                        • <b>{both ? `${platform}, ` : ''}{where === 'category' ? `${category?.name} category` : where === 'every listing' ? 'Same for every listing' : /^designs? /.test(where) ? where.charAt(0).toUpperCase() + where.slice(1) : where}</b>: {fs.join(', ')}
                        {!/^designs? /.test(where) ? <> (<Link className="underline" to="/templates">fill in on Platform Templates</Link>)</> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <details className="card px-4 py-3 text-sm text-slate-700">
            <summary className="cursor-pointer font-medium text-slate-900">Before you upload: a 1-minute check</summary>
            <p className="mt-2 text-xs text-slate-500">The app already checks the words, prices, SKUs, Group ID and repeated photos. These are the things only you can see:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Photos: your own, on a plain light background, at least 1000×1000, the saree filling most of the frame.</li>
              <li>No text, logo, watermark, price or phone number on any photo, and no collage.</li>
              <li>The colour you picked is the colour in the photo (“Red” must not be maroon in the photo).</li>
              <li>The photo order is the same for every colour (front, pallu, border, blouse…).</li>
              <li>Flipkart: each account’s template is a fresh download from Seller Hub, uploaded under the exact name the app gives the file.</li>
              <li>Each file goes to its own account: the account name is in the file name and the zip folder.</li>
              <li>Upload a few sarees first on a new account; send the rest once QC passes.</li>
            </ol>
          </details>
          {existingAllLive.length > 0 && !platforms.length && !existingToMake.length && (
            <p className="text-sm text-slate-600">Every saree in {existingAllLive.map((b) => b.batchCode).join(', ')} is live, so there is no file to make. Use the audits in step 4 to improve the listing.</p>
          )}
        </div>
      )}
    </>
  )

  const screens = [renderAccounts, renderType, renderDetails, renderSarees, renderReview]
  const isLast = step === STEP.review
  const nextDisabled = isLast ? !canFinish || saving : stepIssues.length > 0 || checkingSkus

  return (
    <div className="pb-32" ref={topRef}>
      <PageHeader title="New Catalogue" subtitle="Pick the marketplaces and accounts, choose New or Existing, add the sarees, then review and make the files."
        actions={<>
          <button type="button" className="btn-secondary" onClick={openDrafts}><FolderOpen className="h-4 w-4" /> Drafts</button>
          <AuditMenu onPick={(market) => setLiveAudit({ market })} />
        </>} />
      <LiveListingAudit key={liveAudit ? `${liveAudit.market}:${liveAudit.context?.catalogue || ''}` : 'closed'} open={!!liveAudit} market={liveAudit?.market || 'Flipkart'} onClose={() => setLiveAudit(null)}
        context={liveAudit?.context}
        template={templates.find((t) => t.id === liveAudit?.templateId) || templateOf(liveAudit?.market || 'Flipkart') || templates.find((t) => t.marketplace === (liveAudit?.market || 'Flipkart'))}
        onCopied={(text) => toast(text, 'info')} />

      <StepBar label="New catalogue steps" steps={STEPS.map((s, i) => ({ ...s, note: (stepStatus(i) === 'complete' && chosenIn[s.id]) || s.description }))} current={step} status={stepStatus} onSelect={goTo} />

      <div className="mx-auto max-w-6xl">
        {screens[step]()}
        {!isLast && (
          <div className="mt-6" id="step-checklist">
            <StepChecklist issues={stepIssues} doneText={`Step ${step + 1} is complete. Press Continue.`} />
            {step === STEP.sarees && stepIssues.length > 0 && !showErrors && (
              <button type="button" className="mt-2 text-sm font-semibold text-indigo-700 underline" onClick={() => setShowErrors(true)}>Mark the missing details on the designs</button>
            )}
          </div>
        )}
      </div>

      <BatchList batches={batches} setBatches={setBatches} />

      {/* Back, Save as draft and Continue stay in the same place on every step. */}
      <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white px-4 py-3 lg:left-(--sidebar-w)">
        <div className="mx-auto flex max-w-6xl items-center gap-2 sm:gap-3">
          <button type="button" aria-label="Back" className="btn-secondary" onClick={() => goTo(step - 1)} disabled={step === 0}>
            <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Back</span>
          </button>
          <p className="hidden min-w-0 flex-1 truncate text-sm text-slate-500 md:block" aria-live="polite">
            {isLast && !finished && canFinish ? <>Checks every SKU and photo against <b>all your accounts</b>, then makes the file{existingToMake.length + chosenNew.length > 1 ? 's' : ''}.</>
              : !isLast && stepIssues.length ? <>Step {step + 1} of {STEPS.length}: {stepIssues[0].message}{stepIssues.length > 1 ? ` (+${stepIssues.length - 1} more)` : ''}</>
                : <>Step {step + 1} of {STEPS.length} · {dirty ? 'Unsaved changes (kept in this browser)' : savedAt ? `Draft saved ${savedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Kept in this browser as you type'}</>}
          </p>
          <span className="flex-1 md:hidden" />
          <button type="button" className="btn-secondary" onClick={saveDraft} disabled={draftBusy !== null || (!hasWork(w) && !w.platforms.length)}>
            {draftBusy === 'save' ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} <span className="hidden sm:inline">Save as draft</span><span className="sm:hidden">Draft</span>
          </button>
          {isLast ? (
            finished ? null : (
              <button type="button" className="btn-primary" onClick={() => finish()} disabled={nextDisabled}>
                {saving ? <Spinner className="h-4 w-4 text-white" /> : <CheckCircle2 className="h-4 w-4" />} {saving ? 'Checking…' : finalLabel}
              </button>
            )
          ) : (
            <button type="button" className="btn-primary" onClick={() => goTo(step + 1)} disabled={nextDisabled}
              title={nextDisabled ? stepIssues[0]?.message : undefined}>
              {checkingSkus ? <><Spinner className="h-4 w-4 text-white" /> Checking SKUs…</> : <>Continue <ArrowRight className="h-4 w-4" /></>}
            </button>
          )}
        </div>
      </div>

      {stylingDesign && (
        <BestSellerStyle key={stylingDesign.key} design={stylingDesign} label={`Design ${designs.indexOf(stylingDesign) + 1}`} used={used} category={category} withName={askName} descriptionField={descriptionField}
          onClose={() => setStyling(null)} onUse={(patch) => { patchDesign(stylingDesign.key, patch); setStyling(null); toast('Text added to the design. Read it through, then see the Listing check.') }} />
      )}
      {writingDesign && (
        <WriteWithAi key={writingDesign.key} design={writingDesign} label={`Design ${designs.indexOf(writingDesign) + 1}`} platforms={platforms} used={used} category={category}
          accountIds={Object.fromEntries(platforms.map((m) => [m, newBy[m].map((a) => a.id)]))}
          onKeep={(ai) => patchDesign(writingDesign.key, { ai })} onClose={() => setWriting(null)}
          onUse={(patch) => { patchDesign(writingDesign.key, patch); toast('Text added to the design. Read it through, then fill the SKU, prices and other details.') }} />
      )}
      <PasteLinkModal open={Boolean(pasting)} room={pasting ? imageSlots - (designs[pasting.d]?.colours[pasting.c]?.images.length || 0) : 0} onClose={() => setPasting(null)}
        onAdd={(links) => { setColour(pasting.d, pasting.c, { images: [...designs[pasting.d].colours[pasting.c].images, ...links].slice(0, imageSlots) }); setPasting(null) }} />
      <DraftsModal open={draftsOpen} onClose={() => setDraftsOpen(false)} drafts={drafts} currentId={w.draftId} onOpen={askOpenDraft} onDelete={deleteDraft} busyId={draftBusy === 'save' ? null : draftBusy}
        onStartOver={hasWork(w) || w.platforms.length > 0 ? () => { setDraftsOpen(false); setRestarting(true) } : null} />
      <ConfirmDialog open={Boolean(openingDraft)} onClose={() => setOpeningDraft(null)} onConfirm={() => loadDraft(openingDraft)} title="Open this draft?" confirmLabel="Open draft"
        message={`The catalogue on screen has changes that are not saved as a draft. Opening “${openingDraft?.name}” replaces them. Press Cancel, then Save as draft, to keep them.`} />
      <ConfirmDialog open={clearing} onClose={() => setClearing(false)} danger title="Clear the form?" confirmLabel="Clear form"
        onConfirm={() => { setDesigns(() => [blankDesign()]); setClearing(false); toast('Form cleared.') }}
        message="This removes every design, colour, name, description and photo typed in step 4, so you can start fresh. Your accounts and category stay chosen. Files already made are not touched." />
      <ConfirmDialog open={restarting} onClose={() => setRestarting(false)} danger title="Start over?" confirmLabel="Start over" onConfirm={startOver}
        message="This empties every step. Saved drafts and files already made are not touched." />
      <FeeSettingsModal open={feesOpen} fees={fees} onClose={() => setFeesOpen(false)} onSave={saveFees} />
    </div>
  )
}
