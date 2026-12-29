import { useEffect, useMemo, useState } from 'react'
import { Check, Plus, RefreshCw, Trash2 } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import ConfirmDialog from './ui/ConfirmDialog.jsx'
import MeeshoWordSwaps from './MeeshoWordSwaps.jsx'
import { SelectCard } from './wizard/parts.jsx'
import { apiError } from '../api/client.js'
import { bestSellerTitlesApi } from '../api/templates.js'
import { designFields } from '../utils/platforms.js'
import { EXAMPLES, MAX_NAME, MAX_TITLES, PARTS, readStyle, replacedByStyle, stylePatch, textsAfter, writeInStyle } from '../utils/bestSellerStyle.js'

const listOf = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])
const Heading = ({ children, hint }) => <div className="mb-2"><h4 className="text-base font-semibold text-slate-900">{children}</h4>{hint && <p className="text-sm text-slate-500">{hint}</p>}</div>

/**
 * Best seller style for one design on New Catalogue: pick a listing that sells well, check this saree's details, and
 * get a title in the same order with a matching description. Nothing in the form changes until "Approve and insert".
 *   used: { marketplace: template }; withName: whether a template takes a product name; onUse(patch) fills the design.
 */
export default function BestSellerStyle({ design, label, used, category, withName, descriptionField, onUse, onClose }) {
  const kept = design.style || {}
  const [added, setAdded] = useState([]) // titles the seller added
  const [example, setExample] = useState(readStyle(kept.example) ? kept.example : EXAMPLES[0].title)
  const [edits, setEdits] = useState(kept.edits || {})
  const [body, setBody] = useState(kept.body || '')
  const [mine, setMine] = useState({}) // { title, description } typed over the written text
  const [newTitle, setNewTitle] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    let open = true
    bestSellerTitlesApi.get().then((t) => open && setAdded(t)).catch((err) => open && setError(`Your own titles could not be opened: ${apiError(err).message}`))
    return () => { open = false }
  }, [])

  // One box for both marketplaces, or Meesho's own when each has its own description.
  const boxes = useMemo(() => (descriptionField ? designFields([descriptionField], design) : []), [descriptionField, design])
  const headers = boxes[0]?.links.map((l) => l.column.header) || []
  const limits = {
    name: Object.values(used).flatMap((t) => t?.columns || []).find((c) => c.rowField === 'productName')?.maxLength || MAX_NAME,
    description: boxes[0]?.column.maxLength,
  }
  const result = writeInStyle({ example, used, category, design, edits, body, limits })
  const { parts, texts } = result
  const title = mine.title ?? texts[0].title
  const description = mine.description ?? texts[0].description
  const patch = { ...stylePatch({ design, texts, title, description, headers, withName }), style: { example, edits, body } }
  const after = textsAfter(design, patch, headers)
  const replaced = replacedByStyle(design, patch, headers)
  const many = design.colours.length > 1
  const noColour = design.colours.filter((_, i) => !texts[i].colour).length
  const tooLong = (withName && title.length > limits.name) || (limits.description && description.length > limits.description)
  const empty = (withName && !title.trim()) || (headers.length > 0 && !description.trim())
  const missing = PARTS.filter(([k]) => ['fabric', 'design', 'border'].includes(k) && !parts[k]).map(([, name]) => name.toLowerCase())

  const examples = [...EXAMPLES, ...added.filter(readStyle).map((t) => ({ title: t, own: true }))]
  if (!examples.some((e) => e.title === example)) examples.push({ title: example })

  const saveTitles = async (titles, then) => {
    setSaving(true)
    setError('')
    try {
      setAdded(await bestSellerTitlesApi.save(titles))
      then()
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setSaving(false)
    }
  }
  const add = () => {
    const t = newTitle.replace(/\s+/g, ' ').trim()
    if (!readStyle(t)) { setError('This title could not be read. Paste a full saree title that says “Saree” and at least two parts, such as fabric, design, border or blouse.'); return }
    const choose = () => { setExample(t); setNewTitle('') }
    if (examples.some((e) => e.title === t)) { choose(); return }
    if (added.length >= MAX_TITLES) { setError(`You can keep up to ${MAX_TITLES} titles. Remove one first.`); return }
    saveTitles([...added, t], choose)
  }
  const remove = (t) => saveTitles(added.filter((x) => x !== t), () => { if (example === t) setExample(EXAMPLES[0].title) })

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2">
      <p className="w-full min-w-0 text-sm text-slate-600 sm:w-auto sm:flex-1">{tooLong ? 'Shorten the text marked in red first.' : replaced.length ? `Replaces the ${listOf(replaced)} now in this design.` : 'Nothing in the form changes until you press Approve and insert.'}</p>
      <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
      <button type="button" className="btn-primary" disabled={Boolean(tooLong) || empty} onClick={() => (replaced.length ? setAsking(true) : onUse(patch))}><Check className="h-4 w-4" /> Approve and insert</button>
    </div>
  )
  const again = (key) => mine[key] !== undefined && (
    <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setMine((x) => ({ ...x, [key]: undefined }))}><RefreshCw className="h-3.5 w-3.5" /> Undo my changes</button>
  )
  const count = (n, limit) => <span className={`text-xs ${limit && n > limit ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{n}{limit ? ` of ${limit}` : ''} characters</span>

  return (
    <>
      <Modal open onClose={asking ? undefined : onClose} size="xl" title={`Best seller style: ${label}`} subtitle="Uses the order of a title that sells well, with this saree's own details. A good title helps buyers find the saree; it can't promise orders." footer={footer}>
        <div className="space-y-6">
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

          {withName && (
            <section aria-label="Listing to follow">
              <Heading hint="Only the order of its parts is used, not its words.">1. Pick a listing that sells well</Heading>
              <div className="grid gap-3 md:grid-cols-2">
                {examples.map((e) => (
                  <div key={e.title} className="flex flex-col">
                    <SelectCard selected={example === e.title} onClick={() => setExample(e.title)} title={e.name || 'Your title'} subtitle={e.title} label={`Follow ${e.name || e.title}`} className="flex-1" />
                    {e.own && <button type="button" className="btn-ghost mt-1 self-end px-2 py-1 text-xs" disabled={saving} aria-label={`Remove ${e.title}`} onClick={() => remove(e.title)}><Trash2 className="h-3.5 w-3.5" /> Remove</button>}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label className="min-w-0 flex-1 basis-72"><span className="label">Add another title that sells well</span>
                  <input className="input" value={newTitle} maxLength={300} placeholder="Paste the full title of your listing" onChange={(e) => setNewTitle(e.target.value)} /></label>
                <button type="button" className="btn-secondary" disabled={!newTitle.trim() || saving} onClick={add}><Plus className="h-4 w-4" /> Add title</button>
              </div>
            </section>
          )}

          <section aria-label="Saree details">
            <Heading hint="Filled from the form and the saree category. Correct what is wrong, and empty what this saree doesn't have. Changing them here does not change the form.">{withName ? '2. ' : ''}Check this saree's details</Heading>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PARTS.map(([key, name, hint]) => (
                <label key={key}><span className="label">{name}</span>
                  <input className="input" value={edits[key] ?? parts[key]} maxLength={60} placeholder={hint} onChange={(e) => setEdits((x) => ({ ...x, [key]: e.target.value }))} /></label>
              ))}
              <label><span className="label">Body colour, if not in Color</span>
                <input className="input" value={body} maxLength={30} placeholder="e.g. Cream" onChange={(e) => setBody(e.target.value)} /></label>
            </div>
            <p className="mt-2 text-xs text-slate-500">Body colour: for a cream saree whose <b>Color</b> is the border colour, type Cream. The title then says (Cream &amp; Green).</p>
            {missing.length > 0 && <p className="mt-2 text-sm text-amber-800">Not known yet: {listOf(missing)}. Type it if this saree has it.</p>}
            {noColour > 0 && <p className="mt-2 text-sm text-amber-800">{many ? `${noColour} of ${design.colours.length} colours have` : 'This saree has'} no Color picked in the form yet, so the title can't name it.</p>}
          </section>

          <section aria-label="New text">
            <Heading hint="You can edit it here.">{withName ? '3. ' : ''}Read the new text</Heading>
            <div className="space-y-4">
              {withName && (
                <div>
                  <label className="label" htmlFor="style-title">Title</label>
                  <input id="style-title" className={`input ${title.length > limits.name ? 'input-error' : ''}`} value={title} onChange={(e) => setMine((x) => ({ ...x, title: e.target.value }))} />
                  <div className="mt-1 flex flex-wrap items-center gap-3">{count(title.length, limits.name)}{title.length > 100 && title.length <= limits.name && <span className="text-xs text-slate-500">Meesho's app cuts long titles short in its list, so the most important words come first.</span>}{again('title')}</div>
                </div>
              )}
              {headers.length > 0 && (
                <div>
                  <label className="label" htmlFor="style-description">Description{boxes.length > 1 ? ` (${boxes[0].platforms[0]} only: this design has a separate one for each marketplace)` : ''}</label>
                  <textarea id="style-description" rows={6} className={`input ${limits.description && description.length > limits.description ? 'input-error' : ''}`} value={description} onChange={(e) => setMine((x) => ({ ...x, description: e.target.value }))} />
                  <div className="mt-1 flex flex-wrap items-center gap-3">{count(description.length, limits.description)}{again('description')}</div>
                </div>
              )}
              {withName && many && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm font-medium text-slate-900">Title of each colour</p>
                  <ol aria-label="Title of each colour" className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-600">{after.map((t, i) => <li key={design.colours[i].key || i}>{t.title}</li>)}</ol>
                </div>
              )}
              {used.Meesho && <MeeshoWordSwaps designs={[{ ...design, ...patch }]} />}
            </div>
          </section>
        </div>
      </Modal>
      <ConfirmDialog open={asking} onClose={() => setAsking(false)} title="Replace what is in the form?" confirmLabel="Replace and insert" onConfirm={() => onUse(patch)}
        message={`This design already has its own ${listOf(replaced)}. Inserting replaces it.`} />
    </>
  )
}
