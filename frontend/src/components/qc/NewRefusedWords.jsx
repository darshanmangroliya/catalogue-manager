import { useState } from 'react'
import Spinner from '../ui/Spinner.jsx'
import { useToast } from '../../context/ToastContext.jsx'
import { apiError } from '../../api/client.js'
import { meeshoWordsApi } from '../../api/templates.js'

// Words Meesho flagged in a result file that the app doesn't know yet. Added once, no later Meesho file has them.
export default function NewRefusedWords({ words, onAdded }) {
  const toast = useToast()
  const [instead, setInstead] = useState({})
  const [skipped, setSkipped] = useState([])
  const [saving, setSaving] = useState(false)
  const open = words.filter((w) => !skipped.includes(w))
  if (!open.length) return null
  const add = async () => {
    setSaving(true)
    try {
      await meeshoWordsApi.add(open.map((word) => ({ word, instead: (instead[word] || '').trim() })))
      toast('Added to Listing words. Your next Meesho files will not have them.')
      onAdded()
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not added')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="group" aria-label="New words Meesho flagged">
      <p className="font-semibold">Meesho flagged {open.length === 1 ? 'a new word' : `${open.length} new words`}</p>
      <p className="mt-0.5">Say what to write instead, and the app keeps {open.length === 1 ? 'it' : 'them'} out of every Meesho file from now on.</p>
      <ul className="mt-3 space-y-2">
        {open.map((w) => (
          <li key={w} className="flex flex-wrap items-center gap-2">
            <span className="w-32 font-medium break-words">{w}</span>
            <input className="input max-w-xs" aria-label={`Instead of ${w}`} maxLength={60} value={instead[w] || ''} onChange={(e) => setInstead((x) => ({ ...x, [w]: e.target.value }))} placeholder="Write instead (empty: take it out)" />
            <button type="button" className="btn-ghost px-2 py-1" onClick={() => setSkipped((x) => [...x, w])}>Skip</button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-primary mt-3" onClick={add} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} Add to Listing words</button>
    </div>
  )
}
