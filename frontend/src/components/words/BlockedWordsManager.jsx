import { useCallback, useEffect, useRef, useState } from 'react'
import { Ban, Download, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { CLASSIFICATIONS, MARKETPLACES, VERIFICATIONS } from '../../../../shared/wordCheck.js'
import { apiError } from '../../api/client.js'
import { sareeCategoriesApi } from '../../api/sareeCategories.js'
import { wordRulesApi } from '../../api/wordRules.js'
import { useToast } from '../../context/ToastContext.jsx'
import ConfirmDialog from '../ui/ConfirmDialog.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Pagination from '../ui/Pagination.jsx'
import Select from '../ui/Select.jsx'
import Spinner from '../ui/Spinner.jsx'
import Toggle from '../ui/Toggle.jsx'
import { SeverityBadge } from './WordIssue.jsx'
import WordRuleModal, { SEVERITY_OPTIONS, optionsOf } from './WordRuleModal.jsx'

const LIMIT = 20
const NO_FILTER = { q: '', marketplace: '', severity: '', classification: '', active: '' }
const byWord = (a, b) => a.word.localeCompare(b.word) || a.marketplace.localeCompare(b.marketplace)
const matches = (r, f) => {
  const q = f.q.trim().toLowerCase()
  return ['marketplace', 'severity', 'classification'].every((k) => !f[k] || r[k] === f[k]) && (!f.active || r.isActive === (f.active === 'yes'))
    && (!q || [r.word, r.reason, ...r.variants, ...r.alternatives].some((t) => t.toLowerCase().includes(q)))
}

// Settings → Listing words: the blocked words of both marketplaces. New Catalogue uses a change at once.
export default function BlockedWordsManager() {
  const toast = useToast()
  const [rules, setRules] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [categories, setCategories] = useState([])
  const [filter, setFilter] = useState(NO_FILTER)
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(null) // { rule } or { rule: null } to add
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState('')
  const [imported, setImported] = useState(null)
  const fileInput = useRef(null)

  const load = useCallback(() => wordRulesApi.list().then((r) => { setRules(r); setLoadError('') }).catch((err) => setLoadError(apiError(err).message)), [])
  useEffect(() => {
    load()
    sareeCategoriesApi.list().then((c) => setCategories(c.map((x) => x.name))).catch(() => {}) // only names to choose from
  }, [load])

  const pick = (k) => (v) => { setFilter((f) => ({ ...f, [k]: v?.target ? v.target.value : v })); setPage(1) }
  const put = (saved) => setRules((rs) => [...rs.filter((r) => !saved.some((s) => s.id === r.id)), ...saved].sort(byWord))
  const run = async (key, fn) => {
    setBusy(key)
    try { await fn() } catch (err) { toast(apiError(err).message, 'error', 'Not saved') } finally { setBusy('') }
  }
  const toggle = (r) => run(r.id, async () => put([await wordRulesApi.setActive(r.id, !r.isActive)]))
  const remove = () => run('remove', async () => {
    await wordRulesApi.remove(removing.id)
    setRules((rs) => rs.filter((r) => r.id !== removing.id))
    toast(`“${removing.word}” deleted for ${removing.marketplace}.`)
    setRemoving(null)
  })
  const importFile = (file) => run('import', async () => {
    setImported(null)
    const result = await wordRulesApi.importFile(file)
    setImported(result)
    await load()
    toast(`${result.added} added, ${result.updated} updated${result.errorCount ? `, ${result.errorCount} left out` : ''}.`, result.errorCount ? 'info' : 'success')
  })

  if (loadError) return <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{loadError} <button type="button" className="font-semibold underline" onClick={load}>Try again</button></div>
  if (!rules) return <Spinner className="h-5 w-5" />
  const shown = rules.filter((r) => matches(r, filter))
  const at = Math.min(page, Math.max(1, Math.ceil(shown.length / LIMIT)))
  const active = Object.fromEntries(Object.entries(filter).filter(([, v]) => v))
  return (
    <section aria-label="Blocked words">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 className="text-base font-semibold text-slate-900">Blocked words</h2>
          <p className="text-sm text-slate-500">Every listing text is checked for these words before a Meesho or Flipkart file is made. <b>Critical</b> words stop the file until they are changed; the others are warnings. Changes count at once.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing({ rule: null })}><Plus className="h-4 w-4" /> Add a word</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <input className="input" type="search" aria-label="Search blocked words" placeholder="Search words" value={filter.q} onChange={pick('q')} />
        <Select aria-label="Marketplace" placeholder="Both marketplaces" isClearable value={filter.marketplace} onChange={pick('marketplace')} options={MARKETPLACES} />
        <Select aria-label="Severity" placeholder="Every severity" isClearable value={filter.severity} onChange={pick('severity')} options={SEVERITY_OPTIONS} />
        <Select aria-label="Classification" placeholder="Every classification" isClearable value={filter.classification} onChange={pick('classification')} options={optionsOf(CLASSIFICATIONS)} />
        <Select aria-label="On or off" placeholder="On and off" isClearable value={filter.active} onChange={pick('active')} options={[{ value: 'yes', label: 'On' }, { value: 'no', label: 'Off' }]} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <a className="btn-secondary px-3 py-1.5" href={wordRulesApi.exportUrl('xlsx', active)}><Download className="h-4 w-4" /> Export Excel</a>
        <a className="btn-secondary px-3 py-1.5" href={wordRulesApi.exportUrl('csv', active)}><Download className="h-4 w-4" /> Export CSV</a>
        <input ref={fileInput} type="file" accept=".xlsx,.csv" className="hidden" aria-label="Blocked words file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f) }} />
        <button type="button" className="btn-secondary px-3 py-1.5" disabled={busy === 'import'} onClick={() => fileInput.current?.click()}>{busy === 'import' ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />} Import</button>
        <span className="text-xs text-slate-500">Import adds new words and updates the ones already here. It never deletes.</span>
      </div>
      {imported?.errorCount > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">{imported.errorCount} row{imported.errorCount === 1 ? ' was' : 's were'} left out</p>
          <ul className="mt-1 list-disc pl-5">{imported.errors.map((e) => <li key={e.line}>Row {e.line}{e.word && ` (${e.word})`}: {e.message}</li>)}</ul>
        </div>
      )}
      {!shown.length ? <EmptyState icon={Ban} title="No words found" message={rules.length ? 'Change the search or the filters.' : 'Add the first blocked word.'} /> : (
        <>
          <div className="relative mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="stack-table w-full">
              <thead><tr><th className="th">Word</th><th className="th">Marketplace</th><th className="th">Severity</th><th className="th">Classification</th><th className="th">Suggestions</th><th className="th">On</th><th className="th"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {shown.slice((at - 1) * LIMIT, at * LIMIT).map((r) => (
                  <tr key={r.id} className={r.isActive ? '' : 'opacity-60'}>
                    <td className="td stack-title"><span className="font-medium text-slate-900">{r.word}</span>{r.category && <span className="block text-xs text-slate-500">{r.category} only</span>}</td>
                    <td className="td" data-label="Marketplace"><MarketplaceTag marketplace={r.marketplace} /></td>
                    <td className="td" data-label="Severity"><SeverityBadge severity={r.severity} /></td>
                    <td className="td" data-label="Classification">{CLASSIFICATIONS[r.classification]}<span className="block text-xs text-slate-500">{r.sourceUrl ? <a className="font-medium text-indigo-700 hover:underline" href={r.sourceUrl} target="_blank" rel="noreferrer">{VERIFICATIONS[r.verification]}</a> : VERIFICATIONS[r.verification]}</span></td>
                    <td className="td max-w-[14rem] text-xs" data-label="Suggestions">{r.alternatives.join(', ') || 'Take it out'}</td>
                    <td className="td" data-label="On"><span title={r.isActive ? 'On' : 'Off'}><Toggle label={`Use the rule for ${r.word || 'this word'}`} checked={r.isActive} disabled={busy === r.id} onChange={() => toggle(r)} /></span></td>
                    <td className="td whitespace-nowrap stack-actions">
                      <button type="button" className="btn-ghost px-2" aria-label={`Edit ${r.word} (${r.marketplace})`} onClick={() => setEditing({ rule: r })}><Pencil className="h-4 w-4" /></button>
                      <button type="button" className="btn-ghost px-2 text-slate-400 hover:text-red-600" aria-label={`Delete ${r.word} (${r.marketplace})`} onClick={() => setRemoving(r)}><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex justify-end text-sm text-slate-600"><Pagination page={at} limit={LIMIT} total={shown.length} onPage={setPage} /></div>
        </>
      )}
      {editing && <WordRuleModal rule={editing.rule} categories={categories} onClose={() => setEditing(null)} onSaved={put} />}
      <ConfirmDialog open={Boolean(removing)} danger loading={busy === 'remove'} title="Delete this word?" confirmLabel="Delete" onClose={() => setRemoving(null)} onConfirm={remove}
        message={removing && <>“{removing.word}” will no longer be checked for {removing.marketplace}. To stop it for a while only, switch it off instead.</>} />
    </section>
  )
}
