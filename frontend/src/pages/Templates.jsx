import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileSpreadsheet, Pencil, Trash2, UploadCloud } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import MarketplaceTag from '../components/ui/MarketplaceTag.jsx'
import Select from '../components/ui/Select.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import FieldInput from '../components/FieldInput.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { templatesApi } from '../api/templates.js'
import { sareeCategoriesApi } from '../api/sareeCategories.js'

export const SOURCE_LABELS = {
  row: 'Typed for each saree',
  fixed: 'Same for every listing',
  account: 'Seller account details',
  category: 'Saree category details',
  formula: 'Calculated by the template',
  system: 'Filled by the marketplace',
}

const TABS = [
  ['fixed', 'Same for every listing'],
  ['account', 'Seller account details'],
  ['category', 'Category details'],
  ['all', 'All fields'],
]

function MissingBadge({ n }) {
  if (!n) return <span className="ml-1.5 rounded-full bg-green-100 px-1.5 text-xs text-green-700">✓</span>
  return <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{n}</span>
}

// Flipkart: Procurement SLA is in hours for "express" (1 or 2) and in days otherwise (instock: 1 or 2 days usual).
const PROC_TYPE = 'procurement type'
const PROC_SLA = /^procurement sla/i
const plural = (n, unit) => `${n} ${unit}${n === '1' ? '' : 's'}`
function slaColumn(c, values, columns) {
  if (!PROC_SLA.test(c.header)) return null
  const typeCol = columns.find((x) => x.header.toLowerCase() === PROC_TYPE)
  const express = String(values[typeCol?.header] ?? typeCol?.fixedValue ?? '').toLowerCase() === 'express'
  const unit = express ? 'hour' : 'day'
  const list = express ? ['1', '2'] : ['1', '2', '3', '4', '5', '6', '7', '10', '15', '20']
  return {
    unit,
    label: express ? 'Procurement SLA (hours, Express)' : 'Procurement SLA (days)',
    column: { ...c, options: list.map((n) => ({ value: n, label: plural(n, unit) })) },
  }
}

// Read-only until Edit is pressed.
function ValuesForm({ columns, values, onChange, emptyText, editing }) {
  if (!columns.length) return <p className="py-6 text-center text-sm text-slate-500">{emptyText}</p>
  const change = (c, x) => {
    const next = { ...values, [c.header]: x }
    // Switching Procurement type moves the SLA to the matching unit: Express 1 hour, In stock 2 days.
    if (c.header.toLowerCase() === PROC_TYPE) {
      const sla = columns.find((y) => PROC_SLA.test(y.header))
      if (sla) next[sla.header] = String(x).toLowerCase() === 'express' ? '1' : '2'
    }
    onChange(next)
  }
  return (
    <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
      {columns.map((c) => {
        const v = String(values[c.header] || '').trim()
        const sla = slaColumn(c, values, columns)
        return (
          <div key={c.header}>
            <label className="label">
              {sla ? sla.label : c.header}{' '}
              {c.required ? <span className="text-red-500">*</span>
                : c.recommended ? <span className="font-normal text-amber-600" title="Optional, but buyers filter by it">(recommended)</span>
                : <span className="font-normal text-slate-400">(optional)</span>}
            </label>
            {editing ? (
              <FieldInput column={sla ? sla.column : c} value={values[c.header]} onChange={(x) => change(c, x)}
                placeholder={c.emptyValue ? `Left empty: ${c.emptyValue}` : c.defaultValue ? `Left empty: ${c.defaultValue} (default)` : undefined} />
            ) : (
              <p className={`min-h-[38px] rounded-lg border border-transparent bg-slate-50 px-3 py-2 text-sm whitespace-pre-wrap ${v ? 'text-slate-800' : c.defaultValue ? 'text-amber-700' : c.required ? 'text-amber-700' : c.recommended ? 'text-amber-600' : 'text-slate-400'}`}>
                {(v && sla ? plural(v, sla.unit) : v) ||
                  (c.emptyValue ? `${c.emptyValue} (used when left empty)`
                    : c.defaultValue ? `${c.defaultValue} (default, check it matches this fabric)`
                    : c.required ? 'Not filled in yet'
                    : c.recommended ? 'Empty: buyers filter by this' : '—')}
              </p>
            )}
            {editing && c.fabric && <p className="mt-1 text-xs text-slate-500">Depends on the fabric, so set it for each category.</p>}
          </div>
        )
      })}
    </div>
  )
}

