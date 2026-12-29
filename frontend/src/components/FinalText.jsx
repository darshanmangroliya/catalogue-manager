import { useEffect, useMemo, useState } from 'react'
import { FileCheck2 } from 'lucide-react'
import MarketplaceTag from './ui/MarketplaceTag.jsx'
import { meeshoWordsApi } from '../api/templates.js'
import { finalTexts } from '../utils/meeshoWords.js'

const Missing = ({ children }) => <span className="font-medium text-red-700">{children}</span>

function Texts({ texts }) {
  return (
    <div className="space-y-4">
      {texts.map((t) => (
        <div key={t.marketplaces[0]}>
          <p className="mb-1 flex flex-wrap items-center gap-2">{t.marketplaces.map((m) => <MarketplaceTag key={m} marketplace={m} />)}{t.marketplaces.includes('Flipkart') && <span className="text-xs text-slate-500">Flipkart writes its own title.</span>}</p>
          {t.title !== null && <p className="text-base font-semibold break-words text-slate-900">{t.title || <Missing>No title yet</Missing>}</p>}
          {t.description !== null && <p className="mt-1 text-sm break-words whitespace-pre-line text-slate-700">{t.description || <Missing>No description yet</Missing>}</p>}
        </div>
      ))}
    </div>
  )
}

/**
 * The highlighted title and description that go into the file for every colour of a design, whether typed, or written by
 * Best seller style or Write with AI. Read only. `used` is { marketplace: template }; onEdit opens the step to change it.
 */
export default function FinalText({ design, used, category, label = '', onEdit }) {
  const [words, setWords] = useState([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let open = true
    meeshoWordsApi.get().then((w) => open && setWords(w)).catch(() => open && setFailed(true))
    return () => { open = false }
  }, [])
  const colours = useMemo(() => finalTexts({ design, used, category, words }), [design, used, category, words])
  if (!colours[0]?.texts.length) return null
  return (
    <section aria-label={`Final text for the file${label ? `, ${label}` : ''}`} className="rounded-xl border border-indigo-600 bg-indigo-50 p-4 ring-1 ring-indigo-600">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-2 text-base font-semibold text-slate-900"><FileCheck2 className="h-5 w-5 text-indigo-700" /> Final text for the file{label && `: ${label}`}</h4>
          <p className="text-sm text-slate-600">This is what buyers will read. Read it once more before you make the file.{used.Meesho && !failed && ' Words Meesho refuses are already replaced here.'}</p>
          {failed && used.Meesho && <p className="text-sm text-amber-800">The list of words Meesho refuses could not be opened, so this may differ a little. The file still replaces them.</p>}
        </div>
        {onEdit && <button type="button" className="text-xs font-semibold text-indigo-700 underline" onClick={onEdit}>Edit in step 4</button>}
      </div>
      <div className="space-y-2">
        {colours.map((c, i) => {
          const name = c.colour || `Colour ${i + 1}`
          if (colours.length === 1) return <div key={design.colours[i].key} className="rounded-lg bg-white p-4"><Texts texts={c.texts} /></div>
          return (
            <details key={design.colours[i].key} open={i === 0} className="group rounded-lg bg-white px-4 py-3">
              <summary className="cursor-pointer text-sm text-slate-700"><span className="font-semibold text-slate-900">{i + 1}. {name}</span>{c.texts[0].title && <span className="break-words group-open:hidden"> · {c.texts[0].title}</span>}</summary>
              <div className="mt-3"><Texts texts={c.texts} /></div>
            </details>
          )
        })}
      </div>
    </section>
  )
}
