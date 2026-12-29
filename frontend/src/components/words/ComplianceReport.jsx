import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, RefreshCw } from 'lucide-react'
import { apiError } from '../../api/client.js'
import { builderApi } from '../../api/templates.js'
import useDebounced from '../../utils/useDebounced.js'
import Badge from '../ui/Badge.jsx'
import MarketplaceTag from '../ui/MarketplaceTag.jsx'
import Spinner from '../ui/Spinner.jsx'
import WordIssue from './WordIssue.jsx'

const n = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`

// Step 5: every text of every file, checked by the backend with your blocked words list, before the file is made.
// It checks again after each change. request: what Generate sends, as text, so it is only checked when it changed.
export default function ComplianceReport({ request, designs, onDesigns, descriptionHeaders }) {
  const [state, setState] = useState({ checking: true, reports: null, error: '' })
  const wanted = useDebounced(request, 400)
  const latest = useRef(0)
  const check = useCallback((body) => {
    const id = ++latest.current
    setState((s) => ({ ...s, checking: true }))
    builderApi.checkWords(JSON.parse(body))
      .then((reports) => id === latest.current && setState({ checking: false, reports, error: '' }))
      .catch((err) => id === latest.current && setState({ checking: false, reports: null, error: apiError(err).message }))
  }, [])
  useEffect(() => { check(wanted); return () => { latest.current += 1 } }, [wanted, check])

  const { checking, reports, error } = state
  const critical = (reports || []).reduce((k, r) => k + r.critical, 0)
  const warnings = (reports || []).reduce((k, r) => k + r.warnings, 0)
  return (
    <section aria-label="Blocked words report" className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-slate-900">Blocked words report</h3>
          <p className="text-sm text-slate-500" role="status">
            {error ? 'Not checked' : !reports ? 'Checking the listing text…'
              : critical ? `${n(critical, 'critical word')} to fix before the file can be made${warnings ? `, and ${n(warnings, 'warning')}` : ''}.`
                : warnings ? `Nothing stops the file. ${n(warnings, 'warning')} to look at.` : 'No blocked words found in the listing text.'}
          </p>
        </div>
        <button type="button" className="btn-secondary px-3 py-1.5" disabled={checking} onClick={() => check(request)}>
          {checking ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Check again
        </button>
      </header>
      {error && <p className="bg-red-50 px-4 py-3 text-sm text-red-800">{error} The file can’t be made until the check works. Press <b>Check again</b>.</p>}
      {(reports || []).map((r) => (
        <div key={r.marketplace} className="border-b border-slate-200 last:border-0">
          <p className="flex flex-wrap items-center gap-2 bg-slate-50 px-4 py-2 text-sm text-slate-600">
            <MarketplaceTag marketplace={r.marketplace} />
            <Badge status={r.critical ? 'severity-critical' : 'active'}>{r.critical ? 'Action required' : 'Ready'}</Badge>
            {r.issues.length > 0 ? `${r.critical} critical, ${n(r.warnings, 'warning')}` : <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-4 w-4 text-green-600" /> No blocked words</span>}
          </p>
          {r.issues.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {r.issues.map((x) => <WordIssue key={x.key} issue={x} designs={designs} onDesigns={onDesigns} descriptionHeaders={descriptionHeaders} />)}
            </ul>
          )}
        </div>
      ))}
    </section>
  )
}
