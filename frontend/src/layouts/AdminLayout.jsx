import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Store, Package, UploadCloud, ScanSearch, History, Settings,
  Menu, X, Bell, LogOut, ChevronDown, Search, ListChecks, Tags, FilePlus2, FileSpreadsheet, Undo2, FileWarning, PlugZap,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import Logo from '../components/ui/Logo.jsx'

const nav = [
  { section: 'Overview', items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    section: 'Catalogue',
    items: [
      { to: '/new-catalogue', label: 'New Catalogue', icon: FilePlus2 },
      { to: '/templates', label: 'Platform Templates', icon: FileSpreadsheet },
      { to: '/products', label: 'Products', icon: Package },
      { to: '/categories', label: 'Saree Categories', icon: Tags },
    ],
  },
  {
    section: 'Marketplaces',
    items: [
      { to: '/accounts', label: 'Seller Accounts', icon: Store },
      { to: '/listings', label: 'Existing Listings', icon: ListChecks },
      { to: '/meesho-returns', label: 'Meesho Returns', icon: Undo2 },
      { to: '/bulk-upload', label: 'Bulk Upload', icon: UploadCloud },
      { to: '/duplicates', label: 'Duplicate Check', icon: ScanSearch },
      { to: '/history', label: 'Upload History', icon: History },
      { to: '/failed-qc', label: 'Failed QC', icon: FileWarning },
    ],
  },
  { section: 'Flipkart API', items: [{ to: '/flipkart-api', label: 'API Dashboard', icon: PlugZap }] },
  { section: 'System', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
]

function Sidebar({ onNavigate }) {
  const { accounts } = useApp()
  const active = accounts.filter((a) => a.status === 'active').length
  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center gap-2.5 px-4 pt-6 pb-5">
        <Logo />
        <div className="min-w-0">
          <p className="text-base leading-5 font-semibold whitespace-nowrap text-slate-900">Catalogue Manager</p>
          <p className="mt-0.5 truncate text-xs text-slate-500">Sarees for Flipkart and Meesho</p>
        </div>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4" aria-label="Main">
        {nav.map((group) => (
          <div key={group.section}>
            <p className="px-3 pb-1 text-xs font-semibold text-slate-400">{group.section}</p>
            <div className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `group flex items-center gap-2.5 rounded-md px-3 py-2 text-sm leading-5 font-semibold transition-colors duration-100 ${
                      isActive
                        ? 'bg-slate-100 text-slate-900 [&>svg]:text-indigo-600'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 [&>svg]:text-slate-400'
                    }`
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  {label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="p-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <p className="text-sm font-semibold text-slate-900">{active} of {accounts.length} seller accounts active</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${accounts.length ? (active / accounts.length) * 100 : 0}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-500">Saved in your own database</p>
        </div>
      </div>
    </div>
  )
}

// In-app notifications arrive with uploads (Phase 5). Until then the list is empty.
const notifications = []

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menu, setMenu] = useState(null) // 'notif' | 'user' | null
  const [q, setQ] = useState('')

  return (
    <div className="min-h-screen bg-white">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <Sidebar />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
            <button onClick={() => setMobileOpen(false)} className="absolute top-5 -right-10 text-white">
              <X className="h-6 w-6" />
            </button>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-8">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-50 lg:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <form
            className="relative hidden max-w-md flex-1 sm:block"
            onSubmit={(e) => {
              e.preventDefault()
              navigate(`/products?q=${encodeURIComponent(q)}`)
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Search products by name or SKU…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </form>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <button
                className="relative rounded-lg p-2.5 text-slate-500 hover:bg-slate-50"
                onClick={() => setMenu(menu === 'notif' ? null : 'notif')}
              >
                <Bell className="h-5 w-5" />
                {notifications.length > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />}
              </button>
              {menu === 'notif' && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <p className="px-2 py-1.5 text-sm font-semibold text-slate-700">Notifications</p>
                  {notifications.length === 0 && <p className="px-2 py-3 text-sm text-slate-500">No notifications yet.</p>}
                  {notifications.map((n) => (
                    <div key={n.text} className="flex gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.tone}`} />
                      <div>
                        <p className="text-sm text-slate-700">{n.text}</p>
                        <p className="text-xs text-slate-400">{n.time}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="relative">
              <button
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50"
                onClick={() => setMenu(menu === 'user' ? null : 'user')}
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-sm font-semibold text-slate-600">
                  {user?.name?.[0] || 'U'}
                </div>
                <span className="hidden text-sm font-semibold text-slate-700 sm:block">{user?.name}</span>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
              {menu === 'user' && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <p className="truncate px-3 py-2 text-xs text-slate-500">{user?.email}</p>
                  <button
                    className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => {
                      setMenu(null)
                      navigate('/settings')
                    }}
                  >
                    <Settings className="h-4 w-4" /> Settings
                  </button>
                  <button
                    className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                    onClick={async () => {
                      await logout()
                      navigate('/login')
                    }}
                  >
                    <LogOut className="h-4 w-4" /> Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-8" onClick={() => menu && setMenu(null)}>
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
