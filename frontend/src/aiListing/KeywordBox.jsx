import { useState } from 'react'
import { ArrowUpToLine, X } from 'lucide-react'

const split = (text) => text.split(/[,\n]|::/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
const without = (list) => list.filter((x, i) => list.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i)

/**
 * Keywords as small tags: add (also several at once, with commas), change by clicking one, remove, and move to the front.
 * `first`: how many go into the file; those are marked, because their place in the list decides it.
 */
export default function KeywordBox({ id, label, values, first = 0, onChange }) {
  const [adding, setAdding] = useState('')
  const [editing, setEditing] = useState(null) // { i, text }
  const list = values.map((x) => x.trim()).filter(Boolean)
  const add = () => {
    if (split(adding).length) onChange(without([...list, ...split(adding)]))
    setAdding('')
  }
  const finish = () => {
    if (editing) onChange(without(list.flatMap((x, i) => (i === editing.i ? split(editing.text) : [x]))))
    setEditing(null)
  }
  const onEnter = (e, done) => { if (e.key === 'Enter') { e.preventDefault(); done() } }
  return (
    <div className="rounded-lg border border-slate-300 bg-white p-2 shadow-xs">
      {list.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={label}>
          {list.map((k, i) => (
            <li key={k} className={`inline-flex max-w-full items-center rounded-md border text-sm ${i < first ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
              {editing?.i === i
                ? <input autoFocus className="min-w-0 rounded-md bg-white px-2 py-0.5 text-sm" size={Math.max(10, editing.text.length)} value={editing.text} aria-label={`Change ${k}`} onChange={(e) => setEditing({ i, text: e.target.value })} onBlur={finish} onKeyDown={(e) => onEnter(e, finish)} />
                : <button type="button" className="min-w-0 px-2 py-0.5 text-left break-words" title="Click to change" onClick={() => setEditing({ i, text: k })}>{k}</button>}
              {first > 0 && i >= first && <button type="button" className="p-1 text-slate-400 hover:text-indigo-700" aria-label={`Move ${k} to the first ${first}`} title={`Move to the first ${first}`} onClick={() => onChange([k, ...list.filter((x) => x !== k)])}><ArrowUpToLine className="h-3 w-3" /></button>}
              <button type="button" className="p-1 text-slate-400 hover:text-red-600" aria-label={`Remove ${k}`} onClick={() => onChange(list.filter((x) => x !== k))}><X className="h-3 w-3" /></button>
            </li>
          ))}
        </ul>
      )}
      <input id={id} className="w-full px-1.5 py-1 text-sm text-slate-900 placeholder:text-slate-400" value={adding} placeholder="Add a keyword, or several with commas" onChange={(e) => setAdding(e.target.value)} onBlur={add} onKeyDown={(e) => onEnter(e, add)} />
    </div>
  )
}
