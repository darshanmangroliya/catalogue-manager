import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import sampleAccounts from '../data/accounts.json'
import { accountsApi } from '../api/accounts.js'
import { useAuth } from './AuthContext.jsx'
import productsData from '../data/products.json'
import cataloguesData from '../data/catalogues.json'
import historyData from '../data/uploadHistory.json'

// Seller accounts come from the backend (MongoDB) since Phase 2.
// Products, catalogues and upload history are still in-memory sample data until Phase 3;
// changes to those last until the page is refreshed.
const AppContext = createContext(null)

export function AppProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id
  const [accounts, setAccounts] = useState([])
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [accountsError, setAccountsError] = useState(null)
  const [products, setProducts] = useState(productsData)
  const [catalogues, setCatalogues] = useState(cataloguesData)
  const [history, setHistory] = useState(historyData)
  const [dupOverrides, setDupOverrides] = useState({})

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
    const nextId = (prefix, list, start) =>
      `${prefix}-${Math.max(start, ...list.map((x) => Number(x.id.split('-')[1]))) + 1}`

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

      saveCatalogue: ({ catalogueId, product, status }) => {
        const now = new Date().toISOString()
        if (catalogueId) {
          setCatalogues((list) => list.map((c) => (c.id === catalogueId ? { ...c, status, updatedAt: now } : c)))
          setProducts((list) => list.map((p) => (p.id === product.id ? { ...p, ...product } : p)))
          return catalogueId
        }
        const pid = nextId('PRD', products, 1000)
        const cid = nextId('CAT', catalogues, 2000)
        setProducts((list) => [{ ...product, id: pid, category: 'Sarees', createdAt: now.slice(0, 10) }, ...list])
        setCatalogues((list) => [
          { id: cid, productId: pid, status, updatedAt: now, listings: [], possibleMatches: [] },
          ...list,
        ])
        return cid
      },

      duplicateCatalogue: (catalogueId) => {
        const cat = catalogues.find((c) => c.id === catalogueId)
        const p = products.find((x) => x.id === cat.productId)
        const pid = nextId('PRD', products, 1000)
        const cid = nextId('CAT', catalogues, 2000)
        setProducts((list) => [{ ...p, id: pid, name: p.name + ' (Copy)', sku: p.sku + '-COPY' }, ...list])
        setCatalogues((list) => [
          { id: cid, productId: pid, status: 'Draft', updatedAt: new Date().toISOString(), listings: [], possibleMatches: [] },
          ...list,
        ])
        return cid
      },

      deleteCatalogues: (ids) => setCatalogues((list) => list.filter((c) => !ids.includes(c.id))),
      deleteProducts: (ids) => {
        setProducts((list) => list.filter((p) => !ids.includes(p.id)))
        setCatalogues((list) => list.filter((c) => !ids.includes(c.productId)))
      },

      setOverride: (key, value) => setDupOverrides((o) => ({ ...o, [key]: value })),

      recordUploads: (entries) => {
        // entries: [{ catalogueId, accountId, status, method, response }]
        setHistory((h) => {
          let max = Math.max(...h.map((x) => Number(x.id.split('-')[1])))
          const rows = entries.map((e) => ({
            id: `UPL-${++max}`,
            date: new Date().toISOString(),
            listingId: null,
            error: null,
            ...e,
          }))
          return [...rows.reverse(), ...h]
        })
        setCatalogues((list) =>
          list.map((c) => {
            const mine = entries.filter((e) => e.catalogueId === c.id)
            if (!mine.length) return c
            const listings = [...c.listings]
            mine.forEach((e) => {
              const idx = listings.findIndex((l) => l.accountId === e.accountId)
              const rec = { accountId: e.accountId, status: e.status, listingId: null, sellerSku: e.sku }
              if (idx >= 0) listings[idx] = { ...listings[idx], ...rec }
              else listings.push(rec)
            })
            return { ...c, listings, status: 'Pending', updatedAt: new Date().toISOString() }
          }),
        )
      },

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
    <AppContext.Provider value={{ accounts, accountsLoading, accountsError, products, catalogues, history, dupOverrides, ...api, ...helpers }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
