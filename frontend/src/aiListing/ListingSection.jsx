import { StepSection } from '../components/wizard/parts.jsx'
import { RegenerateButton, TextField } from './parts.jsx'

/** One group of texts (Flipkart, Meesho, keywords or suggestions) with its own Regenerate button. */
export default function ListingSection({ section, title, name, hint, fields, columns = '', extra, ...rest }) {
  const { content, busy, disabled, onRegenerate } = rest
  return (
    <StepSection title={title} hint={hint} action={<div className="flex items-center gap-2">{extra}<RegenerateButton big target={section} label={name} busy={busy} disabled={disabled} onClick={onRegenerate} /></div>}>
      <div className={`grid gap-5 ${columns}`}>
        {fields.map((f) => <TextField key={f[0]} section={section} field={f} values={content[section]} {...rest} />)}
      </div>
    </StepSection>
  )
}
