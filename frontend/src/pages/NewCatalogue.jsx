import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, ChevronLeft, FileSearch, RefreshCw, CheckCircle2, Copy, Download, Eraser, ImagePlus, Link2, Palette, Plus, Trash2, UploadCloud, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import FieldInput from '../components/FieldInput.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Badge from '../components/ui/Badge.jsx'
import { MarkUploadedModal } from '../components/upload/UploadDialogs.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { builderApi, flipkartFeesApi, photoHostingApi, templatesApi } from '../api/templates.js'
import { FeeSettingsModal, SettlementPanel } from '../components/FlipkartSettlement.jsx'
import FlipkartListingCheck from '../components/FlipkartListingCheck.jsx'
import MeeshoListingCheck from '../components/MeeshoListingCheck.jsx'
import LiveListingAudit from '../components/LiveListingAudit.jsx'
import { normaliseFees } from '../utils/flipkartFees.js'
import { sareeCategoriesApi } from '../api/sareeCategories.js'
import { detailGaps } from '../utils/listingChecks.js'
import { addColour, blankDesign, countSarees, designsFromDraft, flattenDesigns, isColourField, isDescriptionField, listingPerPhoto, swapColourNames } from '../utils/designs.js'
import { sareeColourName, sareeSwatch, swatchBackground, swatchIsLight } from '../utils/sareeSwatch.js'
import { PLATFORMS, fieldValue, flipkartPrice, formFields, imageSlotsOf, overrideKey, platformRows, platformsNeedingOwn, setFieldValue } from '../utils/platforms.js'

const DRAFT_KEY = 'cm:new-catalogue-draft'

function Choice({ active, onClick, children, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition disabled:opacity-40 ${active ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-100' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
      {children}
    </button>
  )
}

// One step of the page. The steps are a real sequence, so each has its number; a gold thread (the zari) runs from
// one marker to the next, and a step that is done shows a tick instead of its number.
function Step({ n, done, title, hint, action, last, children }) {
  return (
    <li className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 pb-10 sm:gap-x-5">
      {!last && <span aria-hidden="true" className="zari-thread absolute top-10 bottom-1 left-[1.0625rem] hidden w-0.5 sm:block" />}
      <span className={`relative z-[1] flex h-9 w-9 items-center justify-center rounded-full border-2 text-base font-bold leading-none transition-colors ${done ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-zari-400 bg-white text-slate-800'}`}>
        {done ? <Check className="h-4.5 w-4.5" strokeWidth={3} aria-label={`Step ${n} done`} /> : n}
      </span>
      <div className="mb-4 flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="pt-0.5">
          <h2 className="text-xl font-bold tracking-tight leading-tight text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-slate-500">{hint}</p>}
        </div>
        {action}
      </div>
      {/* On a phone the step's content takes the full width under its marker; on wider screens it sits beside the thread. */}
      <div className="col-span-2 min-w-0 space-y-4 sm:col-span-1 sm:col-start-2">{children}</div>
    </li>
  )
}

