import { useMemo, useState } from 'react'
import { Users } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import { CompetitorPicker, CompetitorReport } from './CompetitorCompare.jsx'
import { compareCompetitors, draftAsPage } from '../utils/liveListingAudit.js'
import ListingCheckBox from './ListingCheckBox.jsx'
import useImageSizes from '../hooks/useImageSizes.js'
import { auditDesign, autoFill, listingTextColumns, MAX_KEYWORDS } from '../utils/flipkartAudit.js'

const SEP = '::'
// A "Multi - Text" value ("a::b::c") typed one per line.
const toLines = (v) => String(v || '').split(SEP).join('\n')
const fromLines = (text) => text.split('\n').join(SEP)

/**
 * Flipkart listing check for one design on New Catalogue: a score out of 100, what to fix (Critical → Low), and
 * "Fill empty details", which writes Search Keywords, Other Details, Key Features and the description from the saree's
 * details. Photos are measured in the browser for Flipkart's minimum size.
 * Search Keywords / Other Details saved on the category get a box here, so they can be written for this design.
 *   onFill({ header: value }, fromButton) sets the values on the design.
 */
export default function FlipkartListingCheck({ template, category, design, price, mrp, imageSlots, onFill, context }) {
  const imageSizes = useImageSizes(design?.colours?.flatMap((c) => c.images || []))
  const audit = useMemo(() => auditDesign({ template, category, design, price, mrp, imageSlots, imageSizes }), [template, category, design, price, mrp, imageSlots, imageSizes])
  const fill = useMemo(() => autoFill({ template, category, design }), [template, category, design])
  const [comparing, setComparing] = useState(false)
  const [rivals, setRivals] = useState([]) // saved competitor pages: [{ file, page }]
  const draft = useMemo(() => (comparing && template && design ? draftAsPage({ template, category, design, price, mrp }) : null), [comparing, template, category, design, price, mrp])
  const cmp = useMemo(() => (draft && rivals.length ? compareCompetitors(draft, rivals.map((r) => r.page), { template, mineName: 'This saree' }) : null), [draft, rivals, template])
  if (!template) return null
  const cols = listingTextColumns(template)
  const categoryValues = category?.presets?.find((p) => p.template === template.id)?.values || {}
  // Fields typed per saree already have a box above; these are saved on the category (or the template).
  const boxes = [
    cols.keywords && { column: cols.keywords, hint: `up to ${MAX_KEYWORDS}, one per line`, example: 'art silk saree for women' },
    cols.otherDetails && { column: cols.otherDetails, hint: '3 to 5 short points, one per line', example: 'Zari work, woven design' },
    cols.keyFeatures && { column: cols.keyFeatures, hint: '3 features, one per line', example: 'Soft art silk fabric' },
  ].filter((b) => b && b.column.source !== 'row')
  return (
    <ListingCheckBox context={context} marketplace="Flipkart" audit={audit} fill={fill} onFill={onFill}
      stats={audit.details?.total ? `${audit.details.filled} of ${audit.details.total} details filled` : ''}
      scoreTitle="Worked out from the Flipkart listing audit guide: filled details, description, keywords, key features, photos and their size, and price"
      note="Flipkart writes the title itself from these details, so filling every detail matters. Always read what “Fill empty details” wrote and correct anything that isn't true for this saree.">
      <div className="mt-3">
        <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setComparing(true)}
          title="Pick 2 or 3 saved Flipkart pages of similar sarees and see the keywords, details, photos and price they have that this saree doesn't">
          <Users className="h-4 w-4" /> Compare with competitors{rivals.length ? ` (${rivals.length})` : ''}
        </button>
      </div>
      <Modal open={comparing} onClose={() => setComparing(false)} size="xl" title="Compare this saree with competitors"
        subtitle="Before you list it: what top-ranking similar sarees on Flipkart have that this one doesn't."
        footer={<button type="button" className="btn-primary" onClick={() => setComparing(false)}>Close</button>}>
        {draft && (
          <p className="text-sm text-slate-600">Flipkart will likely title it <b>“{draft.title}”</b> after your brand. Ratings, reviews and units sold show only for the competitors, as this saree isn't live yet.</p>
        )}
        <CompetitorPicker rivals={rivals} onChange={setRivals}
          hint="On flipkart.com, open each product page, right-click, choose Save as… and Webpage, HTML only, then pick the files here. They stay on this computer." />
        {cmp && <CompetitorReport cmp={cmp} />}
      </Modal>
      {boxes.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {boxes.map(({ column, hint, example }) => {
            const saved = categoryValues[column.header] || (column.source === 'fixed' ? column.fixedValue : '')
            const value = design.extra?.[column.header] || ''
            return (
              <div key={column.header}>
                <label className="label">{column.header} <span className="font-normal text-slate-400">({hint})</span></label>
                <textarea className="input min-h-[132px]" value={toLines(value)} onChange={(e) => onFill({ [column.header]: fromLines(e.target.value) })}
                  placeholder={saved ? toLines(saved) : `e.g. ${example}`} />
                <p className="mt-1 text-xs text-slate-500">
                  {value.trim() ? 'Used for this design (each colour gets its own colour name).' : saved ? `Empty: the ${column.source === 'category' ? `${category?.name || 'category'}'s` : 'saved'} value shown in grey is used.` : 'Empty. Press “Fill empty details” or type it.'}
                </p>
              </div>
            )
          })}
        </div>
      )}
    </ListingCheckBox>
  )
}
