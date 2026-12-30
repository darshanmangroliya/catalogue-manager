import { AlertTriangle } from 'lucide-react'
import { countIssues } from '../../utils/wordCheck.js'
import WordIssue from './WordIssue.jsx'

const n = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`

// Step 4: the risky words of one design, while you type. No AI and nothing sent anywhere.
export default function LiveWordCheck({ issues = [], offline, designs, onDesigns, descriptionHeaders }) {
  if (!issues.length) return offline ? <p className="mt-3 text-xs text-amber-800">Your blocked words list could not be loaded, so the app’s own list is used here. The files are checked again when they are made.</p> : null
  const { critical, warnings } = countIssues(issues)
  return (
    <section aria-label="Blocked words" className={`mt-3 rounded-lg border bg-white ${critical ? 'border-red-200' : 'border-amber-200'}`}>
      <p className={`flex items-start gap-2 rounded-t-lg px-4 py-2 text-sm font-medium ${critical ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{critical ? `${n(critical, 'blocked word')}: the file can’t be made until ${critical === 1 ? 'it is' : 'they are'} changed` : 'These words are worth a look. They don’t stop the file'}{critical && warnings ? `, and ${n(warnings, 'warning')}` : ''}.</span>
      </p>
      <ul className="divide-y divide-slate-100">
        {issues.map((x) => <WordIssue key={x.key} issue={x} designs={designs} onDesigns={onDesigns} descriptionHeaders={descriptionHeaders} showMarketplaces />)}
      </ul>
      {offline && <p className="border-t border-slate-100 px-4 py-2 text-xs text-amber-800">Your blocked words list could not be loaded, so the app’s own list is used here.</p>}
    </section>
  )
}
