import { useState } from 'react'
import { ChevronDown, ExternalLink } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CLASSIFICATIONS, isCritical } from '../../../../shared/wordCheck.js'
import { applySuggestion, canApply, spotsOf } from '../../utils/wordCheck.js'
import Badge from '../ui/Badge.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'

export const SEVERITY_LABEL = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' }
export const SeverityBadge = ({ severity }) => <Badge status={`severity-${severity}`}>{SEVERITY_LABEL[severity] || severity}</Badge>

const lines = (v) => String(v ?? '').split('::').join('\n')

// One risky word: the sentence with the word marked, what to write instead, and more about the rule when opened.
export default function WordIssue({ issue, designs, onDesigns, descriptionHeaders, showMarketplaces = false }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null) // { spot key: text } while the text is edited here
  const apply = canApply(designs, issue, descriptionHeaders)
  const spots = spotsOf(designs, issue, descriptionHeaders)
  const critical = isCritical(issue)
  const { before, match, after } = issue.sentence
  const fix = (to) => { setEditing(null); onDesigns((ds) => applySuggestion(ds, issue, to, descriptionHeaders)) }
  const multi = (s) => s.value.includes('::')
  const save = () => {
    onDesigns((ds) => spots.reduce((x, s) => s.write(x, multi(s) ? editing[s.key].split('\n').map((l) => l.trim()).filter(Boolean).join('::') : editing[s.key].trim()), ds))
    setEditing(null)
  }
  return (
    <li className="px-4 py-3" aria-label={`${issue.field}: ${issue.found}`}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={issue.severity} />
        <span className="text-sm font-semibold text-slate-900">{issue.field}</span>
        {showMarketplaces && issue.marketplaces?.map((m) => <MarketplaceTag key={m} marketplace={m} />)}
        {issue.rows.length > 1 && <span className="text-xs text-slate-500">in {issue.rows.length} sarees</span>}
        <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-indigo-700" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide details' : 'Why?'} <ChevronDown className={`h-3.5 w-3.5 transition ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <p className="mt-1.5 text-sm break-words whitespace-pre-line text-slate-700">{lines(before)}<mark className={`rounded px-0.5 font-semibold ${critical ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>{match}</mark>{lines(after)}</p>
      {open && (
        <dl className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <dt className="text-slate-500">Reason</dt><dd>{issue.what && `It is ${issue.what}. `}{issue.reason || '—'}</dd>
          <dt className="text-slate-500">Marketplace</dt><dd>{(issue.marketplaces || [issue.marketplace]).join(' and ')}</dd>
          <dt className="text-slate-500">Classification</dt><dd>{CLASSIFICATIONS[issue.classification]}</dd>
          <dt className="text-slate-500">Source</dt>
          <dd>
            {issue.sourceUrl ? <a className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline" href={issue.sourceUrl} target="_blank" rel="noreferrer">{issue.source || issue.sourceUrl} <ExternalLink className="h-3 w-3" /></a> : issue.source || 'No official page found for this word'}
            {issue.verification !== 'verified' && <span className="text-slate-500"> (not verified by the marketplace’s own document)</span>}
          </dd>
        </dl>
      )}
      {editing ? (
        <div className="mt-2 space-y-2">
          {spots.map((s) => (
            <label key={s.key} className="block text-xs font-medium text-slate-600">{s.label}{multi(s) && ' (one per line)'}
              <textarea className="input mt-1" rows={issue.name ? 2 : 4} value={editing[s.key]} onChange={(e) => setEditing({ ...editing, [s.key]: e.target.value })} />
            </label>
          ))}
          <div className="flex gap-2">
            <button type="button" className="btn-primary px-3 py-1.5" onClick={save}>Save text</button>
            <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {apply && issue.alternatives.length > 0 && <span className="text-xs text-slate-500">Write instead:</span>}
          {apply && issue.alternatives.map((a) => <button key={a} type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => fix(a)}>{a}</button>)}
          {apply && <button type="button" className="btn-secondary px-2.5 py-1 text-xs" onClick={() => fix('')}>Take it out</button>}
          {spots.length > 0 && <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setEditing(Object.fromEntries(spots.map((s) => [s.key, lines(s.value)])))}>Edit text</button>}
          {issue.replaced && <span className="text-xs text-slate-600">This word is put in by the replacement list. <Link className="font-medium text-indigo-700 hover:underline" to="/settings?tab=meesho-words">Change it in Listing words</Link>.</span>}
          {!spots.length && !issue.replaced && <span className="text-xs text-slate-600">This text is saved for every catalogue. <Link className="font-medium text-indigo-700 hover:underline" to="/templates">Change it on Platform Templates</Link>.</span>}
        </div>
      )}
    </li>
  )
}
