import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { meeshoWordsApi } from '../api/templates.js'
import { wordSwaps } from '../utils/meeshoWords.js'

// The refused words in these designs, and what the Meesho file says instead. Your own text is not changed.
export default function MeeshoWordSwaps({ designs, className = '' }) {
  const [words, setWords] = useState([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let open = true
    meeshoWordsApi.get().then((w) => open && setWords(w)).catch(() => open && setFailed(true)) // only a preview: the file is checked anyway
    return () => { open = false }
  }, [])
  if (failed) return <p className={`text-xs text-amber-800 ${className}`}>The words Meesho refuses could not be loaded, so what the Meesho file will say is not shown here. They are still replaced when the file is made.</p>
  const swaps = wordSwaps(designs, words)
  if (!swaps.length) return null
  return (
    <div className={`rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 ${className}`}>
      <p className="font-medium text-slate-900">Meesho refuses {swaps.length === 1 ? 'a word' : `${swaps.length} words`} in this text. Your Meesho file will say:</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {swaps.map((s) => <li key={s.word}>{s.instead ? <><b>{s.instead}</b> instead of “{s.word}”</> : <>nothing in place of “{s.word}”</>}{s.sarees > 1 && ` (${s.sarees} sarees)`}</li>)}
      </ul>
      <p className="mt-1 text-xs text-slate-500">Your text here and the Flipkart file stay as they are. To use another word, change your text or <Link className="font-medium text-indigo-700 underline" to="/settings?tab=meesho-words">Listing words</Link>.</p>
    </div>
  )
}
