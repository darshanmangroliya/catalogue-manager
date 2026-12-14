// Helpers for the screen tests: start the whole app (login check, sidebar, routes) at one address, signed in
// with test data, the way a person opens a page in the browser.
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../../src/App.jsx'
import { AuthProvider } from '../../src/context/AuthContext.jsx'
import { AppProvider } from '../../src/context/AppContext.jsx'
import { ToastProvider } from '../../src/context/ToastContext.jsx'
import { authApi } from '../../src/api/auth.js'
import { accountsApi } from '../../src/api/accounts.js'

export const owner = { id: 'u1', name: 'Store Owner', email: 'owner@example.com', role: 'owner' }

let n = 0
export function account(patch = {}) {
  n += 1
  const marketplace = patch.marketplace || 'Meesho'
  const storeName = patch.storeName || `${marketplace} Store ${n}`
  return {
    id: `acc${n}`,
    marketplace,
    storeName,
    label: `${storeName} (${marketplace})`,
    sellerId: `SID${n}`,
    email: `store${n}@example.com`,
    status: 'active',
    connection: 'csv_only',
    credentials: { configured: false },
    createdAt: '2026-12-01T10:00:00.000Z',
    ...patch,
  }
}

// signedIn: false shows the login page; setupRequired: true is the first run (no owner account yet);
// offline: true is a backend that does not answer. accounts: the seller accounts, or an Error if they fail to load.
export async function renderApp(route, { signedIn = true, setupRequired = false, offline = false, accounts = [] } = {}) {
  if (offline) authApi.status.mockRejectedValue(new Error('Network Error'))
  else authApi.status.mockResolvedValue({ setupRequired })
  authApi.me.mockImplementation(() => (signedIn ? Promise.resolve(owner) : Promise.reject(new Error('401'))))
  if (accounts instanceof Error) accountsApi.list.mockRejectedValueOnce(accounts).mockResolvedValue([])
  else accountsApi.list.mockResolvedValue(accounts)
  const utils = render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <AuthProvider>
          <AppProvider>
            <App />
          </AppProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  )
  // Wait until the login check is done and the page (or the login form) shows.
  await screen.findByRole('heading', { level: 1 })
  return utils
}

// An error the way axios gives it, with the API's { error: { message, fields } } body.
export function apiFailure(status, error, extra = {}) {
  const err = new Error(error.message)
  err.response = { status, data: { error, ...extra }, headers: {} }
  return err
}
