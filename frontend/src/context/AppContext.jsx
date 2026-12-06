import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import sampleAccounts from '../data/accounts.json'
import { accountsApi } from '../api/accounts.js'
import { useAuth } from './AuthContext.jsx'
import productsData from '../data/products.json'
import cataloguesData from '../data/catalogues.json'
import historyData from '../data/uploadHistory.json'

// Seller accounts come from the backend (MongoDB) since Phase 2. Products and catalogues are loaded
// by their own pages from the API since Phase 3 (see src/api/products.js and catalogues.js).
// The sample products, catalogues and upload history below only feed the pages that are still
// mockups (Dashboard, Upload History) until Phases 5 and 6. Duplicate checks use the API since Phase 4.
const AppContext = createContext(null)

export function AppProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id
  const [accounts, setAccounts] = useState([])
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [accountsError, setAccountsError] = useState(null)
  const [products] = useState(productsData)
  const [catalogues, setCatalogues] = useState(cataloguesData)
  const [history, setHistory] = useState(historyData)

  const reloadAccounts = useCallback(async () => {
    setAccountsLoading(true)
    setAccountsError(null)
    try {
      setAccounts(await accountsApi.list())
    } catch (err) {
      setAccountsError(err)
    } finally {
      setAccountsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (userId) reloadAccounts()
    else setAccounts([])
  }, [userId, reloadAccounts])

  // Replace one account in the list after the API returns its new version.
  const upsertAccount = useCallback(
    (account) =>
      setAccounts((list) =>
        list.some((a) => a.id === account.id) ? list.map((a) => (a.id === account.id ? account : a)) : [...list, account],
      ),
    [],
  )

  const api = (() => {
    return {
      // Seller accounts (real API). Each returns the saved account; errors are thrown to the caller.
      addAccount: async (data) => {
        const a = await accountsApi.create(data)
        upsertAccount(a)
        return a
      },
      updateAccount: async (id, data) => {
        const a = await accountsApi.update(id, data)
        upsertAccount(a)
        return a
      },
      setAccountStatus: async (id, status) => {
        const a = await accountsApi.setStatus(id, status)
        upsertAccount(a)
        return a
      },
      saveAccountCredentials: async (id, data) => {
        const a = await accountsApi.saveCredentials(id, data)
        upsertAccount(a)
        return a
      },
      removeAccountCredentials: async (id) => {
        const a = await accountsApi.removeCredentials(id)
        upsertAccount(a)
        return a
      },
      checkAccountConnection: async (id) => {
        const { account, result } = await accountsApi.checkConnection(id)
        upsertAccount(account)
        return result
      },
      reloadAccounts,

      updateHistory: (id, data) => {
        setHistory((h) => h.map((x) => (x.id === id ? { ...x, ...data } : x)))
      },
      syncListing: (catalogueId, accountId, data) =>
        setCatalogues((list) =>
          list.map((c) =>
            c.id === catalogueId
              ? { ...c, listings: c.listings.map((l) => (l.accountId === accountId ? { ...l, ...data } : l)) }
              : c,
          ),
        ),
    }
  })()

  const helpers = useMemo(
    () => ({
      productById: (id) => products.find((p) => p.id === id),
      // Sample upload history still points at the mockup's sample account IDs, so fall back to those.
      accountById: (id) => accounts.find((a) => a.id === id) || sampleAccounts.find((a) => a.id === id),
      catalogueById: (id) => catalogues.find((c) => c.id === id),
    }),
    [products, accounts, catalogues],
  )

  return (
    <AppContext.Provider value={{ accounts, accountsLoading, accountsError, products, catalogues, history, ...api, ...helpers }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
