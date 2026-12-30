import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import Spinner from './ui/Spinner.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { apiError } from '../api/client.js'
import { meeshoWordsApi } from '../api/templates.js'
import BlockedWordsManager from './words/BlockedWordsManager.jsx'

// Listing words: the blocked words of both marketplaces, and the words the Meesho file replaces by itself.
// The second list has words Meesho's QC refuses in the product name and description ("Error keywords", e.g. brand names like
// "navy"). The Meesho file gets the word on the right instead; what you typed, and Flipkart's file, stay as they are.
export default function MeeshoWordsSettings() {
  return (
    <div className="space-y-10">
      <BlockedWordsManager />
      <ReplaceWords />
    </div>
  )
}

function ReplaceWords() {
  const toast = useToast()
  const [words, setWords] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => { meeshoWordsApi.get().then(setWords).catch(() => setWords([])) }, [])
  const set = (i, k, v) => setWords((ws) => ws.map((w, j) => (j === i ? { ...w, [k]: v } : w)))

  const save = async () => {
    setSaving(true)
    try {
      setWords(await meeshoWordsApi.save(words.filter((w) => w.word.trim())))
      toast('Saved. Meesho files made from now on use this list.')
    } catch (err) {
      toast(apiError(err).message, 'error', 'Not saved')
    } finally {
      setSaving(false)
    }
  }

  if (!words) return <Spinner className="h-5 w-5" />
  return (
    <div>
      <h2 className="text-base font-semibold text-slate-900">Words the Meesho file replaces</h2>
      <p className="mb-4 text-sm text-slate-500">
        Meesho's QC refuses some words in the product name and description as “Error keywords”, for example “navy” (a brand name).
        When a Meesho file is made, each word on the left is replaced by the word on the right, so the file passes QC.
        What you typed, and the Flipkart file, stay as they are. If Meesho rejects another word, add its file on Failed QC and the app
        offers to add the word, or type it here.
      </p>
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs font-medium text-slate-500"><span>Meesho refuses</span><span>Write instead</span><span className="w-9" /></div>
        {words.map((w, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <input className="input" value={w.word} onChange={(e) => set(i, 'word', e.target.value)} placeholder="e.g. navy" aria-label={`Word Meesho refuses, row ${i + 1}`} />
            <input className="input" value={w.instead} onChange={(e) => set(i, 'instead', e.target.value)} placeholder="e.g. dark blue (empty: take it out)" aria-label={`Write instead of ${w.word || `row ${i + 1}`}`} />
            <button type="button" className="btn-ghost px-2 text-slate-400 hover:text-red-600" onClick={() => setWords((ws) => ws.filter((_, j) => j !== i))} aria-label={`Remove ${w.word}`}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-secondary" onClick={() => setWords((ws) => [...ws, { word: '', instead: '' }])}><Plus className="h-4 w-4" /> Add a word</button>
        <button type="button" className="btn-primary" onClick={save} disabled={saving}>{saving && <Spinner className="h-4 w-4 text-white" />} Save</button>
      </div>
      <p className="mt-3 text-xs text-slate-500">Longer phrases go first, so “navy blue” becomes “dark blue”, not “dark blue blue”. Only whole words count: “Navy” and “NAVY” are replaced, “navyblue” is not.</p>
    </div>
  )
}
