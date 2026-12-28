import { useMemo, useState } from 'react'
import { Users } from 'lucide-react'
import Modal from './ui/Modal.jsx'
import ListingCheckBox from './ListingCheckBox.jsx'
import MeeshoWordSwaps from './MeeshoWordSwaps.jsx'
import { CompetitorPicker, CompetitorReport } from './CompetitorCompare.jsx'
import { auditMeesho, autoFillMeesho } from '../utils/meeshoAudit.js'
import { compareCompetitors } from '../utils/liveListingAudit.js'
import { draftAsMeeshoPage } from '../utils/meeshoLiveAudit.js'

/**
 * Meesho listing check for one design on New Catalogue (from the Meesho saree growth playbook): a score out of 100,
 * what to fix, a product name from the formula ("Use this name"), "Fill empty details" for the description, and
 * "Compare with competitors" against 2 or 3 saved Meesho product pages.
 *   onFill({ header: value }, fromButton) sets values on the design; onName(name) sets the product name.
 */
export default function MeeshoListingCheck({ template, category, design, imageSlots, onFill, onName, context }) {
  const audit = useMemo(() => auditMeesho({ template, category, design, imageSlots }), [template, category, design, imageSlots])
  const fill = useMemo(() => autoFillMeesho({ template, category, design }), [template, category, design])
  const [comparing, setComparing] = useState(false)
  const [rivals, setRivals] = useState([]) // saved competitor pages: [{ file, page }]
  const draft = useMemo(() => (comparing && template && design ? draftAsMeeshoPage({ template, category, design }) : null), [comparing, template, category, design])
  const cmp = useMemo(() => (draft && rivals.length ? compareCompetitors(draft, rivals.map((r) => r.page), { template, mineName: 'This saree', market: 'Meesho' }) : null), [draft, rivals, template])
  if (!template) return null
  const suggested = audit.suggestedName
  const same = suggested && suggested.toLowerCase() === String(design.productName || '').trim().toLowerCase()
  return (
    <ListingCheckBox context={context} marketplace="Meesho" audit={audit} fill={fill} onFill={onFill}
      scoreTitle="Worked out from the Meesho saree growth playbook: product name, details, description, photos, price and weight"
      note="Only true words: don't write “pure silk”, “handloom” or a regional weave unless it is one. Photos, colour accuracy, returns and dispatch speed can't be checked here: see the 1-minute check below and your Supplier Panel.">
      <MeeshoWordSwaps designs={[design]} className="mt-3" />
      {suggested && !same && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-3 py-2 text-sm">
          <span className="text-slate-500">Suggested name:</span>
          <span className="font-medium text-slate-800">{suggested}</span>
          <button type="button" className="btn-secondary ml-auto px-3 py-1 text-xs" onClick={() => onName(suggested)}>Use this name</button>
        </div>
      )}
      <div className="mt-3">
        <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setComparing(true)}
          title="Pick 2 or 3 saved Meesho pages of similar sarees and see the words, details, photos and price they have that this saree doesn't">
          <Users className="h-4 w-4" /> Compare with competitors{rivals.length ? ` (${rivals.length})` : ''}
        </button>
      </div>
      <Modal open={comparing} onClose={() => setComparing(false)} size="xl" title="Compare this saree with Meesho competitors"
        subtitle="Before you list it: what top similar sarees on Meesho have that this one doesn't."
        footer={<button type="button" className="btn-primary" onClick={() => setComparing(false)}>Close</button>}>
        {draft && (
          <p className="text-sm text-slate-600">This saree will show on Meesho as <b>“{draft.title || 'no product name yet'}”</b>. Ratings and reviews show only for the competitors, as this saree isn't live yet. On Meesho the cheaper of two near-identical sarees usually gets the order, so look at the price row first.</p>
        )}
        <CompetitorPicker rivals={rivals} onChange={setRivals} market="Meesho"
          hint="On meesho.com, open each product page, press Ctrl+S and choose Webpage, HTML only, then pick the files here. They stay on this computer." />
        {cmp && <CompetitorReport cmp={cmp} />}
      </Modal>
    </ListingCheckBox>
  )
}
