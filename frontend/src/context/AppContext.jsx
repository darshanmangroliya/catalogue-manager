import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { accountsApi } from '../api/accounts.js'
import { useAuth } from './AuthContext.jsx'

// Shared app data: the seller accounts (from MongoDB). Every other page loads its own data from the API
// (src/api/*). There is no sample data in the app any more.
const AppContext = createContext(null)

export function AppProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id
  const [accounts, setAccounts] = useState([])
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [accountsError, setAccountsError] = useState(null)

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
      removeAccount: async (id, removeListings) => {
        const r = await accountsApi.remove(id, removeListings)
        setAccounts((list) => list.filter((a) => a.id !== id))
        return r
      },
      checkAccountConnection: async (id) => {
        const { account, result } = await accountsApi.checkConnection(id)
        upsertAccount(account)
        return result
      },
      reloadAccounts,

    }
  })()

  const helpers = useMemo(
    () => ({
      accountById: (id) => accounts.find((a) => a.id === id),
    }),
    [accounts],
  )

  return (
    <AppContext.Provider value={{ accounts, accountsLoading, accountsError, ...api, ...helpers }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
