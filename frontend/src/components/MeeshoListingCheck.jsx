import { useMemo } from 'react'
import ListingCheckBox from './ListingCheckBox.jsx'
import { auditMeesho, autoFillMeesho } from '../utils/meeshoAudit.js'

/**
 * Meesho listing check for one design on New Catalogue (from the Meesho saree growth playbook): a score out of 100,
 * what to fix, a product name from the formula ("Use this name"), and "Fill empty details" for the description.
 *   onFill({ header: value }, fromButton) sets values on the design; onName(name) sets the product name.
 */
export default function MeeshoListingCheck({ template, category, design, imageSlots, onFill, onName }) {
  const audit = useMemo(() => auditMeesho({ template, category, design, imageSlots }), [template, category, design, imageSlots])
  const fill = useMemo(() => autoFillMeesho({ template, category, design }), [template, category, design])
  if (!template) return null
  const suggested = audit.suggestedName
  const same = suggested && suggested.toLowerCase() === String(design.productName || '').trim().toLowerCase()
  return (
    <ListingCheckBox marketplace="Meesho" audit={audit} fill={fill} onFill={onFill}
      scoreTitle="Worked out from the Meesho saree growth playbook: product name, details, description, photos, price and weight"
      note="Only true words: don't write “pure silk”, “handloom” or a regional weave unless it is one. Photos, colour accuracy, returns and dispatch speed can't be checked here: see the 1-minute check below and your Supplier Panel.">
      {suggested && !same && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-3 py-2 text-sm">
          <span className="text-slate-500">Suggested name:</span>
          <span className="font-medium text-slate-800">{suggested}</span>
          <button type="button" className="btn-secondary ml-auto px-3 py-1 text-xs" onClick={() => onName(suggested)}>Use this name</button>
        </div>
      )}
    </ListingCheckBox>
  )
}
