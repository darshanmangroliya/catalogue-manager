import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, CheckCircle2, Copy, Download, Eraser, ImagePlus, Link2, Palette, Plus, Trash2, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import FieldInput from '../components/FieldInput.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { builderApi, flipkartFeesApi, photoHostingApi, templatesApi } from '../api/templates.js'
import { FeeSettingsModal, SettlementPanel } from '../components/FlipkartSettlement.jsx'
import { normaliseFees } from '../utils/flipkartFees.js'
import { sareeCategoriesApi } from '../api/sareeCategories.js'
import { detailGaps } from '../utils/listingChecks.js'
import { addColour, blankDesign, countSarees, designsFromDraft, flattenDesigns, isColourField, isDescriptionField, listingPerPhoto, swapColourNames } from '../utils/designs.js'

const DRAFT_KEY = 'cm:new-catalogue-draft'

function Choice({ active, onClick, children, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition disabled:opacity-40 ${active ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-100' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
      {children}
    </button>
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
  const [marketplace, setMarketplace] = useState(draft.marketplace || 'Meesho')
  // Several accounts of one platform can be chosen; the same sarees (same SKUs) go to each of them.
  const [accountIds, setAccountIds] = useState(Array.isArray(draft.accountIds) ? draft.accountIds : [])
  // Each design: details typed once, and one or more colours (SKU, saree colour, blouse colour, photos).
  const [designs, setDesignsState] = useState(() => designsFromDraft(draft))
  const [categoryId, setCategoryId] = useState(draft.categoryId || '')
  const [templateId, setTemplateId] = useState(draft.templateId || '')
  const [result, setResult] = useState(null) // { problems, duplicates } after a blocked save, by row
  const [saving, setSaving] = useState(false)
  const [uploadingKey, setUploadingKey] = useState(null)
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
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ marketplace, accountIds, categoryId, templateId, designs }))
  }, [marketplace, accountIds, categoryId, templateId, designs])

  const marketAccounts = accounts.filter((a) => a.marketplace === marketplace && a.status === 'active')
  const marketTemplates = templates.filter((t) => t.marketplace === marketplace)
  const activeCategories = categories.filter((c) => c.active)
  // Chosen accounts, in the order they are listed, that still exist and belong to this platform.
  const chosen = marketAccounts.filter((a) => accountIds.includes(a.id))
  useEffect(() => {
    if (!loaded) return
    const valid = accountIds.filter((id) => marketAccounts.some((a) => a.id === id))
    if (valid.length !== accountIds.length) setAccountIds(valid)
    else if (!valid.length && marketAccounts.length === 1) setAccountIds([marketAccounts[0].id])
    if (!marketTemplates.some((t) => t.id === templateId)) setTemplateId(marketTemplates[0]?.id || '')
  }, [loaded, marketplace, marketAccounts, marketTemplates, accountIds, templateId])

  const template = templates.find((t) => t.id === templateId)
  const category = categories.find((c) => c.id === categoryId)
  const imageSlots = template ? template.columns.filter((c) => c.rowField?.startsWith('image')).length : 4
  const extraColumns = template ? template.columns.filter((c) => c.source === 'row' && !c.rowField && !c.hidden) : []
  // Typed once per design, and typed for each colour (saree colour, blouse colour …).
  const sharedColumns = extraColumns.filter((c) => !isColourField(c.header))
  const colourColumns = extraColumns.filter((c) => isColourField(c.header))
  const descriptionColumn = sharedColumns.find((c) => isDescriptionField(c.header))
  // Fields whose problems belong to one colour rather than the whole design.
  const colourHeaders = new Set(['sku', 'images', ...(template ? template.columns.filter((c) => c.rowField === 'sku' || c.rowField?.startsWith('image') || (c.source === 'row' && isColourField(c.header))).map((c) => c.header) : [])])
  // Flipkart writes its own product title, so its template has no product name column.
  const askName = !template || template.columns.some((c) => c.rowField === 'productName')
  const skuLimit = template?.columns.find((c) => c.rowField === 'sku' && c.maxLength)?.maxLength

  const toggleAccount = (id) => {
    setAccountIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
    setResult(null)
  }

  // What's still missing in the saved setup for this template, the chosen accounts and the category.
  const setupGaps = useMemo(() => {
    if (!template) return []
    const categoryValues = category?.presets.find((p) => p.template === template.id)?.values || {}
    const gaps = template.columns.filter((c) => c.required && !c.hidden && (
      (c.source === 'fixed' && !c.fixedValue) || (c.source === 'category' && category && !categoryValues[c.header] && !c.defaultValue)
    )).map((c) => c.header)
    for (const a of chosen) {
      for (const c of template.columns) {
        if (c.required && c.source === 'account' && !(a.listingDefaults || {})[c.header]) gaps.push(`${c.header} (${a.label})`)
      }
    }
    return gaps
  }, [template, chosen, category])

  // Optional details still empty (buyers filter by them) and fabric fields using the template's default.
  const gaps = useMemo(() => detailGaps({ template, category, accounts: chosen, designs }), [template, category, chosen, designs])
  const gapGroups = useMemo(() => {
    const by = new Map()
    for (const g of gaps.recommended) by.set(g.where, [...(by.get(g.where) || []), g.field])
    return [...by.entries()]
  }, [gaps])

  const setDesigns = (fn) => { setDesignsState(fn); setResult(null) }
  const setDesign = (d, patch) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, ...patch } : x)))
  const setDesignExtra = (d, header, v) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, extra: { ...x.extra, [header]: v } } : x)))
  const setColour = (d, c, patch) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.map((y, k) => (k === c ? { ...y, ...patch } : y)) } : x)))
  const setColourExtra = (d, c, header, v) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.map((y, k) => (k === c ? { ...y, extra: { ...y.extra, [header]: v } } : y)) } : x)))
  const removeColour = (d, c) => setDesigns((ds) => ds.map((x, j) => (j === d ? { ...x, colours: x.colours.filter((_, k) => k !== c) } : x)))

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
    toast(`Added ${made.length} listing${made.length === 1 ? '' : 's'}: ${made.join(', ')}. Each has a different main photo. You can change the SKUs.`)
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

  const ready = template && chosen.length > 0 && category
  const save = async () => {
    if (!ready) return toast('Choose the platform, at least one seller account and the saree category first.', 'error')
    setSaving(true)
    setResult(null)
    try {
      const made = await builderApi.generateAll({
        templateId, categoryId,
        accountIds: chosen.map((a) => a.id),
        rows: flattenDesigns(designs).rows,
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
        setResult({ problems: data.problems || [], duplicates: data.duplicates || [] })
        toast(data.error.message, 'error', 'Nothing was made')
      } else {
        const { message, fields } = apiError(err)
        // Field errors from the form check look like "rows.2.price".
        const rowErrors = Object.entries(fields || {}).map(([k, v]) => [/^rows\.(\d+)\.?(\w*)/.exec(k), v]).filter(([m]) => m)
        if (rowErrors.length) setResult({ problems: rowErrors.map(([m, v]) => ({ row: Number(m[1]), field: m[2], message: v })), duplicates: [] })
        toast(message, 'error', 'Not saved')
      }
    } finally {
      setSaving(false)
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

  const blocked = result && (result.duplicates.length > 0 || result.problems.length > 0)

  return (
    <div className="pb-24">
      <PageHeader title="New Catalogue" subtitle="Pick the platform, one or more accounts and the category, then type only what changes for each saree." />

      <div className="card mb-5 space-y-5 p-5">
        <div>
          <p className="label">1. Platform</p>
          <div className="flex flex-wrap gap-2">
            {['Meesho', 'Flipkart'].map((m) => <Choice key={m} active={marketplace === m} onClick={() => { setMarketplace(m); setResult(null) }}>{m}</Choice>)}
          </div>
        </div>
        <div>
          <p className="label">2. Seller accounts <span className="font-normal text-slate-400">(choose one or more)</span></p>
          {marketAccounts.length ? (
            <div className="flex flex-wrap gap-2">
              {marketAccounts.map((a) => (
                <Choice key={a.id} active={accountIds.includes(a.id)} onClick={() => toggleAccount(a.id)}>
                  <span className="inline-flex items-center gap-2">
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${accountIds.includes(a.id) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{accountIds.includes(a.id) && <Check className="h-3 w-3" />}</span>
                    {a.storeName}
                  </span>
                </Choice>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">No active {marketplace} accounts. <Link className="text-indigo-600 hover:underline" to="/accounts">Add one in Seller Accounts</Link>.</p>}
        </div>
        <div>
          <p className="label">3. Saree category</p>
          {activeCategories.length ? (
            <div className="flex flex-wrap gap-2">
              {activeCategories.map((c) => <Choice key={c.id} active={categoryId === c.id} onClick={() => { setCategoryId(c.id); setResult(null) }}>{c.name}</Choice>)}
            </div>
          ) : <p className="text-sm text-slate-500"><Link className="text-indigo-600 hover:underline" to="/categories">Add a saree category</Link> first.</p>}
        </div>
        {marketTemplates.length > 1 && (
          <div>
            <p className="label">Template</p>
            <div className="flex flex-wrap gap-2">
              {marketTemplates.map((t) => <Choice key={t.id} active={templateId === t.id} onClick={() => setTemplateId(t.id)}>{t.name}</Choice>)}
            </div>
          </div>
        )}
        {loaded && !marketTemplates.length && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            No {marketplace} template yet. <Link className="font-medium underline" to="/templates">Upload it on Platform Templates</Link>.
          </p>
        )}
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

      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-slate-900">4. Sarees <span className="font-normal text-slate-500">({designs.length} design{designs.length === 1 ? '' : 's'}, {countSarees(designs)} saree{countSarees(designs) === 1 ? '' : 's'})</span></h2>
        <div className="flex items-center gap-3">
          {template && <span className="text-xs text-slate-500">Up to {template.maxRows} per file</span>}
          <button className="inline-flex items-center gap-1.5 rounded-lg border-2 border-red-300 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-700 shadow-sm transition hover:border-red-500 hover:bg-red-100" onClick={() => setClearing(true)}><Eraser className="h-4 w-4" /> Clear form</button>
        </div>
      </div>

      {blocked && (
        <div className="mb-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Nothing was made for any account.</p>
            <p>{result.duplicates.length ? `${result.duplicates.length} SKU or main photo clash${result.duplicates.length === 1 ? '' : 'es'} found across your accounts. ` : ''}Fix the parts marked in red below and press Save again.</p>
          </div>
        </div>
      )}

      <p className="mb-3 text-sm text-slate-600">
        Same design in more colours? Fill the design once, then press <b>Add another colour of this design</b> and type only the SKU, colours and photos.
      </p>
      {chosen.length > 1 && (
        <p className="mb-3 text-sm text-slate-600">
          These sarees go to <b>{chosen.map((a) => a.storeName).join(' and ')}</b> with the same SKUs. Each account gets its own file with its own details.
        </p>
      )}
      <div className="space-y-4">
        {designs.map((dz, d) => {
          const shared = designIssues(d)
          const many = dz.colours.length > 1
          const anyIssue = shared.length > 0 || dz.colours.some((_, c) => colourIssues(d, c).length > 0)
          return (
            <div key={dz.key} className={`card p-4 ${anyIssue ? 'border-red-300 ring-1 ring-red-200' : ''}`}>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-700">
                  Design {d + 1} <span className="font-normal text-slate-500">· {dz.colours.length} colour{many ? 's' : ''}</span>
                </p>
                {designs.length > 1 && (
                  <button className="btn-ghost px-2 text-slate-400 hover:text-red-600" onClick={() => setDesigns((ds) => ds.filter((_, j) => j !== d))} aria-label={`Remove design ${d + 1}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Same for every colour</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {askName && <div className="sm:col-span-2 lg:col-span-4"><label className="label">Product name</label><input className="input" value={dz.productName} onChange={(e) => setDesign(d, { productName: e.target.value })} placeholder="e.g. Royal Peacock Motif & Floral Border Saree" />
                  {many && <p className="mt-1 text-xs text-slate-500">If it names colour 1's colour, each other colour gets its own colour name here too.</p>}</div>}
                <div><label className="label">Selling price (₹)</label><input className="input" inputMode="decimal" value={dz.price} onChange={(e) => setDesign(d, { price: e.target.value })} /></div>
                <div><label className="label">MRP (₹)</label><input className="input" inputMode="decimal" value={dz.mrp} onChange={(e) => setDesign(d, { mrp: e.target.value })} /></div>
                {sharedColumns.map((c) => (
                  <div key={c.header} className={isDescriptionField(c.header) ? 'sm:col-span-2 lg:col-span-4' : ''}><label className="label">{c.hasFormula ? `${c.header} (₹)` : c.header}{c.required && <span className="text-red-500"> *</span>}</label>
                    {isDescriptionField(c.header) ? (
                      <>
                        <FieldInput column={c} value={dz.extra[c.header]} onChange={(v) => setDesignExtra(d, c.header, v)}
                          placeholder={`Write it for colour 1, e.g. “${dz.colours[0].extra.Color?.split('::')[0] || 'Navy Blue'} saree with …”`} />
                        {many && <p className="mt-1 text-xs text-slate-500">Write it for colour 1. Each other colour gets the same text with its own saree and blouse colour names in place of colour 1's.</p>}
                      </>
                    ) : c.hasFormula ? (
                      // Typed per design; left empty, the template works it out (Meesho: selling price - 28).
                      <input className="input" inputMode="decimal" value={dz.extra[c.header] || ''}
                        placeholder={Number(dz.price) > 28 ? `Auto: ${Number(dz.price) - 28}` : 'Auto'}
                        onChange={(e) => setDesignExtra(d, c.header, e.target.value)} />
                    ) : (
                      <FieldInput compact column={c} value={dz.extra[c.header]} onChange={(v) => setDesignExtra(d, c.header, v)} />
                    )}
                  </div>
                ))}
              </div>
              {marketplace === 'Flipkart' && (
                <SettlementPanel price={dz.price} fees={fees} onUsePrice={(p) => setDesign(d, { price: String(p) })} onEditFees={() => setFeesOpen(true)} />
              )}
              {shared.length > 0 && (
                <ul className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {shared.map((x, k) => <li key={k}>• {x.message}</li>)}
                </ul>
              )}

              <p className="mt-5 mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">
                {many ? 'Colours' : 'SKU, colour and photos'}
              </p>
              <div className="space-y-3">
                {dz.colours.map((cz, c) => {
                  const issues = colourIssues(d, c)
                  return (
                    <div key={cz.key} className={`rounded-xl border p-3 ${issues.length ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-slate-50/60'}`}>
                      <div className="flex items-start gap-3">
                        {many && <span className="mt-7 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">{c + 1}</span>}
                        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div><label className="label">SKU</label><input className="input" value={cz.sku} maxLength={skuLimit || undefined} onChange={(e) => setColour(d, c, { sku: e.target.value })}
                            placeholder={c > 0 && dz.colours[0].sku ? `e.g. ${dz.colours[0].sku} - RED` : 'e.g. NEW MORLO - BLUE 004'} /></div>
                          {colourColumns.map((col) => (
                            <div key={col.header}><label className="label">{col.header}{col.required && <span className="text-red-500"> *</span>}</label>
                              <FieldInput compact column={col} value={cz.extra[col.header]} onChange={(v) => setColourExtra(d, c, col.header, v)} />
                            </div>
                          ))}
                        </div>
                        {many && (
                          <button className="btn-ghost mt-6 px-2 text-slate-400 hover:text-red-600" onClick={() => removeColour(d, c)} aria-label={`Remove colour ${c + 1} of design ${d + 1}`}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <div className={`mt-3 ${many ? 'sm:pl-9' : ''}`}>
                        <p className="label">Photos <span className="font-normal text-slate-400">({cz.images.length}/{imageSlots}, the first is the main photo. Only the SKU and the main photo are checked for duplicates)</span></p>
                        <div className="flex flex-wrap items-center gap-2">
                          {cz.images.map((url, k) => (
                            <div key={url + k} className="relative h-20 w-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                              <img src={url} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.opacity = 0.2 }} />
                              <button className="absolute top-0.5 right-0.5 rounded-full bg-white/90 p-0.5 text-slate-600 shadow hover:text-red-600" onClick={() => setColour(d, c, { images: cz.images.filter((_, j) => j !== k) })} aria-label="Remove photo">
                                <X className="h-3 w-3" />
                              </button>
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
                      </div>
                      {c > 0 && askName && dz.productName && (
                        <p className={`mt-3 truncate text-xs text-slate-500 ${many ? 'sm:pl-9' : ''}`}>
                          <span className="font-medium text-slate-600">Product name for this colour:</span> {swapColourNames(dz.productName, dz.colours[0].extra, cz.extra)}
                        </p>
                      )}
                      {c > 0 && descriptionColumn && dz.extra[descriptionColumn.header] && (
                        <p className={`mt-1 line-clamp-2 text-xs text-slate-500 ${many ? 'sm:pl-9' : ''}`}>
                          <span className="font-medium text-slate-600">{descriptionColumn.header} for this colour:</span> {swapColourNames(dz.extra[descriptionColumn.header], dz.colours[0].extra, cz.extra)}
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
            </div>
          )
        })}
      </div>

      <button className="btn-secondary mt-4" onClick={() => setDesigns((ds) => [...ds, blankDesign()])}><Plus className="h-4 w-4" /> Add another design</button>

      {ready && (gaps.defaults.length > 0 || gapGroups.length > 0) && (
        <div className="mt-5 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {gaps.defaults.length > 0 && (
            <div>
              <p className="font-semibold">Check these match the {category.name} fabric</p>
              <p>
                {category.name} has no value of its own for {gaps.defaults.map((g) => `${g.field} (using ${g.value})`).join(', ')}.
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
                {gapGroups.map(([where, fields]) => (
                  <li key={where}>
                    • <b>{where === 'category' ? `${category.name} category` : where === 'every listing' ? 'Same for every listing' : /^designs? /.test(where) ? where.charAt(0).toUpperCase() + where.slice(1) : where}</b>: {fields.join(', ')}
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
            {ready ? <>Save checks every SKU and photo against <b>all your accounts</b> and each other. If all is clear, you get one {marketplace} file per account{chosen.length > 1 ? ' (in one zip)' : ''}.</> : 'Choose the platform, account(s) and category above.'}
          </p>
          <button className="btn-primary" onClick={save} disabled={saving || !ready}>
            {saving ? <Spinner className="h-4 w-4 text-white" /> : <CheckCircle2 className="h-4 w-4" />} {saving ? 'Checking…' : 'Save & download'}
          </button>
        </div>
      </div>

      {batches.length > 0 && (
        <div className="mt-10">
          <h2 className="mb-3 font-semibold text-slate-900">Catalogues made here</h2>
          <div className="card divide-y divide-slate-100">
            {batches.map((b) => (
              <div key={b.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800">{b.batchCode} · <MarketplaceTag marketplace={b.marketplace} short /> {b.account.label} · {b.category.name}</p>
                  <p className="truncate text-xs text-slate-500">{b.rows.length} saree{b.rows.length === 1 ? '' : 's'}: {b.rows.map((r) => r.sku).join(', ')} · {new Date(b.createdAt).toLocaleString()}</p>
                  {b.downloadName && b.downloadName !== b.fileName && (
                    <p className="truncate text-xs text-slate-500">Downloads as <span className="font-medium">{b.downloadName}</span>. Upload it to Flipkart under this exact name.</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <a className="btn-secondary px-2.5" href={builderApi.batchFileUrl(b.id)}><Download className="h-4 w-4" /> File</a>
                  <button className="btn-ghost px-2 text-red-600 hover:bg-red-50" onClick={() => setRemoving(b)} aria-label={`Delete ${b.batchCode}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog open={clearing} onClose={() => setClearing(false)} danger title="Clear the form?" confirmLabel="Clear form"
        onConfirm={() => { setDesigns(() => [blankDesign()]); setClearing(false); toast('Form cleared.') }}
        message="This removes every design, colour, name, description and photo typed below, so you can start fresh. Your platform, account and category stay chosen. Files already made are not touched." />

      <ConfirmDialog open={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={removeBatch} danger title="Delete this catalogue?" confirmLabel="Delete"
        message={`Only do this if ${removing?.batchCode} was NOT uploaded (for example the marketplace rejected the file). Its SKUs become free to use again.`} />

      <FeeSettingsModal open={feesOpen} fees={fees} onClose={() => setFeesOpen(false)} onSave={saveFees} />
    </div>
  )
}