// Edit / Cancel / Save for one tab.
function EditBar({ editing, onEdit, onCancel, onSave, saving, saveLabel = 'Save', disabled }) {
  if (!editing) {
    return <button className="btn-secondary" onClick={onEdit} disabled={disabled}><Pencil className="h-4 w-4" /> Edit</button>
  }
  return (
    <div className="flex gap-2">
      <button className="btn-secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      <button className="btn-primary" onClick={onSave} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} {saveLabel}</button>
    </div>
  )
}

function TabHeader({ children, bar }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="text-sm text-slate-500">{children}</div>
      <div className="shrink-0">{bar}</div>
    </div>
  )
}

const missing = (columns, values) => columns.filter((c) => c.required && !c.defaultValue && !String(values[c.header] || '').trim()).length

export default function Templates() {
  const { accounts, reloadAccounts } = useApp()
  const toast = useToast()
  const fileRef = useRef(null)
  const accountFileRef = useRef(null)
  const [accountFiles, setAccountFiles] = useState([])
  const [accountUploading, setAccountUploading] = useState(false)
  const [templates, setTemplates] = useState(null)
  const [categories, setCategories] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [tab, setTab] = useState('fixed')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [fixedValues, setFixedValues] = useState({})
  const [accountValues, setAccountValues] = useState({})
  const [categoryValues, setCategoryValues] = useState({})
  const [editing, setEditing] = useState(false)
  const [resetKey, setResetKey] = useState(0) // bumping it reloads the forms from what's saved (Cancel)
  const [pendingSources, setPendingSources] = useState({})
  const [pendingHidden, setPendingHidden] = useState({})
  // Leaving a tab, account or category drops unsaved edits.
  const leaveEdit = () => { setEditing(false); setPendingSources({}); setPendingHidden({}); setResetKey((k) => k + 1) }

  const load = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([templatesApi.list(), sareeCategoriesApi.list()])
      setTemplates(t)
      setCategories(c)
      setSelectedId((id) => (t.some((x) => x.id === id) ? id : t[0]?.id || null))
    } catch (err) {
      toast(apiError(err).message, 'error', 'Could not load templates')
      setTemplates([])
    }
  }, [toast])
  useEffect(() => { load() }, [load])

  const template = templates?.find((t) => t.id === selectedId) || null
  const cols = useMemo(() => {
    const by = (s) => (template?.columns || []).filter((c) => c.source === s && !c.hidden)
    return { fixed: by('fixed'), account: by('account'), category: by('category'), row: by('row') }
  }, [template])
  const marketAccounts = accounts.filter((a) => a.marketplace === template?.marketplace)

  // Fill the forms from what's saved whenever the template, account or category changes.
  useEffect(() => {
    if (!template) return
    setFixedValues(Object.fromEntries(template.columns.filter((c) => c.source === 'fixed').map((c) => [c.header, c.fixedValue])))
  }, [template, resetKey])
  useEffect(() => {
    if (template && !marketAccounts.some((a) => a.id === accountId)) setAccountId(marketAccounts[0]?.id || '')
  }, [template, marketAccounts, accountId])
  useEffect(() => {
    if (!categoryId && categories[0]) setCategoryId(categories[0].id)
  }, [categories, categoryId])
  const account = marketAccounts.find((a) => a.id === accountId)
  const category = categories.find((c) => c.id === categoryId)
  useEffect(() => { setAccountValues({ ...(account?.listingDefaults || {}) }) }, [account, resetKey])
  useEffect(() => {
    setCategoryValues({ ...(category?.presets.find((p) => p.template === template?.id)?.values || {}) })
  }, [category, template, resetKey])

  const loadAccountFiles = useCallback(async () => {
    if (!template || template.marketplace !== 'Flipkart') return setAccountFiles([])
    try {
      setAccountFiles(await templatesApi.accountFiles(template.id))
    } catch {
      setAccountFiles([])
    }
  }, [template])
  useEffect(() => { loadAccountFiles() }, [loadAccountFiles])
  const ownFile = accountFiles.find((f) => f.accountId === accountId)

  const onAccountFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !template || !accountId) return
    setAccountUploading(true)
    try {
      const { fileName, newFields = [], missingFields = [] } = await templatesApi.uploadAccountFile(template.id, accountId, file)
      const notes = [
        newFields.length ? `Only in this copy (left empty unless New Catalogue asks): ${newFields.join(', ')}.` : '',
        missingFields.length ? `Not in this copy (skipped for this account): ${missingFields.join(', ')}.` : '',
      ].filter(Boolean).join(' ')
      toast(`${account?.storeName} now uses its own template file: ${fileName}. ${notes}`.trim())
      await loadAccountFiles()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Template file not added')
    } finally {
      setAccountUploading(false)
    }
  }
  const removeAccountFile = async () => {
    try {
      await templatesApi.removeAccountFile(template.id, accountId)
      toast(`${account?.storeName} uses the main template file again.`)
      await loadAccountFiles()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not changed')
    }
  }

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const { template: t, replaced } = await templatesApi.upload(file)
      toast(replaced ? `“${t.name}” replaced with the new file. Your saved values are kept.` : `“${t.name}” added with ${t.columns.length} fields.`)
      await load()
      setSelectedId(t.id)
      setTab('fixed')
    } catch (err) {
      toast(apiError(err).message, 'error', 'Template not added')
    } finally {
      setUploading(false)
    }
  }

  const run = async (fn, okMessage) => {
    setSaving(true)
    try {
      await fn()
      setEditing(false)
      setPendingSources({})
      setPendingHidden({})
      toast(okMessage)
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
    } finally {
      setSaving(false)
    }
  }

  const saveFixed = () =>
    run(async () => {
      const t = await templatesApi.update(template.id, { columns: cols.fixed.map((c) => ({ header: c.header, fixedValue: fixedValues[c.header] || '' })) })
      setTemplates((list) => list.map((x) => (x.id === t.id ? t : x)))
    }, 'Saved. These go on every listing made with this template.')

  const saveAccount = () =>
    run(async () => {
      await templatesApi.saveAccountValues(template.id, accountId, accountValues)
      await reloadAccounts()
    }, `Saved for ${account?.storeName}.`)

  const saveCategory = () =>
    run(async () => {
      const c = await templatesApi.saveCategoryValues(template.id, categoryId, categoryValues)
      setCategories((list) => list.map((x) => (x.id === c.id ? { ...x, ...c } : x)))
    }, `Saved for ${category?.name}.`)

  const saveSources = () =>
    run(async () => {
      const headers = new Set([...Object.keys(pendingSources), ...Object.keys(pendingHidden)])
      const columns = [...headers].map((header) => ({ header, ...(pendingSources[header] ? { source: pendingSources[header] } : {}), ...(header in pendingHidden ? { hidden: pendingHidden[header] } : {}) }))
      if (!columns.length) return
      const t = await templatesApi.update(template.id, { columns })
      setTemplates((list) => list.map((x) => (x.id === t.id ? t : x)))
    }, 'Saved where each field comes from.')

  const remove = async () => {
    setDeleting(true)
    try {
      await templatesApi.remove(template.id)
      toast(`“${template.name}” deleted.`)
      setConfirmDelete(false)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  const uploadButton = (
    <button className="btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
      {uploading ? <Spinner className="h-4 w-4 text-white" /> : <UploadCloud className="h-4 w-4" />}
      {uploading ? 'Reading the file…' : 'Upload template'}
    </button>
  )

  return (
    <div>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
      <PageHeader
        title="Platform Templates"
        subtitle="Upload each platform's bulk-listing template once, and fill in the details that never change."
        actions={uploadButton}
      />

      {templates === null ? (
        <div className="card flex justify-center p-10"><Spinner /></div>
      ) : templates.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={FileSpreadsheet}
            title="No templates yet"
            message="Meesho: in the Supplier Panel, open Catalog Uploads → Bulk Upload, choose Sarees and download the Excel template. Flipkart: in Seller Hub, open Listings → Add in bulk, choose Sarees and your brand, and download the template (its .xls file is fine as it is). Then upload the file here."
            action={uploadButton}
          />
        </div>
      ) : (
        <>
          {templates.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {templates.map((t) => (
                <button key={t.id} onClick={() => { setSelectedId(t.id); leaveEdit() }}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${t.id === selectedId ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-600' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                  {t.marketplace} · {t.name}
                </button>
              ))}
            </div>
          )}

          {template && (
            <div className="card">
              <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <MarketplaceTag marketplace={template.marketplace} />
                    <h2 className="text-base font-semibold text-slate-900">{template.name}</h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {template.categoryPath && <>{template.categoryPath} · </>}{template.fileName} · up to {template.maxRows} sarees per file
                  </p>
                </div>
                <div className="flex gap-2">
                  <a className="btn-secondary" href={templatesApi.fileUrl(template.id)}><Download className="h-4 w-4" /> Original file</a>
                  <button className="btn-ghost text-red-600 hover:bg-red-50" onClick={() => setConfirmDelete(true)} aria-label="Delete template"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>

              <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3">
                {TABS.map(([k, label]) => (
                  <button key={k} onClick={() => { setTab(k); leaveEdit() }}
                    className={`-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
                    {label}
                    {k === 'fixed' && <MissingBadge n={missing(cols.fixed, fixedValues)} />}
                    {k === 'account' && account && <MissingBadge n={missing(cols.account, accountValues)} />}
                    {k === 'category' && category && <MissingBadge n={missing(cols.category, categoryValues)} />}
                  </button>
                ))}
              </div>

              <div className="p-5">
                {tab === 'fixed' && (
                  <>
                    <TabHeader bar={<EditBar editing={editing} onEdit={() => setEditing(true)} onCancel={leaveEdit} onSave={saveFixed} saving={saving} disabled={!cols.fixed.length} />}>
                      These are the same on every listing, whichever account or category you pick.
                    </TabHeader>
                    {template.marketplace === 'Flipkart' && (
                      <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        Looking for <b>Brand</b>? It can differ by account, so it's under{' '}
                        <button type="button" className="font-medium underline" onClick={() => { setTab('account'); leaveEdit() }}>Seller account details</button>.
                      </p>
                    )}
                    <ValuesForm editing={editing} columns={cols.fixed} values={fixedValues} onChange={setFixedValues} emptyText="No fields are set to “same for every listing”." />
                  </>
                )}

                {tab === 'account' && (
                  marketAccounts.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">Add your {template.marketplace} accounts in Seller Accounts first.</p>
                  ) : (
                    <>
                      <div className="mb-4 flex flex-wrap gap-2">
                        {marketAccounts.map((a) => (
                          <button key={a.id} onClick={() => { setAccountId(a.id); leaveEdit() }}
                            className={`rounded-lg border px-3 py-1.5 text-sm ${a.id === accountId ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                            {a.storeName}
                          </button>
                        ))}
                      </div>
                      <TabHeader bar={<EditBar editing={editing} onEdit={() => setEditing(true)} onCancel={leaveEdit} onSave={saveAccount} saving={saving} disabled={!accountId || !cols.account.length} />}>
                        Details for <b>{account?.storeName}</b>. They're used for every category on this account.
                      </TabHeader>
                      {template.marketplace === 'Flipkart' && accountId && (
                        <div className="mb-3 flex flex-col gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm sm:flex-row sm:items-center">
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-800">Template file for {account?.storeName}</p>
                            <p className="truncate text-xs text-slate-500">
                              {ownFile ? <>Its own copy: <span className="font-medium">{ownFile.fileName}</span></> : <>Uses the main file: {template.fileName}</>}
                              {' '}· Flipkart puts each account's seller ID in the template's name, so upload the copy you downloaded while signed in to this account.
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <input ref={accountFileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onAccountFile} />
                            <button type="button" className="btn-secondary" onClick={() => accountFileRef.current?.click()} disabled={accountUploading}>
                              {accountUploading ? <Spinner className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />} {ownFile ? 'Replace' : 'Upload'} this account's template
                            </button>
                            {ownFile && <button type="button" className="btn-ghost text-slate-600" onClick={removeAccountFile}>Use main file</button>}
                          </div>
                        </div>
                      )}
                      {template.marketplace === 'Flipkart' && (
                        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          <b>Brand</b> must be one Flipkart has approved for this account for sarees, spelled exactly the same
                          (Seller Hub → Listings → Add listings in bulk shows your approvals). Don't use “Generic” unless Flipkart approved it for you.
                        </p>
                      )}
                      <ValuesForm editing={editing} columns={cols.account} values={accountValues} onChange={setAccountValues} emptyText="No fields are set to “seller account details”." />
                    </>
                  )
                )}

                {tab === 'category' && (
                  <>
                    <div className="mb-4 flex flex-wrap gap-2">
                      {categories.map((c) => (
                        <button key={c.id} onClick={() => { setCategoryId(c.id); leaveEdit() }}
                          className={`rounded-lg border px-3 py-1.5 text-sm ${c.id === categoryId ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                          {c.name}
                        </button>
                      ))}
                    </div>
                    {category?.details?.length > 0 && (
                      <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        Your notes for {category.name}: {category.details.map((d) => `${d.label}: ${d.value || '—'}`).join(' · ')}
                      </p>
                    )}
                    <TabHeader bar={<EditBar editing={editing} onEdit={() => setEditing(true)} onCancel={leaveEdit} onSave={saveCategory} saving={saving} disabled={!categoryId || !cols.category.length} />}>
                      Details for <b>{category?.name}</b> sarees on {template.marketplace}, the same for all your {template.marketplace} accounts.
                    </TabHeader>
                    {cols.category.some((c) => c.fabric) && (
                      <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        <b>{cols.category.filter((c) => c.fabric).map((c) => c.header).join(', ')}</b> depend on the fabric, so set them here for each category.
                        A cotton, silk or art silk saree usually has a different HSN and weight (check the HSN on your supplier's invoice).
                        Left empty, the default shown is used. Fields marked <span className="font-medium">(recommended)</span> are optional, but buyers filter by them.
                      </p>
                    )}
                    <ValuesForm editing={editing} columns={cols.category} values={categoryValues} onChange={setCategoryValues} emptyText="No fields are set to “category details”." />
                  </>
                )}

                {tab === 'all' && (
                  <>
                    <TabHeader bar={<EditBar editing={editing} onEdit={() => setEditing(true)} onCancel={leaveEdit} onSave={saveSources} saving={saving} />}>
                      Every field in the {template.marketplace} file and where its value comes from. Press Edit to change a field to be typed for each saree, or saved once.
                    </TabHeader>
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead><tr className="border-b border-slate-200"><th className="th">Field</th><th className="th">Required</th><th className="th w-72">Comes from</th></tr></thead>
                        <tbody>
                          {template.columns.map((c) => (
                            <tr key={c.header} className="border-b border-slate-100">
                              <td className="td font-medium">{c.header}{c.options.length > 0 && <span className="ml-2 text-xs font-normal text-slate-400">{c.options.length} choices</span>}</td>
                              <td className="td">{c.required ? 'Yes' : <span className="text-slate-400">No</span>}</td>
                              <td className="td">
                                {(pendingHidden[c.header] ?? c.hidden) ? (
                                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                                    <span>Hidden · always “{c.fixedValue}”</span>
                                    {editing && <button className="text-xs font-medium text-indigo-700 hover:underline" onClick={() => setPendingHidden((p) => ({ ...p, [c.header]: false }))}>Show in forms</button>}
                                  </div>
                                ) : ['formula', 'system'].includes(c.source) || c.rowField || !editing ? (
                                  <span className={`text-sm ${pendingSources[c.header] ? 'font-medium text-indigo-700' : 'text-slate-500'}`}>
                                    {c.rowField ? `${SOURCE_LABELS.row} (always)` : SOURCE_LABELS[pendingSources[c.header] || c.source]}
                                  </span>
                                ) : (
                                  <Select value={pendingSources[c.header] || c.source} onChange={(v) => v && setPendingSources((p) => ({ ...p, [c.header]: v }))}
                                    options={['row', 'fixed', 'account', 'category'].map((s) => ({ value: s, label: SOURCE_LABELS[s] }))} />
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={remove} loading={deleting} danger
        title="Delete this template?" confirmLabel="Delete"
        message={`“${template?.name}” and the values saved for it will be removed. You can upload it again later.`} />
    </div>
  )
}
