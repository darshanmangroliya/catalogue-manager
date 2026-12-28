import { Count, CopyButton, RegenerateButton, Warnings } from './parts.jsx'
import { TITLES } from './fields.js'

/** The 10 title ideas. Each can be edited, copied, written again, or used as the Meesho name or Flipkart title. */
export default function TitleList({ titles, platforms, content, limits, warnings, busy, disabled, onChange, onRegenerate }) {
  const use = [['meesho', 'productName', 'Meesho'], ['flipkart', 'title', 'Flipkart']].filter(([, , name]) => platforms.includes(name))
  return (
    <ol className="divide-y divide-slate-100">
      {TITLES.map(([key, label]) => {
        const text = titles?.[key] || ''
        return (
          <li key={key} className={`grid gap-x-3 gap-y-1 py-2.5 lg:grid-cols-[7.5rem_1fr] lg:items-center ${key === 'best' ? 'font-medium' : ''}`}>
            <label htmlFor={`ai-title-${key}`} className="text-sm text-slate-600">{label}</label>
            <input id={`ai-title-${key}`} className="input" value={text} onChange={(e) => onChange('titles', key, e.target.value)} />
            <div className="flex flex-wrap items-center lg:col-start-2">
              <Count n={text.length} limit={limits['meesho.productName']} />
              {use.map(([section, field, name]) => {
                const chosen = Boolean(text) && content[section]?.[field] === text
                return (
                  <button key={name} type="button" className={`btn px-2 py-1 text-xs ${chosen ? 'bg-indigo-50 text-indigo-800' : 'text-slate-600 hover:bg-slate-50'}`} disabled={!text} aria-pressed={chosen}
                    aria-label={`Use the ${label} title for ${name}`} onClick={() => onChange(section, field, text)}>{chosen ? `✓ ${name}` : `Use for ${name}`}</button>
                )
              })}
              <CopyButton text={text} label={`${label} title`} />
              <RegenerateButton target={`titles.${key}`} label={`${label} title`} busy={busy} disabled={disabled} onClick={onRegenerate} />
            </div>
            <div className="lg:col-start-2"><Warnings items={warnings.filter((w) => w.path === `titles.${key}`)} /></div>
          </li>
        )
      })}
    </ol>
  )
}
