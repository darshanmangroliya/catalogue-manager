import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, CheckCircle2, Download, ImagePlus, Link2, Plus, Trash2, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import FieldInput from '../components/FieldInput.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { builderApi, photoHostingApi, templatesApi } from '../api/templates.js'
import { sareeCategoriesApi } from '../api/sareeCategories.js'

const DRAFT_KEY = 'cm:new-catalogue-draft'
const blankRow = () => ({ key: Math.random().toString(36).slice(2), sku: '', productName: '', price: '', mrp: '', images: [], extra: {} })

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
  // Several accounts of one platform can be chosen; each gets its own list of sarees.
  const [accountIds, setAccountIds] = useState(Array.isArray(draft.accountIds) ? draft.accountIds : [])
  const [rowsBy, setRowsBy] = useState(draft.rowsBy && typeof draft.rowsBy === 'object' ? draft.rowsBy : {})
  const [categoryId, setCategoryId] = useState(draft.categoryId || '')
  const [templateId, setTemplateId] = useState(draft.templateId || '')
  const [result, setResult] = useState(null) // { problems, duplicates } after a blocked save, by section and row
  const [saving, setSaving] = useState(false)
  const [uploadingRow, setUploadingRow] = useState(null) // "accountId:index"
  const [removing, setRemoving] = useState(null)

  const loadBatches = useCallback(() => builderApi.batches().then(setBatches).catch(() => {}), [])
  useEffect(() => {
    Promise.all([templatesApi.list(), sareeCategoriesApi.list(), photoHostingApi.get().catch(() => null)])
      .then(([t, c, p]) => { setTemplates(t); setCategories(c); setPhotoHosting(p) })
      .catch((err) => toast(apiError(err).message, 'error', 'Could not load'))
      .finally(() => setLoaded(true))
    loadBatches()
  }, [toast, loadBatches])

  // Keep the work in progress in this browser, so a refresh doesn't lose it.
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ marketplace, accountIds, categoryId, templateId, rowsBy }))
  }, [marketplace, accountIds, categoryId, templateId, rowsBy])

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
  // Every chosen account has at least one saree block.
  useEffect(() => {
    const missing = accountIds.filter((id) => !rowsBy[id]?.length)
    if (missing.length) setRowsBy((r) => ({ ...r, ...Object.fromEntries(missing.map((id) => [id, [blankRow()]])) }))
  }, [accountIds, rowsBy])

  const template = templates.find((t) => t.id === templateId)
  const category = categories.find((c) => c.id === categoryId)
  const imageSlots = template ? template.columns.filter((c) => c.rowField?.startsWith('image')).length : 4
  const extraColumns = template ? template.columns.filter((c) => c.source === 'row' && !c.rowField && !c.hidden) : []

  const toggleAccount = (id) => {
    setAccountIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
    setResult(null)
  }

  // What's still missing in the saved setup for this template, the chosen accounts and the category.
  const setupGaps = useMemo(() => {
    if (!template) return []
    const categoryValues = category?.presets.find((p) => p.template === template.id)?.values || {}
    const gaps = template.columns.filter((c) => c.required && !c.hidden && (
      (c.source === 'fixed' && !c.fixedValue) || (c.source === 'category' && category && !categoryValues[c.header])
    )).map((c) => c.header)
    for (const a of chosen) {
      for (const c of template.columns) {
        if (c.required && c.source === 'account' && !(a.listingDefaults || {})[c.header]) gaps.push(`${c.header} (${a.label})`)
      }
    }
    return gaps
  }, [template, chosen, category])

  const rowsOf = (aid) => rowsBy[aid] || []
  const setRows = (aid, fn) => { setRowsBy((r) => ({ ...r, [aid]: fn(r[aid] || []) })); setResult(null) }
  const setRow = (aid, i, patch) => setRows(aid, (rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const setExtra = (aid, i, header, v) => setRows(aid, (rs) => rs.map((r, j) => (j === i ? { ...r, extra: { ...r.extra, [header]: v } } : r)))

  const fileInputs = useRef({})
  const addPhotos = async (aid, i, files) => {
    const room = imageSlots - rowsOf(aid)[i].images.length
    const list = [...files].slice(0, room)
    if (!list.length) return toast(`This platform takes up to ${imageSlots} photos per saree.`, 'info')
    setUploadingRow(`${aid}:${i}`)
    try {
      const imgs = await builderApi.uploadImages(list)
      setRows(aid, (rs) => rs.map((r, j) => (j === i ? { ...r, images: [...r.images, ...imgs.map((x) => x.url)].slice(0, imageSlots) } : r)))
    } catch (err) {
      toast(apiError(err).message, 'error', 'Photo not added')
    } finally {
      setUploadingRow(null)
    }
  }
  const pasteLink = (aid, i) => {
    const url = window.prompt('Paste the image link (it must start with https://)')
    if (!url) return
    if (!/^https?:\/\/\S+$/.test(url.trim())) return toast('That is not a web link.', 'error')
    setRow(aid, i, { images: [...rowsOf(aid)[i].images, url.trim()].slice(0, imageSlots) })
  }

  const issuesFor = (si, i) => [
    ...(result?.duplicates || []).filter((d) => d.section === si && d.row === i).map((d) => ({ dup: true, message: d.message })),
    ...(result?.problems || []).filter((p) => p.section === si && p.row === i).map((p) => ({ dup: false, message: p.message })),
  ]
  const sectionIssues = (si) => (result?.duplicates || []).concat(result?.problems || []).filter((x) => x.section === si && x.row === undefined)

  const ready = template && chosen.length > 0 && category
  const totalSarees = chosen.reduce((n, a) => n + rowsOf(a.id).length, 0)
  const save = async () => {
    if (!ready) return toast('Choose the platform, at least one seller account and the saree category first.', 'error')
    setSaving(true)
    setResult(null)
    try {
      const made = await builderApi.generateAll({
        templateId, categoryId,
        sections: chosen.map((a) => ({
          accountId: a.id,
          rows: rowsOf(a.id).map(({ sku, productName, price, mrp, images, extra }) => ({ sku, productName, price, mrp, images, extra })),
        })),
      })
      toast(`${made.length} file${made.length === 1 ? '' : 's'} ready: ${made.map((b) => `${b.account.label} (${b.rows.length})`).join(', ')}. Downloading…`, 'success', 'All clear')
      download(made.length === 1 ? builderApi.batchFileUrl(made[0].id) : builderApi.zipUrl(made.map((b) => b.id)))
      setRowsBy({})
      loadBatches()
    } catch (err) {
      const data = err.response?.data
      if (err.response?.status === 409 && (data?.duplicates || data?.problems)) {
        setResult({ problems: data.problems || [], duplicates: data.duplicates || [] })
        toast(data.error.message, 'error', 'Nothing was made')
      } else {
        const { message, fields } = apiError(err)
        // Field errors from the form check look like "sections.1.rows.2.price".
        const rowErrors = Object.entries(fields || {}).map(([k, v]) => [/^sections\.(\d+)\.rows\.(\d+)/.exec(k), v]).filter(([m]) => m)
        if (rowErrors.length) setResult({ problems: rowErrors.map(([m, v]) => ({ section: Number(m[1]), row: Number(m[2]), message: v })), duplicates: [] })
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
        <h2 className="font-semibold text-slate-900">4. Sarees <span className="font-normal text-slate-500">({totalSarees})</span></h2>
        {template && <span className="text-xs text-slate-500">Up to {template.maxRows} per file</span>}
      </div>

      {blocked && (
        <div className="mb-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Nothing was made for any account.</p>
            <p>{result.duplicates.length ? `${result.duplicates.length} SKU or photo clash${result.duplicates.length === 1 ? '' : 'es'} found across your accounts. ` : ''}Fix the sarees marked in red below and press Save again.</p>
          </div>
        </div>
      )}

      {chosen.length === 0 && <div className="card p-6 text-center text-sm text-slate-500">Choose at least one seller account above.</div>}

      {chosen.map((acc, si) => {
        const aid = acc.id
        const rows = rowsOf(aid)
        const sectionHasIssues = rows.some((_, i) => issuesFor(si, i).length) || sectionIssues(si).length
        return (
      <section key={aid} className={`mb-8 rounded-2xl border p-4 ${sectionHasIssues ? 'border-red-300 bg-red-50/30' : 'border-slate-200 bg-slate-50/60'}`}>
      <div className="mb-3 flex items-center gap-2">
        <MarketplaceTag marketplace={acc.marketplace} />
        <h3 className="font-semibold text-slate-900">{acc.storeName}</h3>
        <span className="text-sm text-slate-500">· {rows.length} saree{rows.length === 1 ? '' : 's'} · its own file</span>
      </div>
      <div className="space-y-4">
        {rows.map((r, i) => {
          const issues = issuesFor(si, i)
          return (
            <div key={r.key} className={`card p-4 ${issues.length ? 'border-red-300 ring-1 ring-red-200' : ''}`}>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-700">Saree {i + 1}</p>
                {rows.length > 1 && (
                  <button className="btn-ghost px-2 text-slate-400 hover:text-red-600" onClick={() => setRows(aid, (rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove saree ${i + 1}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><label className="label">SKU</label><input className="input" value={r.sku} onChange={(e) => setRow(aid, i, { sku: e.target.value })} placeholder="e.g. NEW MORLO - BLUE 004" /></div>
                <div className="lg:col-span-3"><label className="label">Product name</label><input className="input" value={r.productName} onChange={(e) => setRow(aid, i, { productName: e.target.value })} placeholder="e.g. Royal Peacock Motif & Floral Border Saree" /></div>
                <div><label className="label">Selling price (₹)</label><input className="input" inputMode="decimal" value={r.price} onChange={(e) => setRow(aid, i, { price: e.target.value })} /></div>
                <div><label className="label">MRP (₹)</label><input className="input" inputMode="decimal" value={r.mrp} onChange={(e) => setRow(aid, i, { mrp: e.target.value })} /></div>
                {extraColumns.map((c) => (
                  <div key={c.header}><label className="label">{c.hasFormula ? `${c.header} (₹)` : c.header}{c.required && <span className="text-red-500"> *</span>}</label>
                    {c.hasFormula ? (
                      // Typed per saree; left empty, the template works it out (Meesho: selling price - 28).
                      <input className="input" inputMode="decimal" value={r.extra[c.header] || ''}
                        placeholder={Number(r.price) > 28 ? `Auto: ${Number(r.price) - 28}` : 'Auto'}
                        onChange={(e) => { setExtra(aid, i, c.header, e.target.value); setResult(null) }} />
                    ) : (
                      <FieldInput compact column={c} value={r.extra[c.header]} onChange={(v) => { setExtra(aid, i, c.header, v); setResult(null) }} />
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <p className="label">Photos <span className="font-normal text-slate-400">({r.images.length}/{imageSlots}, the first is the front photo)</span></p>
                <div className="flex flex-wrap items-center gap-2">
                  {r.images.map((url, k) => (
                    <div key={url + k} className="relative h-20 w-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      <img src={url} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.opacity = 0.2 }} />
                      <button className="absolute top-0.5 right-0.5 rounded-full bg-white/90 p-0.5 text-slate-600 shadow hover:text-red-600" onClick={() => setRow(aid, i, { images: r.images.filter((_, j) => j !== k) })} aria-label="Remove photo">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {r.images.length < imageSlots && (
                    <>
                      <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" ref={(el) => { fileInputs.current[r.key] = el }}
                        onChange={(e) => { addPhotos(aid, i, e.target.files); e.target.value = '' }} />
                      <button className="btn-secondary h-20" disabled={uploadingRow !== null || !photoHosting?.configured} onClick={() => fileInputs.current[r.key]?.click()}
                        title={photoHosting?.configured ? '' : 'Add your Cloudinary keys in Settings first'}>
                        {uploadingRow === `${aid}:${i}` ? <Spinner className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />} {uploadingRow === `${aid}:${i}` ? 'Uploading…' : 'Add photos'}
                      </button>
                      <button className="btn-ghost h-20 text-xs" onClick={() => pasteLink(aid, i)}><Link2 className="h-4 w-4" /> Paste link</button>
                    </>
                  )}
                </div>
              </div>
              {issues.length > 0 && (
                <ul className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {issues.map((x, k) => <li key={k}>{x.dup ? '⛔ ' : '• '}{x.message}</li>)}
                </ul>
              )}
            </div>
          )
        })}
      </div>

      <button className="btn-secondary mt-4" onClick={() => setRows(aid, (rs) => [...rs, blankRow()])}><Plus className="h-4 w-4" /> Add another saree for {acc.storeName}</button>
      </section>
        )
      })}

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

      <ConfirmDialog open={Boolean(removing)} onClose={() => setRemoving(null)} onConfirm={removeBatch} danger title="Delete this catalogue?" confirmLabel="Delete"
        message={`Only do this if ${removing?.batchCode} was NOT uploaded (for example the marketplace rejected the file). Its SKUs become free to use again.`} />
    </div>
  )
}
