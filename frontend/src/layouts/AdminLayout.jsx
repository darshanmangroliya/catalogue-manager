import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Store, Package, PlusSquare, Layers, UploadCloud, ScanSearch, History, Settings,
  Menu, X, Bell, LogOut, ChevronDown, Search, FlaskConical, ListChecks,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'

const nav = [
  { section: 'Overview', items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    section: 'Catalogue',
    items: [
      { to: '/products', label: 'Products', icon: Package },
      { to: '/catalogues/new', label: 'Create Catalogue', icon: PlusSquare },
      { to: '/catalogues', label: 'Catalogues', icon: Layers, end: true },
    ],
  },
  {
    section: 'Marketplaces',
    items: [
      { to: '/accounts', label: 'Seller Accounts', icon: Store },
      { to: '/listings', label: 'Existing Listings', icon: ListChecks },
      { to: '/bulk-upload', label: 'Bulk Upload', icon: UploadCloud },
      { to: '/duplicates', label: 'Duplicate Detection', icon: ScanSearch },
      { to: '/history', label: 'Upload History', icon: History },
    ],
  },
  { section: 'System', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
]

function Sidebar({ onNavigate }) {
  const { accounts } = useApp()
  const active = accounts.filter((a) => a.status === 'active').length
  return (
    <div className="flex h-full flex-col bg-slate-900 text-slate-300">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500 font-bold text-white">CM</div>
        <div>
          <p className="text-sm font-semibold text-white">Catalogue Manager</p>
          <p className="text-xs text-slate-400">Flipkart · Meesho</p>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {nav.map((group) => (
          <div key={group.section}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{group.section}</p>
            {group.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4.5 w-4.5" />
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="m-3 rounded-lg bg-slate-800 p-3 text-xs">
        <p className="font-medium text-white">{active} of {accounts.length} accounts active</p>
        <p className="mt-0.5 text-slate-400">Stored in your local database</p>
      </div>
    </div>
  )
}

// Pages that still run on in-memory sample data. They move to the database in Phases 5 and 6.
const SAMPLE_DATA_PAGES = ['/dashboard', '/history']

const notifications = [
  { text: 'Flipkart Account 3: catalogue file rejected (CAT-2008)', time: '2h ago', tone: 'bg-red-500' },
  { text: '2 uploads waiting for your confirmation', time: '5h ago', tone: 'bg-yellow-500' },
  { text: 'Possible duplicate found for CAT-2009 in Flipkart Account 1', time: '1d ago', tone: 'bg-amber-500' },
]

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const sampleData = SAMPLE_DATA_PAGES.some((p) => pathname.startsWith(p))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menu, setMenu] = useState(null) // 'notif' | 'user' | null
  const [q, setQ] = useState('')

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <Sidebar />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64">
            <Sidebar onNavigate={() => setMobileOpen(false)} />
            <button onClick={() => setMobileOpen(false)} className="absolute top-5 -right-10 text-white">
              <X className="h-6 w-6" />
            </button>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <form
            className="relative hidden max-w-md flex-1 sm:block"
            onSubmit={(e) => {
              e.preventDefault()
              navigate(`/catalogues?q=${encodeURIComponent(q)}`)
            }}
          >
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="input bg-slate-50 pl-9"
              placeholder="Search catalogues by name or SKU…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </form>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <button
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                onClick={() => setMenu(menu === 'notif' ? null : 'notif')}
              >
                <Bell className="h-5 w-5" />
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />
              </button>
              {menu === 'notif' && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <p className="px-2 py-1.5 text-xs font-semibold text-slate-500 uppercase">Notifications</p>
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
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100"
                onClick={() => setMenu(menu === 'user' ? null : 'user')}
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
                  {user?.name?.[0] || 'U'}
                </div>
                <span className="hidden text-sm font-medium text-slate-700 sm:block">{user?.name}</span>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
              {menu === 'user' && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <p className="truncate px-3 py-2 text-xs text-slate-500">{user?.email}</p>
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    onClick={() => {
                      setMenu(null)
                      navigate('/settings')
                    }}
                  >
                    <Settings className="h-4 w-4" /> Settings
                  </button>
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"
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
        <main className="mx-auto max-w-7xl p-4 sm:p-6" onClick={() => menu && setMenu(null)}>
          {sampleData && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <FlaskConical className="h-4 w-4 shrink-0" />
              This page still shows sample data. Uploads and dashboard numbers move to your database in Phases 5 and 6. Seller accounts, products, catalogues, listings and duplicate checks are real.
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