// One part of a design (details, price, listing check, colours): its name sits to the left on wide screens, so a
// long design reads as a short list of parts.
function DesignPart({ title, hint, children }) {
  return (
    <section className="grid gap-x-6 gap-y-3 border-t border-slate-200 px-4 py-5 sm:px-5 lg:grid-cols-[10rem_minmax(0,1fr)]">
      <div>
        <h3 className="text-[15px] font-semibold text-slate-800">{title}</h3>
        {hint && <p className="mt-0.5 text-xs leading-snug text-slate-500">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

// A colour's strip of cloth: dyed with the saree colour once it's picked, plain with its number until then.
function Swatch({ extra, n, className = '' }) {
  const name = sareeColourName(extra)
  const swatch = sareeSwatch(name)
  return (
    <span title={name || `Colour ${n}: no colour picked yet`}
      className={`swatch ${swatch ? '' : 'swatch-empty'} ${swatchIsLight(swatch) ? 'text-slate-800' : 'text-white'} ${className}`}
      style={swatch ? { background: swatchBackground(swatch) } : undefined}>
      {n}
    </span>
  )
}

// One typed field. A field both platforms have fills both; when its value isn't in one platform's list
// of choices, that platform gets a box of its own just below.
// Where each platform hands out its bulk-upload template (the seller signs in there; the app can't download it).
const PANEL = {
  Flipkart: { url: 'https://seller.flipkart.com/', name: 'Flipkart Seller Hub', how: 'signed in to this account: Listings → Create Catalog → Manual-filling Excel Template → Download template' },
  Meesho: { url: 'https://supplier.meesho.com/', name: 'Meesho Supplier Panel', how: 'Catalog Uploads → bulk upload → download the Sarees template' },
}

// "Fresh template" box: a link to the panel to download the template, and a button (or drop) to add it here.
function FreshTemplateBox({ marketplace, label, fileName, status, busy, onFile }) {
  const input = useRef(null)
  const [over, setOver] = useState(false)
  const p = PANEL[marketplace]
  return (
    <div
      className={`mt-2 rounded-lg border border-dashed p-2.5 text-xs ${over ? 'border-indigo-400 bg-indigo-50' : status?.bad ? 'border-red-300 bg-red-50' : 'border-slate-300 bg-white'}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f) }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-700">Fresh template · {label}</span>
        {status && <span className={status.bad ? 'font-medium text-red-700' : 'text-emerald-700'}>{status.bad ? '⚠ ' : '✓ '}{status.text}</span>}
      </div>
      {fileName && <p className="mt-0.5 truncate text-slate-500">Now: {fileName}</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <a className="font-medium text-indigo-600 underline" href={p.url} target="_blank" rel="noreferrer">1. Open {p.name}</a>
        <span className="text-slate-400">({p.how})</span>
        <input ref={input} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
        <button type="button" className="btn-secondary px-2 py-1 text-xs" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Spinner className="h-3 w-3" /> : null} 2. Add the downloaded file
        </button>
        <span className="text-slate-400">or drop it here</span>
      </div>
    </div>
  )
}

// The older "Wrong/Defective Returns Price": left empty, Meesho's own formula fills it (selling price - 28).
function autoReturns(price) {
  const p = Number(price)
  return Number.isFinite(p) && p > 28 ? `Auto: ${p - 28}` : 'Auto'
}

function PlatformField({ field, extra, onExtra, price, colourName, many }) {
  const c = field.column
  const value = fieldValue(field, extra)
  const set = (v) => onExtra(setFieldValue(field, extra, v))
  const own = field.links.length > 1 ? platformsNeedingOwn(field, extra) : []
  const description = isDescriptionField(c.header)
  return (
    <div className={description ? 'sm:col-span-2 lg:col-span-4' : ''}>
      <label className="label">{c.hasFormula && !/₹/.test(c.header) ? `${c.header} (₹)` : c.header}{c.required && <span className="text-red-500"> *</span>}</label>
      {description ? (
        <>
          <FieldInput column={c} value={value} onChange={set} placeholder={`Write it for colour 1, e.g. “${colourName || 'Maroon'} saree with …”`} />
          {field.links.length > 1 && <p className="mt-1 text-xs text-slate-500">Goes into {field.links.map((l) => `${l.platform}'s ${l.column.header}`).join(' and ')}.</p>}
          {many && <p className="mt-1 text-xs text-slate-500">Write it for colour 1. Each other colour gets the same text with its own saree and blouse colour names in place of colour 1's.</p>}
        </>
      ) : c.hasFormula ? (
        // Typed per design; left empty, the template works it out (Meesho's older file: selling price - 28;
        // its newer "Return Discount" is never shown).
        <input className="input" inputMode="decimal" value={value || ''} placeholder={autoReturns(price)} onChange={(e) => set(e.target.value)} />
      ) : (
        <FieldInput compact column={c} value={value} onChange={set} />
      )}
      {own.map((l) => (
        <div key={l.platform} className="mt-2 rounded-lg bg-amber-50 p-2">
          <p className="mb-1 text-xs text-amber-800">“{value}” is not in {l.platform}'s list. Pick the {l.platform} {l.column.header}:</p>
          <FieldInput compact column={l.column} value={extra[overrideKey(l.platform, l.column.header)]} onChange={(v) => onExtra({ ...extra, [overrideKey(l.platform, l.column.header)]: v })} />
        </div>
      ))}
    </div>
  )
}

function download(url) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export default function NewCatalogue() {
  const { accounts } = useApp()
  const toast = useToast()
  const [templates, setTemplates] = useState([])
  const [categories, setCategories] = useState([])
  const [photoHosting, setPhotoHosting] = useState(null)
  const [batches, setBatches] = useState([])
  const [loaded, setLoaded] = useState(false)

  const draft = useMemo(() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY)) || {} } catch { return {} } }, [])
  // Any Meesho and Flipkart accounts together; the same sarees (same SKUs and photos) go to each of them.
  const [accountIds, setAccountIds] = useState(Array.isArray(draft.accountIds) ? draft.accountIds : [])
  // Each design: details typed once, and one or more colours (SKU, saree colour, blouse colour, photos).
  const [designs, setDesignsState] = useState(() => designsFromDraft(draft))
  const [categoryId, setCategoryId] = useState(draft.categoryId || '')
  // The template used for each platform. A draft from the one-platform screen kept one template.
  const [templateIds, setTemplateIds] = useState(() => draft.templateIds || (draft.marketplace && draft.templateId ? { [draft.marketplace]: draft.templateId } : {}))
  const [accountFiles, setAccountFiles] = useState({}) // Flipkart: account id → its own template file name
  const [result, setResult] = useState(null) // { problems, duplicates } after a blocked save, by row
  const [liveAudit, setLiveAudit] = useState('') // '' or the platform whose Listing Audit of a live listing is open
  const [saving, setSaving] = useState(false)
  const [uploadingKey, setUploadingKey] = useState(null)
  const [freshBusy, setFreshBusy] = useState(null) // account id, or 'Meesho', while its fresh template uploads
  const [removing, setRemoving] = useState(null)
  const [clearing, setClearing] = useState(false)
  // Flipkart rate card for the bank settlement estimate (starting values until the seller saves theirs).
  const [fees, setFees] = useState(() => normaliseFees(null))
  const [feesOpen, setFeesOpen] = useState(false)

  const loadBatches = useCallback(() => builderApi.batches().then(setBatches).catch(() => {}), [])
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
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ accountIds, categoryId, templateIds, designs }))
  }, [accountIds, categoryId, templateIds, designs])

  const activeAccounts = accounts.filter((a) => a.status === 'active')
  const activeCategories = categories.filter((c) => c.active)
  const accountsOf = (m) => activeAccounts.filter((a) => a.marketplace === m)
  const templatesOf = (m) => templates.filter((t) => t.marketplace === m)
  // Chosen accounts of each platform, in the order they are listed.
  const chosenBy = Object.fromEntries(PLATFORMS.map((m) => [m, accountsOf(m).filter((a) => accountIds.includes(a.id))]))
  const chosen = PLATFORMS.flatMap((m) => chosenBy[m])
  const platforms = PLATFORMS.filter((m) => chosenBy[m].length > 0)
  const both = platforms.length > 1
  const hasM = chosenBy.Meesho.length > 0
  const hasF = chosenBy.Flipkart.length > 0
  // Meesho accounts that take photo listings (switched on in Seller Accounts), and those that get the first listing only.
  const mPhotoOn = chosenBy.Meesho.filter((a) => a.meeshoPhotoListings)
  const mPhotoOff = chosenBy.Meesho.filter((a) => !a.meeshoPhotoListings)
  const photoNote = !hasM ? ''
    : !mPhotoOff.length ? 'They go to Meesho too (photo listings are on for these Meesho accounts). Try one design first and check QC.'
      : !mPhotoOn.length ? 'They go to Flipkart only. To send them to Meesho too, switch on photo listings for the account in Seller Accounts.'
        : `They go to Flipkart and to ${mPhotoOn.map((a) => a.label).join(', ')}; ${mPhotoOff.map((a) => a.label).join(', ')} get${mPhotoOff.length === 1 ? 's' : ''} the first listing of each colour only.`
  const templateOf = (m) => templates.find((t) => t.id === templateIds[m])
  // The templates in use: one per platform with a chosen account.
  const used = Object.fromEntries(PLATFORMS.map((m) => [m, platforms.includes(m) ? templateOf(m) || null : null]))
  const usedTemplates = platforms.map((m) => used[m]).filter(Boolean)

  useEffect(() => {
    if (!loaded) return
    const valid = accountIds.filter((id) => activeAccounts.some((a) => a.id === id))
    if (valid.length !== accountIds.length) setAccountIds(valid)
    else if (!valid.length && activeAccounts.length === 1) setAccountIds([activeAccounts[0].id])
    const next = { ...templateIds }
    let changed = false
    for (const m of PLATFORMS) {
      const want = templatesOf(m).some((t) => t.id === next[m]) ? next[m] : templatesOf(m)[0]?.id || ''
      if ((next[m] || '') !== want) { next[m] = want; changed = true }
    }
    if (changed) setTemplateIds(next)
  }, [loaded, accounts, templates, accountIds, templateIds])

  // Flipkart: the name of each account's own copy of the template, shown under the account.
  const flipkartTemplateId = templateIds.Flipkart
  useEffect(() => {
    if (!flipkartTemplateId) return
    templatesApi.accountFiles(flipkartTemplateId).then((files) => setAccountFiles(Object.fromEntries(files.map((f) => [f.accountId, f.fileName])))).catch(() => setAccountFiles({}))
  }, [flipkartTemplateId])

  const category = categories.find((c) => c.id === categoryId)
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
  // Fields whose problems belong to one colour rather than the whole design.
  const colourHeaders = new Set(['sku', 'images', ...usedTemplates.flatMap((t) => t.columns.filter((c) => c.rowField === 'sku' || c.rowField?.startsWith('image') || (c.source === 'row' && isColourField(c.header))).map((c) => c.header))])
  // Flipkart writes its own product title, so its template has no product name column.
  const askName = !usedTemplates.length || usedTemplates.some((t) => t.columns.some((c) => c.rowField === 'productName'))
  const skuLimits = usedTemplates.map((t) => t.columns.find((c) => c.rowField === 'sku' && c.maxLength)?.maxLength).filter(Boolean)
  const skuLimit = skuLimits.length ? Math.min(...skuLimits) : undefined
  const missingTemplate = loaded ? platforms.filter((m) => !used[m]) : []
  // Flipkart takes each downloaded template file only once ("Feed is already present in our system. Please
  // download a new file."). A Flipkart account whose template file already made a catalogue here needs a new one.
  const flipkartFileOf = (a) => accountFiles[a.id] || templateOf('Flipkart')?.fileName
  const usedFileBatch = (a) => batches.find((b) => b.marketplace === 'Flipkart' && b.account.id === a.id && b.downloadName && b.downloadName === flipkartFileOf(a))
  const reusedFiles = chosenBy.Flipkart.map((a) => [a, usedFileBatch(a)]).filter(([, b]) => b)
  const accountProblem = (id) => result?.accountProblems?.find((p) => p.accountId === id)

  // A fresh Flipkart template for one account (Flipkart puts the seller ID in it and takes each file once).
  const freshFlipkart = async (a, file) => {
    if (!templateIds.Flipkart) return toast('Upload a Flipkart template on Platform Templates first.', 'error')
    setFreshBusy(a.id)
    try {
      const res = await templatesApi.uploadAccountFile(templateIds.Flipkart, a.id, file)
      setAccountFiles((x) => ({ ...x, [a.id]: res.fileName }))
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
      setTemplateIds((x) => ({ ...x, Meesho: res.template.id }))
      setResult(null)
      toast(res.replaced ? 'Fresh Meesho template added. Your saved settings are kept.' : `New Meesho template “${res.template.name}” added. Fill its details on Platform Templates if Save asks for them.`)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Template not added')
    } finally {
      setFreshBusy(null)
    }
  }

  const toggleAccount = (id) => {
    setAccountIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
    setResult(null)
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
      for (const a of chosenBy[m]) {
        for (const c of template.columns) {
          if (c.required && c.source === 'account' && !(a.listingDefaults || {})[c.header]) gaps.push(`${c.header} (${a.label})`)
        }
      }
    }
    return gaps
  }, [platforms.join(), used.Meesho, used.Flipkart, chosen.map((a) => a.id).join(), category])

  // Optional details still empty (buyers filter by them) and fabric fields using the template's default, per platform.
  const gaps = useMemo(() => {
    const out = { recommended: [], defaults: [] }
    for (const m of platforms) {
      const g = detailGaps({ template: used[m], category, accounts: chosenBy[m], designs })
      out.recommended.push(...g.recommended.map((x) => ({ ...x, platform: m })))
      out.defaults.push(...g.defaults.map((x) => ({ ...x, platform: m })))
    }
    return out
  }, [platforms.join(), used.Meesho, used.Flipkart, category, chosen.map((a) => a.id).join(), designs])
  const gapGroups = useMemo(() => {
    const by = new Map()
    for (const g of gaps.recommended) {
      const k = `${g.platform}|${g.where}`
      if (!by.has(k)) by.set(k, { platform: g.platform, where: g.where, fields: [] })
      by.get(k).fields.push(g.field)
    }
    return [...by.values()]
  }, [gaps])

  const setDesigns = (fn) => { setDesignsState(fn); setResult(null) }
  // Values from the Flipkart listing check. The description is typed once for both platforms, so it goes into each
  // platform's description field.
  const fillListing = (d, values) => setDesigns((ds) => ds.map((x, j) => {
    if (j !== d) return x
    let extra = { ...x.extra }
    for (const [header, value] of Object.entries(values)) {
      extra = isDescriptionField(header) && descriptionField ? setFieldValue(descriptionField, extra, value) : { ...extra, [header]: value }
    }
    return { ...x, extra }
  }))
  const setDesign = (d, patch) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, ...patch } : x)))
  const setColour = (d, c, patch) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.map((y, k) => (k === c ? { ...y, ...patch } : y)) } : x)))
  const removeColour = (d, c) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.filter((_, k) => k !== c) } : x)))
  // Photo listings a marketplace may refuse as the same product: take them all out of the form at once
  // (a design left with no colour goes too), then Save again.
  const leaveOutWarned = () => {
    const out = new Set((result?.warnings || []).map((w) => place[w.row]).filter(Boolean).map((p) => `${p.d}:${p.c}`))
    setDesigns((ds) => ds.map((x, d) => ({ ...x, colours: x.colours.filter((_, c) => !out.has(`${d}:${c}`)) })).filter((x) => x.colours.length))
    setResult(null)
    toast(`Left out ${out.size} listing${out.size === 1 ? '' : 's'}. Press Save again.`)
  }

  const fileInputs = useRef({})
  // Photos land on the colour with this key, even if rows above it are removed while uploading.
  const addPhotos = async (d, c, files) => {
    const target = designs[d].colours[c]
    const room = imageSlots - target.images.length
    const list = [...files].slice(0, room)
    if (!list.length) return toast(`This platform takes up to ${imageSlots} photos per saree.`, 'info')
    setUploadingKey(target.key)
    try {
      const imgs = await builderApi.uploadImages(list)
      setDesigns((ds) => ds.map((x) => ({ ...x, colours: x.colours.map((y) => (y.key === target.key ? { ...y, images: [...y.images, ...imgs.map((m) => m.url)].slice(0, imageSlots) } : y)) })))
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
    const url = window.prompt('Paste the image link (it must start with https://)')
    if (!url) return
    if (!/^https?:\/\/\S+$/.test(url.trim())) return toast('That is not a web link.', 'error')
    setColour(d, c, { images: [...designs[d].colours[c].images, url.trim()].slice(0, imageSlots) })
  }

  // Which design and colour each saree row sent on Save is, so problems show in the right place.
  const { place } = useMemo(() => flattenDesigns(designs), [designs])
  const allIssues = [
    ...(result?.duplicates || []).map((x) => ({ row: x.row, dup: true, colour: true, message: x.message })),
    ...(result?.problems || []).map((p) => ({ row: p.row, dup: false, colour: colourHeaders.has(p.field), message: p.message })),
  ].map((x) => ({ ...x, at: place[x.row] })).filter((x) => x.at)
  const colourIssues = (d, c) => allIssues.filter((x) => x.colour && x.at.d === d && x.at.c === c)
  // A missing price is the same problem for every colour: show it once, on the design.
  const designIssues = (d) => [...new Map(allIssues.filter((x) => !x.colour && x.at.d === d).map((x) => [x.message, x])).values()]

  const ready = platforms.length > 0 && missingTemplate.length === 0 && category
  const save = async ({ acceptWarnings = false } = {}) => {
    if (!ready) return toast('Choose at least one seller account and the saree category first.', 'error')
    setSaving(true)
    setResult(null)
    try {
      // One group per platform: its template, its chosen accounts, and the sarees as that platform's rows.
      const made = await builderApi.generateMulti({
        categoryId,
        groups: platforms.map((m) => ({
          templateId: used[m].id,
          accountIds: chosenBy[m].map((a) => a.id),
          rows: platformRows(designs, m, used[m], { separatePrice: both }),
        })),
        ...(acceptWarnings ? { acceptWarnings: true } : {}),
      })
      toast(`${made.length} file${made.length === 1 ? '' : 's'} ready: ${made.map((b) => `${b.account.label} (${b.rows.length})`).join(', ')}. Downloading…`, 'success', 'All clear')
      download(made.length === 1 ? builderApi.batchFileUrl(made[0].id) : builderApi.zipUrl(made.map((b) => b.id)))
      // Saved: start the next catalogue with an empty form (the browser's saved copy is cleared too).
      setDesignsState([blankDesign()])
      window.scrollTo({ top: 0, behavior: 'smooth' })
      loadBatches()
    } catch (err) {
      const data = err.response?.data
      if (err.response?.status === 409 && (data?.duplicates || data?.problems)) {
        setResult({ problems: data.problems || [], duplicates: data.duplicates || [], accountProblems: data.accountProblems || [], warnings: data.warnings || [] })
        toast(data.error.message, 'error', 'Nothing was made')
      } else {
        const { message, fields } = apiError(err)
        // Field errors from the form check look like "groups.1.rows.2.price" (platform 1, saree 2).
        const rowErrors = Object.entries(fields || {}).map(([k, v]) => [/^groups\.(\d+)\.rows\.(\d+)\.?(\w*)/.exec(k), v]).filter(([m]) => m)
        if (rowErrors.length) setResult({ problems: rowErrors.map(([m, v]) => ({ row: Number(m[2]), field: m[3], message: both ? `${platforms[Number(m[1])]}: ${v}` : v })), duplicates: [] })
        toast(message, 'error', 'Not saved')
      }
    } finally {
      setSaving(false)
    }
  }

  // Flipkart refused a file ("Feed is already present"): after a new template is uploaded for the account,
  // the same catalogue is made again from its saved sarees, for that account only.
  const [remaking, setRemaking] = useState(null)
  // A field the template now asks for that the saved sarees don't have (Meesho's Return Discount): typed once here.
  const [remakeAsk, setRemakeAsk] = useState(null) // { id, fields, values }
  // Photo listings the marketplace may refuse as the same product: leave them out, or remake anyway.
  const [remakeWarn, setRemakeWarn] = useState(null) // { id, warnings, body }
  const remakeBatch = async (b, body = {}) => {
    setRemaking(b.id)
    try {
      const nb = await builderApi.remakeBatch(b.id, body)
      setRemakeAsk(null)
      setRemakeWarn(null)
      toast(`${nb.batchCode} remade for ${nb.account.label}${nb.downloadName ? ` as ${nb.downloadName}` : ''}. Downloading…`, 'success')
      download(builderApi.batchFileUrl(nb.id))
      loadBatches()
    } catch (err) {
      const data = err.response?.data
      const ask = data?.ask
      if (ask?.length) setRemakeAsk({ id: b.id, fields: ask, values: Object.fromEntries(ask.map((f) => [f, ''])) })
      else if (data?.error?.code === 'LOOKALIKE') { setRemakeAsk(null); setRemakeWarn({ id: b.id, warnings: data.warnings || [], body }) }
      else toast(apiError(err).message, 'error', 'Not remade')
    } finally {
      setRemaking(null)
    }
  }

  // Sarees of a catalogue already live on its account: ticked here, Remake leaves them out of the file.
  const [liveEdit, setLiveEdit] = useState(null) // { id, skus: Set }
  const [uploadingBatch, setUploadingBatch] = useState(null)
  const saveLive = async (b) => {
    try {
      const nb = await builderApi.markLive(b.id, [...liveEdit.skus])
      setLiveEdit(null)
      const n = nb.rows.filter((r) => r.live).length
      toast(n ? `${n} saree${n === 1 ? ' is' : 's are'} marked live on ${nb.account.label}. Remake leaves ${n === 1 ? 'it' : 'them'} out of the file.` : 'No sarees are marked live.')
      loadBatches()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
    }
  }

  // A saree the platform refused for good (e.g. Flipkart: "matches an existing product of yours"): out of the
  // catalogue, so the next Remake doesn't send it again and fail its colour group.
  const leaveOutTicked = async (b) => {
    try {
      const nb = await builderApi.leaveOut(b.id, [...liveEdit.skus])
      setLiveEdit(null)
      toast(`${b.rows.length - nb.rows.length} saree${b.rows.length - nb.rows.length === 1 ? '' : 's'} taken out of ${nb.batchCode}. Its SKU is free on ${nb.account.label}.`)
      loadBatches()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not changed')
    }
  }

  const removeBatch = async () => {
    try {
      await builderApi.removeBatch(removing.id)
      toast(`${removing.batchCode} deleted. Its SKUs can be used again.`)
      loadBatches()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
    } finally {
      setRemoving(null)
    }
  }

  const blocked = result && (result.duplicates.length > 0 || result.problems.length > 0 || result.accountProblems?.length > 0)
  const onlyWarnings = result && !blocked && result.warnings?.length > 0

  return (
    <div className="pb-24">
      <PageHeader title="New Catalogue" subtitle="Tick any Meesho and Flipkart accounts together, pick the category, then type each saree once. Every account gets its own file."
        actions={<>
          <button type="button" className="btn-secondary" onClick={() => setLiveAudit('Meesho')} title="Check a saree that is already live on Meesho: why it gets few orders or ranks low, and what to fix">
            <FileSearch className="h-4 w-4" /> Audit a live Meesho listing
          </button>
          <button type="button" className="btn-secondary" onClick={() => setLiveAudit('Flipkart')} title="Check a saree that is already live on Flipkart: why it sells little or ranks low, and what to fix">
            <FileSearch className="h-4 w-4" /> Audit a live Flipkart listing
          </button>
        </>} />
      <LiveListingAudit key={liveAudit || 'closed'} open={!!liveAudit} market={liveAudit || 'Flipkart'} onClose={() => setLiveAudit('')}
        template={templateOf(liveAudit || 'Flipkart') || templates.find((t) => t.marketplace === (liveAudit || 'Flipkart'))}
        onCopied={(text) => toast(text, 'info')} />

      <ol>
        <Step n={1} done={chosen.length > 0} title="Seller accounts" hint="Tick any Meesho and Flipkart accounts together. The same sarees go to each of them.">
          {activeAccounts.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {PLATFORMS.map((m) => (
                <div key={m} className={`rounded-md border p-3 ${m === 'Flipkart' ? 'border-blue-100 bg-blue-50/30' : 'border-fuchsia-100 bg-fuchsia-50/30'}`}>
                  <p className="mb-2"><MarketplaceTag marketplace={m} /></p>
                  {accountsOf(m).length ? (
                    <div className="flex flex-wrap gap-2">
                      {accountsOf(m).map((a) => (
                        <Choice key={a.id} active={accountIds.includes(a.id)} onClick={() => toggleAccount(a.id)}>
                          <span className="inline-flex items-center gap-2 text-left">
                            <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${accountIds.includes(a.id) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{accountIds.includes(a.id) && <Check className="h-3 w-3" />}</span>
                            <span>
                              {a.storeName}
                              {m === 'Flipkart' && templateOf('Flipkart') && (
                                <span className="block text-[11px] font-normal text-slate-500">Template: {flipkartFileOf(a)}</span>
                              )}
                            </span>
                          </span>
                        </Choice>
                      ))}
                    </div>
                  ) : <p className="text-sm text-slate-500">No active {m} accounts. <Link className="text-indigo-600 hover:underline" to="/accounts">Add one in Seller Accounts</Link>.</p>}
                  {m === 'Flipkart' && chosenBy.Flipkart.map((a) => {
                    const usedBy = usedFileBatch(a)
                    const bad = usedBy || accountProblem(a.id)
                    return (
                      <FreshTemplateBox key={a.id} marketplace="Flipkart" label={a.storeName} fileName={templateOf('Flipkart') ? flipkartFileOf(a) : ''} busy={freshBusy === a.id}
                        status={!templateOf('Flipkart') ? { bad: true, text: 'No Flipkart template yet' } : bad ? { bad: true, text: usedBy ? `Already used for ${usedBy.batchCode}: add a fresh one` : 'Already used: add a fresh one' } : { text: 'Not used yet' }}
                        onFile={(f) => freshFlipkart(a, f)} />
                    )
                  })}
                  {m === 'Meesho' && hasM && (
                    <FreshTemplateBox marketplace="Meesho" label={chosenBy.Meesho.length === 1 ? chosenBy.Meesho[0].storeName : `all ${chosenBy.Meesho.length} Meesho accounts (one file for all)`} fileName={templateOf('Meesho')?.fileName || ''} busy={freshBusy === 'Meesho'}
                      status={templateOf('Meesho') ? { text: `Added ${new Date(templateOf('Meesho').updatedAt || templateOf('Meesho').createdAt).toLocaleDateString()}` } : { bad: true, text: 'No Meesho template yet' }}
                      onFile={freshMeesho} />
                  )}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">No active seller accounts. <Link className="text-indigo-600 hover:underline" to="/accounts">Add one in Seller Accounts</Link>.</p>}
        </Step>
        <Step n={2} done={Boolean(category)} title="Saree category" hint="The category fills the fabric details, such as HSN, weight and purity.">
          {activeCategories.length ? (
            <div className="flex flex-wrap gap-2">
              {activeCategories.map((c) => <Choice key={c.id} active={categoryId === c.id} onClick={() => { setCategoryId(c.id); setResult(null) }}>{c.name}</Choice>)}
            </div>
          ) : <p className="text-sm text-slate-500"><Link className="text-indigo-600 hover:underline" to="/categories">Add a saree category</Link> first.</p>}
        {platforms.filter((m) => templatesOf(m).length > 1).map((m) => (
          <div key={m}>
            <p className="label">{m} template</p>
            <div className="flex flex-wrap gap-2">
              {templatesOf(m).map((t) => <Choice key={t.id} active={templateIds[m] === t.id} onClick={() => { setTemplateIds((x) => ({ ...x, [m]: t.id })); setResult(null) }}>{t.name}</Choice>)}
            </div>
          </div>
        ))}
        {reusedFiles.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <p className="font-semibold">Flipkart takes each template file only once</p>
            {reusedFiles.map(([a, b]) => (
              <p key={a.id}>{a.storeName}'s template file was already used for {b.batchCode} ({new Date(b.createdAt).toLocaleDateString()}). Flipkart will refuse it with “Feed is already present”.</p>
            ))}
            <p>In Flipkart Seller Hub, signed in to that account, download a fresh template, then add it in the <b>Fresh template</b> box next to the account above. Save is blocked until then. If Flipkart refused a file already made, press <b>Remake</b> next to it under <i>Catalogues made here</i> after adding the fresh template: it is made again without typing anything.</p>
          </div>
        )}
        {missingTemplate.map((m) => (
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
        </Step>
        <Step n={3} last title="Sarees"
          hint={<>{designs.length} design{designs.length === 1 ? '' : 's'}, {countSarees(designs)} saree{countSarees(designs) === 1 ? '' : 's'}{usedTemplates.length > 0 && <>. Up to {Math.min(...usedTemplates.map((t) => t.maxRows))} per file</>}.</>}
          action={<button className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 transition-colors hover:border-red-500 hover:bg-red-50" onClick={() => setClearing(true)}><Eraser className="h-4 w-4" /> Clear form</button>}>

      {result?.warnings?.length > 0 && (
        <div className="mb-4 flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">{result.warnings.length} photo listing{result.warnings.length === 1 ? '' : 's'} may be refused as the same product</p>
            <p className="mb-1">Their main photo looks very close to another listing of the same colour. Flipkart refuses such a listing as a duplicate, and then fails its whole colour group.</p>
            <ul className="mb-2 list-disc pl-5">{result.warnings.map((w) => <li key={w.row}>{both && w.marketplace ? `${w.marketplace}: ` : ''}{w.message}</li>)}</ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary px-3 py-1.5" onClick={leaveOutWarned}>Leave {result.warnings.length === 1 ? 'it' : 'them'} out</button>
              {onlyWarnings && <button type="button" className="btn-secondary px-3 py-1.5" disabled={saving} onClick={() => save({ acceptWarnings: true })}>Save anyway</button>}
            </div>
          </div>
        </div>
      )}
      {blocked && (
        <div className="mb-4 flex gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Nothing was made for any account{both ? ', on Meesho or Flipkart' : ''}.</p>
            {result.accountProblems?.map((p) => <p key={p.accountId} className="mb-1">{p.message}</p>)}
            <p>{result.duplicates.length ? `${result.duplicates.length} SKU or main photo clash${result.duplicates.length === 1 ? '' : 'es'} found in the ticked accounts. ` : ''}Fix the parts marked in red {result.accountProblems?.length ? 'above and ' : ''}below and press Save again.</p>
          </div>
        </div>
      )}

      <p className="mb-3 text-sm text-slate-600">
        Same design in more colours? Fill the design once, then press <b>Add another colour of this design</b> and type only the SKU, colours and photos.
      </p>
      {chosen.length > 1 && (
        <p className="mb-3 text-sm text-slate-600">
          These sarees go to <b>{chosen.map((a) => a.storeName).join(', ')}</b> with the same SKUs and photos. Each account gets its own file with its own details{hasF ? ', and each Flipkart file keeps that account\'s template name' : ''}.
        </p>
      )}
      <div className="space-y-4">
        {designs.map((dz, d) => {
          const shared = designIssues(d)
          const many = dz.colours.length > 1
          const anyIssue = shared.length > 0 || dz.colours.some((_, c) => colourIssues(d, c).length > 0)
          return (
            <article key={dz.key} aria-label={`Design ${d + 1}`} className={`card overflow-hidden ${anyIssue ? 'border-red-300 ring-1 ring-red-200' : ''}`}>
              {/* The pallu: one band of cloth per colour of this design, dyed as each colour is picked. */}
              <div aria-hidden="true" className="flex h-2.5">
                {dz.colours.map((cz) => {
                  const swatch = sareeSwatch(sareeColourName(cz.extra))
                  return <span key={cz.key} className={`flex-1 ${swatch ? '' : 'swatch-empty'}`} style={swatch ? { background: swatchBackground(swatch) } : undefined} />
                })}
              </div>
              <header className="flex items-start gap-4 px-4 pt-4 pb-4 sm:px-5">
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold tracking-tight leading-tight text-slate-900">Design {d + 1}</h3>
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

              <DesignPart title="Details" hint={both ? 'Same on Meesho and Flipkart, for every colour' : 'Same for every colour'}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {askName && <div className="sm:col-span-2 lg:col-span-4"><label className="label">Product name {hasF && hasM && <span className="font-normal text-slate-400">(Meesho uses it; Flipkart writes its own title)</span>}</label><input className="input" value={dz.productName} onChange={(e) => setDesign(d, { productName: e.target.value })} placeholder="e.g. Royal Peacock Motif & Floral Border Saree" />
                  {many && <p className="mt-1 text-xs text-slate-500">If it names colour 1's colour, each other colour gets its own colour name here too.</p>}</div>}
                {sharedDesignFields.map((f) => (
                  <PlatformField key={f.key} field={f} extra={dz.extra} onExtra={(extra) => setDesign(d, { extra })} price={dz.price} colourName={dz.colours[0].extra.Color?.split('::')[0]} many={many} />
                ))}
              </div>
              {shared.length > 0 && (
                <ul className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {shared.map((x, k) => <li key={k}>• {x.message}</li>)}
                </ul>
              )}
              </DesignPart>

              <DesignPart title="Price" hint={hasF ? 'With what reaches your bank from Flipkart' : 'Per saree, in rupees'}>
              {!both && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><label className="label">Selling price (₹)</label><input className="input" inputMode="decimal" value={dz.price} onChange={(e) => setDesign(d, { price: e.target.value })} /></div>
                <div><label className="label">MRP (₹)</label><input className="input" inputMode="decimal" value={dz.mrp} onChange={(e) => setDesign(d, { mrp: e.target.value })} /></div>
                </div>
              )}
              {both && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-fuchsia-100 bg-fuchsia-50/30 p-3">
                    <p className="mb-2"><MarketplaceTag marketplace="Meesho" /></p>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="label">Selling price (₹)</label><input className="input" inputMode="decimal" value={dz.price} onChange={(e) => setDesign(d, { price: e.target.value })} /></div>
                      <div><label className="label">MRP (₹)</label><input className="input" inputMode="decimal" value={dz.mrp} onChange={(e) => setDesign(d, { mrp: e.target.value })} /></div>
                    </div>
                  </div>
                  <div className="rounded-md border border-blue-100 bg-blue-50/30 p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <MarketplaceTag marketplace="Flipkart" />
                      <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                        <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={dz.fSame !== false}
                          onChange={(e) => setDesign(d, e.target.checked ? { fSame: true } : { fSame: false, fPrice: dz.fPrice || dz.price, fMrp: dz.fMrp || dz.mrp })} /> Same as Meesho
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="label">Selling price (₹)</label><input className="input disabled:bg-slate-50 disabled:text-slate-500" inputMode="decimal" disabled={dz.fSame !== false} value={flipkartPrice(dz, true).price ?? ''} onChange={(e) => setDesign(d, { fPrice: e.target.value })} /></div>
                      <div><label className="label">MRP (₹)</label><input className="input disabled:bg-slate-50 disabled:text-slate-500" inputMode="decimal" disabled={dz.fSame !== false} value={flipkartPrice(dz, true).mrp ?? ''} onChange={(e) => setDesign(d, { fMrp: e.target.value })} /></div>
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
              <DesignPart title="Listing check" hint="How each platform will score this design, and what to fix">
              <div className={`grid gap-4 [&>*]:mt-0 ${hasM && used.Meesho && hasF && used.Flipkart ? '2xl:grid-cols-2' : ''}`}>
              {hasM && used.Meesho && (
                <MeeshoListingCheck template={used.Meesho} category={category} design={dz} imageSlots={imageSlotsOf(used.Meesho)}
                  onName={(name) => { setDesign(d, { productName: name }); toast(`Product name set for design ${d + 1}. Check every word is true for this saree.`) }}
                  onFill={(values, fromButton) => { fillListing(d, values); if (fromButton) toast(`Filled ${Object.keys(values).join(', ')} for design ${d + 1}. Read it through and correct anything that isn't true for this saree.`) }} />
              )}
              {hasF && used.Flipkart && (
                <FlipkartListingCheck template={used.Flipkart} category={category} design={dz} price={flipkartPrice(dz, both).price} mrp={flipkartPrice(dz, both).mrp}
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
              <DesignPart title={many ? 'Colours' : 'Colour'} hint={many ? 'SKU, colour and photos for each' : 'SKU, colour and photos'}>
              <div className="space-y-3">
                {dz.colours.map((cz, c) => {
                  const issues = colourIssues(d, c)
                  return (
                    <div key={cz.key} className={`relative overflow-hidden rounded-md border py-3 pr-3 pl-7 ${issues.length ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50/60'}`}>
                      <Swatch extra={cz.extra} n={c + 1} className="absolute inset-y-0 left-0 w-4 items-start rounded-none pt-2 text-[11px]" />
                      <div className="flex items-start gap-3">
                        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div><label className="label">SKU</label><input className="input" value={cz.sku} maxLength={skuLimit || undefined} onChange={(e) => setColour(d, c, { sku: e.target.value })}
                            placeholder={c > 0 && dz.colours[0].sku ? `e.g. ${dz.colours[0].sku} - RED` : 'e.g. NEW MORLO - BLUE 004'} /></div>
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
                      <div className={`mt-3`}>
                        <p className="label">Photos <span className="font-normal text-slate-400">({cz.images.length}/{imageSlots}, the first is the main photo{fewerPhotos ? `. ${fewerPhotos[0]} takes the first ${fewerPhotos[1]}` : ''}. Keep the same order for every colour, e.g. front, pallu, blouse, border: both files use it. Only the SKU and the main photo are checked for duplicates)</span></p>
                        <div className="flex flex-wrap items-center gap-2">
                          {cz.images.map((url, k) => (
                            <div key={url + k} className="relative h-20 w-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                              <img src={url} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.opacity = 0.2 }} />
                              <button className="absolute top-0.5 right-0.5 rounded-full bg-white/90 p-0.5 text-slate-600 shadow hover:text-red-600" onClick={() => setColour(d, c, { images: cz.images.filter((_, j) => j !== k) })} aria-label="Remove photo">
                                <X className="h-3 w-3" />
                              </button>
                              <span className="absolute bottom-0 left-0 rounded-tr bg-black/60 px-1 text-[10px] font-semibold text-white">{k + 1}</span>
                              {k > 0 && (
                                // Same order for every colour (e.g. 1 front, 2 pallu, 3 blouse, 4 border): move a photo one place earlier.
                                <button className="absolute right-0.5 bottom-0.5 rounded-full bg-white/90 p-0.5 text-slate-600 shadow hover:text-indigo-600" aria-label={`Move photo ${k + 1} to place ${k}`} title="Move one place earlier"
                                  onClick={() => setColour(d, c, { images: cz.images.map((u, j) => (j === k - 1 ? cz.images[k] : j === k ? cz.images[k - 1] : u)) })}>
                                  <ChevronLeft className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ))}
                          {cz.images.length < imageSlots && (
                            <>
                              <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" ref={(el) => { fileInputs.current[cz.key] = el }}
                                onChange={(e) => { addPhotos(d, c, e.target.files); e.target.value = '' }} />
                              <button className="btn-secondary h-20" disabled={uploadingKey !== null || !photoHosting?.configured} onClick={() => fileInputs.current[cz.key]?.click()}
                                title={photoHosting?.configured ? '' : 'Add your Cloudinary keys in Settings first'}>
                                {uploadingKey === cz.key ? <Spinner className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />} {uploadingKey === cz.key ? 'Uploading…' : 'Add photos'}
                              </button>
                              <button className="btn-ghost h-20 text-xs" onClick={() => pasteLink(d, c)}><Link2 className="h-4 w-4" /> Paste link</button>
                            </>
                          )}
                        </div>
                        {cz.images.length > 1 && (
                          <button className="btn-secondary mt-3 px-4 py-2.5 text-indigo-700" onClick={() => makeListingPerPhoto(d, c)}
                            title={`Adds ${cz.images.length - 1} more listing${cz.images.length === 2 ? '' : 's'} of this saree, each with another photo first and the next SKU number (… 001 → … 002)`}>
                            <Copy className="h-5 w-5" /> Make photo listings
                          </button>
                        )}
                        {cz.images.length > 1 && hasM && (
                          <p className="mt-1 text-xs text-slate-500">Photo listings: {photoNote}</p>
                        )}
                      </div>
                      {c > 0 && askName && dz.productName && (
                        <p className={`mt-3 truncate text-xs text-slate-500`}>
                          <span className="font-medium text-slate-600">Product name for this colour:</span> {swapColourNames(dz.productName, dz.colours[0].extra, cz.extra)}
                        </p>
                      )}
                      {c > 0 && descriptionField && fieldValue(descriptionField, dz.extra) && (
                        <p className={`mt-1 line-clamp-2 text-xs text-slate-500`}>
                          <span className="font-medium text-slate-600">{descriptionField.column.header} for this colour:</span> {swapColourNames(fieldValue(descriptionField, dz.extra), dz.colours[0].extra, cz.extra)}
                        </p>
                      )}
                      {issues.length > 0 && (
                        <ul className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                          {issues.map((x, k) => <li key={k}>{x.dup ? '⛔ ' : '• '}{x.message}</li>)}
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
            </article>
          )
        })}
      </div>

      <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white/60 px-4 py-4 text-sm font-semibold text-slate-700 transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-700" onClick={() => setDesigns((ds) => [...ds, blankDesign()])}><Plus className="h-4 w-4" /> Add another design</button>
        </Step>
      </ol>

      {ready && (gaps.defaults.length > 0 || gapGroups.length > 0) && (
        <div className="mt-5 space-y-3 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {gaps.defaults.length > 0 && (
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
              <p className="mb-1">They're optional, so you can still save. Buyers filter by them, so filling them helps your sarees show up in more searches.</p>
              <ul className="space-y-0.5">
                {gapGroups.map(({ platform, where, fields }) => (
                  <li key={`${platform}|${where}`}>
                    • <b>{both ? `${platform}, ` : ''}{where === 'category' ? `${category.name} category` : where === 'every listing' ? 'Same for every listing' : /^designs? /.test(where) ? where.charAt(0).toUpperCase() + where.slice(1) : where}</b>: {fields.join(', ')}
                    {!/^designs? /.test(where) ? <> (<Link className="underline" to="/templates">fill in on Platform Templates</Link>)</> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <p className="text-sm text-slate-500">
            {ready ? <>Save checks every SKU and photo against <b>all your accounts</b> and each other. If all is clear, you get one file per account: {platforms.map((m) => `${chosenBy[m].length} ${m}`).join(' and ')}{chosen.length > 1 ? ' (in one zip)' : ''}.</> : 'Tick at least one seller account and choose the category above.'}
          </p>
          <button className="btn-primary" onClick={() => save()} disabled={saving || !ready}>
            {saving ? <Spinner className="h-4 w-4 text-white" /> : <CheckCircle2 className="h-4 w-4" />} {saving ? 'Checking…' : 'Save & download'}
          </button>
        </div>
      </div>

      <details className="card mt-6 px-4 py-3 text-sm text-slate-700">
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

      {batches.length > 0 && (
        <div className="mt-10">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Catalogues made here</h2>
            <Link to="/history" className="text-sm text-indigo-600 hover:underline">Track uploads on Upload History</Link>
          </div>
          <div className="card divide-y divide-slate-100">
            {batches.map((b) => (
              <div key={b.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800">{b.batchCode} · <MarketplaceTag marketplace={b.marketplace} short /> {b.account.label} · {b.category.name} {b.uploadStatus && <Badge status={b.uploadStatus} className="ml-1" />}</p>
                  <p className="truncate text-xs text-slate-500">{b.rows.length} saree{b.rows.length === 1 ? '' : 's'}: {b.rows.map((r) => r.sku).join(', ')} · {new Date(b.createdAt).toLocaleString()}</p>
                  {b.rows.some((r) => r.live) && (
                    <p className="truncate text-xs text-emerald-700">Live already ({b.rows.filter((r) => r.live).length}): {b.rows.filter((r) => r.live).map((r) => r.sku).join(', ')}. Remake leaves these out.</p>
                  )}
                  {liveEdit?.id === b.id && (
                    <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-slate-700">
                      <p className="mb-1.5 font-medium">Tick sarees, then: <b>Save as live</b> for those already live on {b.account.label} (they passed QC; Remake leaves them out), or <b>Leave ticked out</b> for one the platform refused for good (it leaves this catalogue).</p>
                      <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                        {b.rows.map((r) => (
                          <label key={r.sku} className="flex cursor-pointer items-center gap-2">
                            <input type="checkbox" className="h-4 w-4" checked={liveEdit.skus.has(r.sku)}
                              onChange={(e) => setLiveEdit((x) => { const skus = new Set(x.skus); if (e.target.checked) skus.add(r.sku); else skus.delete(r.sku); return { ...x, skus } })} />
                            <span className="truncate">{r.sku}</span>
                          </label>
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className="btn-primary px-3 py-1.5" onClick={() => saveLive(b)}>Save as live</button>
                        <button type="button" className="btn-secondary px-3 py-1.5 text-red-700" disabled={!liveEdit.skus.size || liveEdit.skus.size === b.rows.length} onClick={() => leaveOutTicked(b)}
                          title="For a saree the platform refused (e.g. Flipkart: matches an existing product of yours). It is taken out of this catalogue and its SKU is freed.">
                          Leave ticked out of this catalogue
                        </button>
                        <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setLiveEdit(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                  {b.downloadName && b.downloadName !== b.fileName && (
                    <p className="truncate text-xs text-slate-500">Downloads as <span className="font-medium">{b.downloadName}</span>. Upload it to Flipkart under this exact name.</p>
                  )}
                  {remakeWarn?.id === b.id && (
                    <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                      <p className="font-medium">Not remade yet: {remakeWarn.warnings.length} photo listing{remakeWarn.warnings.length === 1 ? '' : 's'} may be refused as the same product{b.marketplace === 'Flipkart' ? ' (and fail the whole colour group)' : ''}.</p>
                      <ul className="my-1 list-disc pl-5">{remakeWarn.warnings.map((w) => <li key={w.sku}>{w.message}</li>)}</ul>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-primary px-3 py-1.5" disabled={remaking !== null}
                          onClick={() => remakeBatch(b, { ...remakeWarn.body, leaveOut: remakeWarn.warnings.map((w) => w.sku) })}>
                          Leave out {remakeWarn.warnings.map((w) => w.sku).join(', ')} and remake
                        </button>
                        <button type="button" className="btn-secondary px-3 py-1.5" disabled={remaking !== null} onClick={() => remakeBatch(b, { ...remakeWarn.body, acceptWarnings: true })}>Remake anyway</button>
                        <button type="button" className="btn-ghost px-2 py-1.5" onClick={() => setRemakeWarn(null)}>Cancel</button>
                      </div>
                      <p className="mt-1 text-amber-800">Leaving out removes {remakeWarn.warnings.length === 1 ? 'that saree' : 'those sarees'} from this catalogue and frees {remakeWarn.warnings.length === 1 ? 'its SKU' : 'their SKUs'} on {b.account.label}.</p>
                    </div>
                  )}
                  {remakeAsk?.id === b.id && (
                    <form className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"
                      onSubmit={(e) => { e.preventDefault(); remakeBatch(b, { fill: remakeAsk.values }) }}>
                      <p className="w-full">The new {b.marketplace} template asks for this, and these sarees don't have it yet. Type it once for all {b.rows.length}:</p>
                      {remakeAsk.fields.map((f) => (
                        <label key={f} className="flex flex-col gap-1">
                          <span className="font-medium">{f}</span>
                          <input className="input w-40" inputMode="decimal" required autoFocus placeholder="e.g. 22" value={remakeAsk.values[f]}
                            onChange={(e) => setRemakeAsk((x) => ({ ...x, values: { ...x.values, [f]: e.target.value } }))} />
                        </label>
                      ))}
                      <button className="btn-primary px-3 py-2" disabled={remaking !== null}>{remaking === b.id && <Spinner className="h-4 w-4 text-white" />} Remake</button>
                      <button type="button" className="btn-ghost px-2 py-2" onClick={() => setRemakeAsk(null)}>Cancel</button>
                    </form>
                  )}
                </div>
                <div className="flex gap-2">
                  <a className="btn-secondary px-2.5" href={builderApi.batchFileUrl(b.id)}><Download className="h-4 w-4" /> File</a>
                  {b.uploadStatus === 'Not uploaded' && (
                    <button className="btn-secondary px-2.5" onClick={() => setUploadingBatch(b)} title="Upload this file on the seller panel, then record it here">
                      <UploadCloud className="h-4 w-4" /> Upload
                    </button>
                  )}
                  <button className="btn-secondary px-2.5" onClick={() => remakeBatch(b)} disabled={remaking !== null}
                    title="Makes this file again from its saved sarees, with the account's current template (e.g. after Flipkart says “Feed is already present” and you upload a new template)">
                    {remaking === b.id ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Remake
                  </button>
                  <button className="btn-secondary px-2.5" onClick={() => setLiveEdit(liveEdit?.id === b.id ? null : { id: b.id, skus: new Set(b.rows.filter((r) => r.live).map((r) => r.sku)) })}
                    title="Tick the sarees of this file that are already live on the account">
                    <CheckCircle2 className="h-4 w-4" /> Live
                  </button>
                  <button className="btn-ghost px-2 text-red-600 hover:bg-red-50" onClick={() => setRemoving(b)} aria-label={`Delete ${b.batchCode}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog open={clearing} onClose={() => setClearing(false)} danger title="Clear the form?" confirmLabel="Clear form"
        onConfirm={() => { setDesigns(() => [blankDesign()]); setClearing(false); toast('Form cleared.') }}
        message="This removes every design, colour, name, description and photo typed below, so you can start fresh. Your accounts and category stay chosen. Files already made are not touched." />

      <ConfirmDialog open={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={removeBatch} danger title="Delete this catalogue?" confirmLabel="Delete"
        message={`Only do this if ${removing?.batchCode} was NOT uploaded (for example the marketplace rejected the file). Its SKUs become free to use again.`} />

      <MarkUploadedModal batch={uploadingBatch} onClose={() => setUploadingBatch(null)} onSaved={(nb) => setBatches((bs) => bs.map((x) => (x.id === nb.id ? nb : x)))} />

      <FeeSettingsModal open={feesOpen} fees={fees} onClose={() => setFeesOpen(false)} onSave={saveFees} />
    </div>
  )
}
