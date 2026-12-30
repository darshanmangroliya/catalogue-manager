import { useCallback, useEffect, useRef, useState } from 'react'
import { builderApi } from '../api/templates.js'

const WAIT_MS = 500
export const keyOf = (sku) => String(sku || '').trim().toUpperCase()

/**
 * Which of the typed SKUs already exist in any seller account, on Meesho or Flipkart. Checked shortly after typing
 * stops, and again when the ticked accounts or `refresh` change (for example a catalogue was made or deleted).
 * takenOf(sku) is { sku, accounts, confirm, message } or undefined; confirm: only accounts that aren't ticked have it. check() asks at once and returns the taken ones.
 */
export default function useTakenSkus(skus, accountIds, refresh) {
  const [taken, setTaken] = useState(() => new Map())
  const last = useRef(0)
  const list = [...new Set(skus.map((s) => String(s || '').trim()).filter(Boolean))].join('\n')
  const accounts = accountIds.join()

  const check = useCallback(async () => {
    const run = ++last.current
    const found = list ? await builderApi.skuCheck(list.split('\n'), accounts.split(',')) : []
    // An answer for SKUs that have changed since is dropped.
    if (run === last.current) setTaken(new Map(found.map((x) => [keyOf(x.sku), x])))
    return found
  }, [list, accounts])

  useEffect(() => {
    // Quiet when it fails: Continue asks again and says so.
    const timer = setTimeout(() => check().catch(() => {}), WAIT_MS)
    return () => clearTimeout(timer)
  }, [check, refresh])

  return { takenOf: (sku) => taken.get(keyOf(sku)), check }
}
