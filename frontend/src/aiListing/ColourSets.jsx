import { StepSection } from '../components/wizard/parts.jsx'
import { COLOUR_TEXT, languageNames } from './fields.js'
import { RegenerateButton, TextField } from './parts.jsx'

/** The text of the design's other colours: each has its own search keywords, product name (Meesho) and end of the description. */
export default function ColourSets({ colours, sets, platforms, busy, disabled, warnings, onChange, onRegenerate }) {
  const fields = COLOUR_TEXT.filter(([, , , , marketplace]) => platforms.includes(marketplace))
  return (
    <StepSection title="Each colour" hint="Different search words for every colour, so each one can be found by different buyers. Colour 1 uses the text above."
      action={<RegenerateButton big target="colours" label="all colours" busy={busy} disabled={disabled} onClick={() => onRegenerate(colours.map((c) => c.name), 'colours')} />}>
      <div className="grid gap-4 md:grid-cols-2">
        {colours.map(({ name, languages }) => {
          const set = sets.find((s) => s.name === name)
          return (
            <div key={name} role="group" aria-label={`Text for ${name}`} className="rounded-md border border-slate-200 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">{name}{languages.length > 0 && <span className="font-normal text-slate-500"> · {languageNames(languages.slice(0, 2))} first</span>}</p>
                <RegenerateButton target={`colours:${name}`} label={`${name} text`} busy={busy} disabled={disabled} onClick={() => onRegenerate([name], `colours:${name}`)} />
              </div>
              {set
                ? <div className="space-y-3">{fields.map((f) => <TextField key={f[0]} section={`colours.${name}`} field={f} values={set} warnings={warnings} onChange={(_, field, value) => onChange(name, field, value)} />)}</div>
                : <p className="text-sm text-slate-500">Not written yet.</p>}
            </div>
          )
        })}
      </div>
    </StepSection>
  )
}
