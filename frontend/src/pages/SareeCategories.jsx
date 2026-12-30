import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Tags, Trash2, X } from 'lucide-react'
import PageHeader from '../components/ui/PageHeader.jsx'
import Modal from '../components/ui/Modal.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import SkeletonRows from '../components/ui/SkeletonRows.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import Toggle from '../components/ui/Toggle.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { sareeCategoriesApi } from '../api/sareeCategories.js'

// Details most saree categories share. Clicking one adds it to the form so it doesn't have to be typed.
const SUGGESTED_DETAILS = [
  'Fabric', 'Saree length', 'Blouse piece', 'Blouse length', 'Blouse fabric', 'Pattern', 'Work / Design',
  'Occasion', 'Wash care', 'Net weight (g)', 'Package length (cm)', 'Package width (cm)', 'Package height (cm)',
  'HSN code', 'GST %', 'Country of origin',
]

const blank = { name: '', description: '', active: true, details: [] }

function CategoryForm({ open, initial, onClose, onSave, saving }) {
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (open) {
      setForm(initial ? { ...blank, ...initial, details: initial.details.map((d) => ({ ...d })) } : blank)
      setErrors({})
    }
  }, [open, initial])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const setDetail = (i, k, v) => setForm((f) => ({ ...f, details: f.details.map((d, j) => (j === i ? { ...d, [k]: v } : d)) }))
  const addDetail = (label = '') => setForm((f) => ({ ...f, details: [...f.details, { label, value: '' }] }))
  const removeDetail = (i) => setForm((f) => ({ ...f, details: f.details.filter((_, j) => j !== i) }))
  const used = new Set(form.details.map((d) => d.label.trim().toLowerCase()))

  const submit = async (e) => {
    e.preventDefault()
    const details = form.details.filter((d) => d.label.trim() || d.value.trim())
    try {
      await onSave({ name: form.name, description: form.description, active: form.active, details })
    } catch (err) {
      setErrors(apiError(err).fields || {})
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? undefined : onClose}
      size="lg"
      title={initial ? `Edit “${initial.name}”` : 'Add a saree category'}
      subtitle="Fill in the details that stay the same for every saree in this category."
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn-primary" form="category-form" type="submit" disabled={saving}>
            {saving && <Spinner className="h-4 w-4 text-white" />}
            {initial ? 'Save changes' : 'Add category'}
          </button>
        </>
      }
    >
      <form id="category-form" onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="cat-name">Category name</label>
          <input id="cat-name" className={`input ${errors.name ? 'input-error' : ''}`} value={form.name}
            onChange={(e) => set('name', e.target.value)} placeholder="e.g. Jamdani" autoFocus />
          {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
        </div>
        <div>
          <label className="label" htmlFor="cat-desc">Description <span className="font-normal text-slate-400">(optional)</span></label>
          <textarea id="cat-desc" rows={2} className="input" value={form.description}
            onChange={(e) => set('description', e.target.value)} placeholder="Anything to remember about this category" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
          <div>
            <p className="text-sm font-medium text-slate-700">Show in new catalogues</p>
            <p className="text-xs text-slate-500">Turn off to hide a category you no longer use, without deleting it.</p>
          </div>
          <Toggle label="Category is in use" checked={form.active} onChange={(v) => set('active', v)} />
        </div>

        <div>
          <p className="label">Common details</p>
          {errors.details && <p className="mb-2 text-xs text-red-600">{errors.details}</p>}
          {form.details.length === 0 && (
            <p className="mb-2 text-sm text-slate-500">No details yet. Add your own or pick from the suggestions below.</p>
          )}
          <div className="space-y-2">
            {form.details.map((d, i) => (
              <div key={i} className="flex gap-2">
                <input className={`input w-2/5 ${errors[`details.${i}.label`] ? 'input-error' : ''}`} value={d.label}
                  onChange={(e) => setDetail(i, 'label', e.target.value)} placeholder="Detail, e.g. Fabric" aria-label="Detail name" />
                <input className="input flex-1" value={d.value} onChange={(e) => setDetail(i, 'value', e.target.value)}
                  placeholder="Value, e.g. Cotton" aria-label="Detail value" />
                <button type="button" className="btn-ghost px-2" onClick={() => removeDetail(i)} aria-label="Remove detail">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="btn-ghost mt-2 px-2 text-indigo-600" onClick={() => addDetail()}>
            <Plus className="h-4 w-4" /> Add a detail
          </button>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SUGGESTED_DETAILS.filter((s) => !used.has(s.toLowerCase())).map((s) => (
              <button key={s} type="button" onClick={() => addDetail(s)}
                className="rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:border-indigo-300 hover:text-indigo-700">
                + {s}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default function SareeCategories() {
  const toast = useToast()
  const [categories, setCategories] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [editing, setEditing] = useState(undefined) // undefined = closed, null = new, object = edit
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const load = useCallback(() => {
    setLoadError(null)
    sareeCategoriesApi.list().then(setCategories).catch((err) => setLoadError(apiError(err).message))
  }, [])
  useEffect(load, [load])

  const save = async (data) => {
    setSaving(true)
    try {
      if (editing) {
        const c = await sareeCategoriesApi.update(editing.id, data)
        toast(`“${c.name}” saved.`)
      } else {
        const c = await sareeCategoriesApi.create(data)
        toast(`“${c.name}” added.`)
      }
      setEditing(undefined)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
      throw err
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (cat, active) => {
    setCategories((list) => list.map((c) => (c.id === cat.id ? { ...c, active } : c)))
    try {
      await sareeCategoriesApi.update(cat.id, { active })
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
      load()
    }
  }

  const confirmDelete = async () => {
    setDeleteBusy(true)
    try {
      await sareeCategoriesApi.remove(deleting.id)
      toast(`“${deleting.name}” deleted.`)
      setDeleting(null)
      load()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not deleted')
      setDeleting(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Saree Categories"
        subtitle="Set up each category once. Its details are filled in for you whenever you create a catalogue in it."
        actions={<button className="btn-primary" onClick={() => setEditing(null)}><Plus className="h-4 w-4" /> Add category</button>}
      />

      <div className="card overflow-hidden">
        {loadError ? (
          <EmptyState title="Couldn't load categories" message={loadError}
            action={<button className="btn-secondary" onClick={load}>Try again</button>} />
        ) : !categories ? (
          <table className="w-full"><tbody><SkeletonRows rows={3} cols={4} /></tbody></table>
        ) : categories.length === 0 ? (
          <EmptyState icon={Tags} title="No categories yet" message="Add your first saree category to get started."
            action={<button className="btn-primary" onClick={() => setEditing(null)}><Plus className="h-4 w-4" /> Add category</button>} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {categories.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className={`font-medium ${c.active ? 'text-slate-900' : 'text-slate-400'}`}>{c.name}</p>
                    {!c.active && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Hidden</span>}
                  </div>
                  {c.description && <p className="mt-0.5 text-sm text-slate-500">{c.description}</p>}
                  <p className="mt-1 text-xs text-slate-500">
                    {c.details.length === 0
                      ? 'No common details yet'
                      : c.details.slice(0, 4).map((d) => `${d.label}: ${d.value || '—'}`).join(' · ') + (c.details.length > 4 ? ` · +${c.details.length - 4} more` : '')}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{c.productCount} saree{c.productCount === 1 ? '' : 's'}</span>
                  <Toggle label={`${c.name} is in use`} checked={c.active} onChange={(v) => toggleActive(c, v)} />
                  <button className="btn-secondary px-2.5" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                    <Pencil className="h-4 w-4" /> Edit
                  </button>
                  <button className="btn-ghost px-2 text-red-600 hover:bg-red-50" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <CategoryForm open={editing !== undefined} initial={editing || null} onClose={() => setEditing(undefined)} onSave={save} saving={saving} />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={deleteBusy}
        danger
        title="Delete this category?"
        confirmLabel="Delete"
        message={
          deleting?.productCount
            ? `“${deleting.name}” is used by ${deleting.productCount} saree(s), so it can't be deleted. Turn it off instead to hide it.`
            : `“${deleting?.name}” and its saved details will be removed. This can't be undone.`
        }
      />
    </div>
  )
}
