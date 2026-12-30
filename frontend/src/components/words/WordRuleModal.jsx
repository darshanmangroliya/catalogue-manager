import { useState } from 'react'
import { CLASSIFICATIONS, LANGUAGES, MARKETPLACES, MATCH_TYPES, SEVERITIES, VERIFICATIONS } from '../../../../shared/wordCheck.js'
import { apiError } from '../../api/client.js'
import { wordRulesApi } from '../../api/wordRules.js'
import { useToast } from '../../context/ToastContext.jsx'
import Modal from '../ui/Modal.jsx'
import Select from '../ui/Select.jsx'
import Spinner from '../ui/Spinner.jsx'
import { SEVERITY_LABEL } from './WordIssue.jsx'

export const optionsOf = (names) => Object.entries(names).map(([value, label]) => ({ value, label }))
export const SEVERITY_OPTIONS = SEVERITIES.map((value) => ({ value, label: SEVERITY_LABEL[value] }))
const BOTH = 'Both'
const LISTS = ['alternatives', 'variants', 'exceptions']
const blank = { word: '', marketplace: BOTH, category: '', severity: 'critical', classification: 'high_risk', reason: '', alternatives: [], language: 'en', matchType: 'word', variants: [], exceptions: [], source: '', sourceUrl: '', verification: 'unverified', isActive: true }

// Add or edit one blocked word. rule: the one to edit, or null to add. onSaved gets the saved rules.
export default function WordRuleModal({ rule, categories, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState(() => { const x = { ...blank, ...rule }; return { ...x, ...Object.fromEntries(LISTS.map((k) => [k, x[k].join('\n')])) } })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }))

  const save = async () => {
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = f
    const data = { ...rest, ...Object.fromEntries(LISTS.map((k) => [k, f[k].split('\n').map((x) => x.trim()).filter(Boolean)])) }
    setSaving(true)
    setErrors({})
    const saved = []
    try {
      if (rule) saved.push(await wordRulesApi.update(rule.id, data))
      else for (const marketplace of f.marketplace === BOTH ? MARKETPLACES : [f.marketplace]) saved.push(await wordRulesApi.create({ ...data, marketplace }))
      toast(`“${data.word}” saved. It counts from the next check on.`)
      onSaved(saved)
      onClose()
    } catch (err) {
      const { message, fields = {} } = apiError(err)
      setErrors(fields)
      if (saved.length) onSaved(saved) // Meesho worked, Flipkart did not
      toast(saved.length ? `Saved for ${saved[0].marketplace} only. ${message}` : message, 'error', 'Not saved')
    } finally {
      setSaving(false)
    }
  }

  const text = (k, label, { hint, rows, ...props } = {}) => (
    <div>
      <label className="label" htmlFor={`rule-${k}`}>{label}</label>
      {rows ? <textarea id={`rule-${k}`} rows={rows} className={`input ${errors[k] ? 'input-error' : ''}`} value={f[k]} onChange={set(k)} {...props} />
        : <input id={`rule-${k}`} className={`input ${errors[k] ? 'input-error' : ''}`} value={f[k]} onChange={set(k)} {...props} />}
      {errors[k] ? <p className="mt-1 text-xs text-red-600">{errors[k]}</p> : hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
  const choice = (k, label, options, hint) => (
    <div>
      <label className="label" htmlFor={`rule-${k}`}>{label}</label>
      <Select inputId={`rule-${k}`} value={f[k]} onChange={set(k)} options={options} error={Boolean(errors[k])} />
      {errors[k] ? <p className="mt-1 text-xs text-red-600">{errors[k]}</p> : hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
  return (
    <Modal open onClose={saving ? undefined : onClose} size="lg" title={rule ? 'Edit blocked word' : 'Add blocked word'}
      footer={<><button className="btn-secondary" onClick={onClose} disabled={saving}>Cancel</button><button className="btn-primary" onClick={save} disabled={saving || !f.word.trim()}>{saving && <Spinner className="h-4 w-4 text-white" />} Save word</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {text('word', 'Word or phrase', { placeholder: 'e.g. first copy', hint: 'Capitals, hyphens and a plural “s” are found too.' })}
        {choice('marketplace', 'Marketplace', [...(rule ? [] : [{ value: BOTH, label: 'Meesho and Flipkart' }]), ...MARKETPLACES], rule ? undefined : 'For both, each marketplace gets its own entry.')}
        {choice('severity', 'Severity', SEVERITY_OPTIONS, 'Only Critical stops the Excel file. The others are shown as warnings.')}
        {choice('classification', 'Classification', optionsOf(CLASSIFICATIONS), 'Officially prohibited needs a source and the status Verified.')}
        <div className="sm:col-span-2">{text('reason', 'Reason', { placeholder: 'What is wrong with it, shown in the report' })}</div>
        {text('alternatives', 'Suggestions', { rows: 4, hint: 'One per line, up to 5. Suggestions that are blocked words themselves are not shown.' })}
        {text('variants', 'Other spellings', { rows: 4, hint: 'One per line, e.g. 1st copy.' })}
        {text('exceptions', 'Fine in these phrases', { rows: 3, hint: 'One per line. “Wrinkle free” keeps “free” from being marked there.' })}
        <div className="space-y-4">
          {choice('category', 'Saree category', [{ value: '', label: 'Every category' }, ...[...new Set([...categories, f.category].filter(Boolean))].map((c) => ({ value: c, label: c }))])}
          {choice('matchType', 'Match', optionsOf(MATCH_TYPES))}
        </div>
        {choice('language', 'Language', optionsOf(LANGUAGES))}
        {choice('verification', 'Verification', optionsOf(VERIFICATIONS), 'Verified: you have read it on the marketplace’s or government’s own page.')}
        {text('source', 'Source', { placeholder: 'e.g. Meesho Learning Hub' })}
        {text('sourceUrl', 'Source link', { placeholder: 'https://…' })}
      </div>
    </Modal>
  )
}
