import { isDescriptionField, ownText } from '../utils/designs.js'

const fromLines = (t) => t.split('\n').join('::')

/** On the form: the text Write with AI gave this one colour. It can be edited, or removed to use the design's text again. */
export default function ColourOwnText({ colour, onChange }) {
  const { text } = colour
  const remove = <button type="button" className="text-xs font-semibold text-indigo-700 underline" onClick={() => onChange(undefined)}>Remove, use the design's text</button>
  if (!ownText(colour)) {
    return <p className="mt-3 text-xs text-amber-800">This colour's own search words were written for {text.colour}, so they are not used. Press Write with AI for new ones. {remove}</p>
  }
  const box = (label, value, set, rows) => (
    <label key={label} className="block text-xs font-medium text-slate-600">{label}
      {rows ? <textarea className="input mt-1" rows={rows} value={value} onChange={(e) => set(e.target.value)} /> : <input className="input mt-1" value={value} onChange={(e) => set(e.target.value)} />}
    </label>
  )
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3" role="group" aria-label={`Own text of ${text.colour}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-700">Own text of this colour</p>{remove}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        {text.productName !== undefined && box('Product name', text.productName, (productName) => onChange({ ...text, productName }))}
        {Object.entries(text.append || {}).map(([h, v]) => box(`End of ${h}`, v, (x) => onChange({ ...text, append: { ...text.append, [h]: x } }), 4))}
        {Object.entries(text.extra || {}).map(([h, v]) => isDescriptionField(h) ? box(h, v, (x) => onChange({ ...text, extra: { ...text.extra, [h]: x } }), 5) : box(`${h} (one per line)`, String(v).split('::').join('\n'), (x) => onChange({ ...text, extra: { ...text.extra, [h]: fromLines(x) } }), 5))}
      </div>
    </div>
  )
}
