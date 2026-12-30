import { useEffect, useState } from 'react'
import { DEFAULT_WORD_RULES } from '../../../../shared/defaultWordRules.js'
import { MARKETPLACES, compileRules } from '../../../../shared/wordCheck.js'
import { meeshoWordsApi } from '../../api/templates.js'
import { wordRulesApi } from '../../api/wordRules.js'

const compile = (rules, meeshoWords, category) => Object.fromEntries(MARKETPLACES.map((marketplace) => [marketplace,
  compileRules(rules, { marketplace, category, avoid: marketplace === 'Meesho' ? meeshoWords.map((w) => w.word) : [] })]))

/**
 * The blocked words for the check while typing: { rules: { Meesho, Flipkart }, offline }. If your list can't be
 * loaded, the app's own list is used and `offline` says so. The file itself is always checked by the backend.
 */
export default function useWordRules(category = '') {
  const [state, setState] = useState({ rules: {}, offline: false })
  useEffect(() => {
    let open = true
    Promise.all([wordRulesApi.list({ active: 'yes' }).then((list) => ({ list, offline: false })).catch(() => ({ list: DEFAULT_WORD_RULES, offline: true })), meeshoWordsApi.get().catch(() => [])])
      .then(([{ list, offline }, meesho]) => open && setState({ rules: compile(list, meesho, category), offline }))
    return () => { open = false }
  }, [category])
  return state
}
