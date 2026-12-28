// What the design already says about itself: details typed on the form or saved on the saree category and template. They
// go into the file, so the AI gets them as confirmed facts instead of guessing them from a photo.
import { blousePhrase, detailsOf, valueReader } from '../utils/flipkartAudit.js'

const join = (...values) => [...new Set(values.flat().map((x) => String(x || '').trim()).filter(Boolean))].join(', ')

/** { key: { value, confirmed: true, source: 'form' } } for the details that are filled. The first marketplace that has one wins. */
export function formDetails({ design, category, platforms, used }) {
  const out = {}
  for (const platform of platforms) {
    const d = detailsOf(valueReader({ template: used[platform], category, design, colour: design.colours[0], platform }))
    const found = {
      fabric: join(d.fabric),
      type: join(d.type),
      print: join(d.print, d.pattern),
      border: join(d.border),
      pallu: join(d.pallu),
      work: join(d.decorative, d.embroidery, d.ornamentation),
      blouse: blousePhrase(d.blouseType) ? join([d.blouseLength, blousePhrase(d.blouseType)].filter(Boolean).join(' ')) : d.blouseType ? 'Without a blouse piece' : '',
      occasions: join(d.occasion),
      facts: join(d.length && `Saree length ${d.length}`, d.care),
    }
    for (const [k, value] of Object.entries(found)) if (value && !out[k]) out[k] = { value, confirmed: true, source: 'form' }
  }
  return out
}

/** The form's details over what was seen in the photo. What you typed or described yourself stays, and so does your tick. */
export function withFormDetails(attributes, form) {
  const out = { ...attributes }
  for (const [k, a] of Object.entries(form)) {
    const now = attributes[k]
    const yours = now?.value?.trim() && ['you', 'notes'].includes(now.source)
    if (!yours && !(now?.source === 'form' && now.value === a.value)) out[k] = a
  }
  return out
}
