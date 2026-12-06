import { createContext, useContext, useMemo, useState } from 'react'
import accountsData from '../data/accounts.json'
import productsData from '../data/products.json'
import cataloguesData from '../data/catalogues.json'
import historyData from '../data/uploadHistory.json'

// In-memory mock store. Changes last until the page is refreshed.
// Phase 2 replaces this with API calls to the Express + MongoDB backend.
const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('cm_mock_user')
    return saved ? JSON.parse(saved) : null
  })
  const [accounts, setAccounts] = useState(accountsData)
  const [products, setProducts] = useState(productsData)
  const [catalogues, setCatalogues] = useState(cataloguesData)
  const [history, setHistory] = useState(historyData)
  const [dupOverrides, setDupOverrides] = useState({})

  const api = (() => {
    const nextId = (prefix, list, start) =>
      `${prefix}-${Math.max(start, ...list.map((x) => Number(x.id.split('-')[1]))) + 1}`

    return {
      login: (email) => {
        const u = { name: 'Store Owner', email }
        localStorage.setItem('cm_mock_user', JSON.stringify(u))
        setUser(u)
      },
      logout: () => {
        localStorage.removeItem('cm_mock_user')
        setUser(null)
      },

      addAccount: (data) =>
        setAccounts((list) => {
          const prefix = data.marketplace === 'Flipkart' ? 'acc_fk_' : 'acc_ms_'
          const n = list.filter((a) => a.marketplace === data.marketplace).length + 1
          return [
            ...list,
            {
              ...data,
              id: prefix + String(n).padStart(2, '0') + '_' + Date.now().toString(36),
              label: `${data.marketplace} Account ${n}`,
              connection: 'csv_only',
              lastSync: null,
              createdAt: new Date().toISOString().slice(0, 10),
            },
          ]
        }),
      updateAccount: (id, data) => setAccounts((list) => list.map((a) => (a.id === id ? { ...a, ...data } : a))),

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
      accountById: (id) => accounts.find((a) => a.id === id),
      catalogueById: (id) => catalogues.find((c) => c.id === id),
    }),
    [products, accounts, catalogues],
  )

  return (
    <AppContext.Provider value={{ user, accounts, products, catalogues, history, dupOverrides, ...api, ...helpers }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
