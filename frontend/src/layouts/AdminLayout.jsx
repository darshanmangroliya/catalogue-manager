import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Store, Package, UploadCloud, ScanSearch, Layers, Settings, Menu as MenuIcon, X, LogOut, ChevronDown, Search,
  ListChecks, Tags, FileSpreadsheet, Undo2, FileWarning, PlugZap, Plus, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import Logo from '../components/ui/Logo.jsx'
import Menu from '../components/ui/Menu.jsx'
import { useDialog } from '../components/ui/useDialog.js'

// In the order of a working day: make and track, then check and fix, then the accounts, then what is set up once.
const nav = [
  {
    section: 'Daily work',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/catalogues', label: 'Catalogues', icon: Layers },
      { to: '/products', label: 'Products', icon: Package },
      { to: '/bulk-upload', label: 'Bulk Upload', icon: UploadCloud },
    ],
  },
  {
    section: 'Check and fix',
    items: [
      { to: '/duplicates', label: 'Duplicate Check', icon: ScanSearch },
      { to: '/failed-qc', label: 'Failed QC', icon: FileWarning },
      { to: '/meesho-returns', label: 'Meesho Returns', icon: Undo2 },
    ],
  },
  {
    section: 'Marketplaces',
    items: [
      { to: '/accounts', label: 'Seller Accounts', icon: Store },
      { to: '/listings', label: 'Existing Listings', icon: ListChecks },
      { to: '/flipkart-api', label: 'Flipkart API', icon: PlugZap },
    ],
  },
  {
    section: 'Setup',
    items: [
      { to: '/templates', label: 'Platform Templates', icon: FileSpreadsheet },
      { to: '/categories', label: 'Saree Categories', icon: Tags },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
]

const NARROW_KEY = 'cm.sidebar'
const TITLES = [...nav.flatMap((g) => g.items), { to: '/new-catalogue', label: 'New Catalogue' }]

function Sidebar({ narrow = false, onNavigate, onToggle, onClose }) {
  return (
    <div className="flex h-full flex-col bg-indigo-900 pr-2 text-indigo-100">
      <span className="zari-edge absolute inset-y-0 right-0 w-2" aria-hidden="true" />
      <div className={`flex h-14 items-center gap-2.5 ${narrow ? 'justify-center' : 'px-4'}`}>
        <Logo className="h-7 w-7" />
        {!narrow && <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-white">Catalogue Manager</p>}
        {onClose && <button type="button" onClick={onClose} aria-label="Close the menu" className="cursor-pointer rounded-md p-2 text-indigo-200 hover:bg-indigo-800 hover:text-white"><X className="h-5 w-5" /></button>}
      </div>
      <div className="px-3 pt-1 pb-3">
        <NavLink to="/new-catalogue" onClick={onNavigate} title={narrow ? 'New catalogue' : undefined} aria-label={narrow ? 'New catalogue' : undefined}
          className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-white text-sm font-semibold text-indigo-800 transition-colors duration-100 hover:bg-indigo-100">
          <Plus className="h-4 w-4" /> {!narrow && 'New catalogue'}
        </NavLink>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-3 [scrollbar-color:var(--color-indigo-700)_transparent] [scrollbar-width:thin]" aria-label="Main">
        {nav.map((group, i) => (
          <div key={group.section} className={i ? (narrow ? 'mt-2 border-t border-indigo-800 pt-2' : 'mt-4') : ''}>
            {!narrow && <p className="px-2.5 pb-1 text-xs font-medium text-indigo-300">{group.section}</p>}
            {group.items.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={onNavigate}
                title={narrow ? label : undefined}
                aria-label={narrow ? label : undefined}
                className={({ isActive }) =>
                  `flex h-8.5 items-center gap-2.5 rounded-md text-sm font-medium transition-colors duration-100 max-lg:h-11 ${narrow ? 'justify-center' : 'px-2.5'} ${
                    isActive ? 'bg-indigo-700 text-white' : 'text-indigo-100 hover:bg-indigo-800 hover:text-white [&>svg]:text-indigo-300'
                  }`
                }
              >
                <Icon className="h-[17px] w-[17px] shrink-0" />
                {!narrow && label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      {onToggle && (
        <div className="px-3 pb-3">
          <button type="button" onClick={onToggle} aria-label={narrow ? 'Widen the menu' : 'Narrow the menu'} title={narrow ? 'Widen the menu' : undefined}
            className={`flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-md text-sm text-indigo-200 hover:bg-indigo-800 hover:text-white ${narrow ? 'justify-center' : 'px-2.5'}`}>
            {narrow ? <PanelLeftOpen className="h-[17px] w-[17px]" /> : <><PanelLeftClose className="h-[17px] w-[17px]" /> Narrow the menu</>}
          </button>
        </div>
      )}
    </div>
  )
}

function MobileMenu({ onClose }) {
  const box = useRef(null)
  useDialog(true, onClose, box)
  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div className="absolute inset-0 bg-slate-950/50" onClick={onClose} />
      <div ref={box} role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} className="absolute inset-y-0 left-0 w-72 max-w-[85vw] outline-none">
        <Sidebar onNavigate={onClose} onClose={onClose} />
      </div>
    </div>
  )
}

// One search for the whole app. Enter opens Products, or Catalogues when it is an NC- code.
function GlobalSearch({ autoFocus, onDone }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef(null)
  const text = q.trim()
  const go = (page) => {
    navigate(`${page}?q=${encodeURIComponent(text)}`)
    setQ('')
    setOpen(false)
    input.current?.blur()
    onDone?.()
  }
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <form
      role="search"
      className="relative w-full max-w-md"
      onSubmit={(e) => { e.preventDefault(); if (text) go(/^nc-/i.test(text) ? '/catalogues' : '/products') }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); onDone?.() } }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input ref={input} className="input py-1.5 pr-16 pl-9" placeholder="Find a product, SKU or NC- code" aria-label="Find a product, SKU or NC- code" autoFocus={autoFocus}
        value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true) }} />
      {!q && <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-slate-200 px-1.5 font-sans text-xs text-slate-400 lg:block">Ctrl K</kbd>}
      {open && text && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {[['/products', Package, 'products'], ['/catalogues', Layers, 'catalogues']].map(([page, Icon, what]) => (
            <button key={page} type="button" onClick={() => go(page)} className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-100">
              <Icon className="h-4 w-4 shrink-0 text-slate-400" /> <span className="truncate">Search {what} for <b>{text}</b></span>
            </button>
          ))}
        </div>
      )}
    </form>
  )
}

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [narrow, setNarrow] = useState(() => localStorage.getItem(NARROW_KEY) === 'narrow')

  useLayoutEffect(() => {
    document.documentElement.dataset.sidebar = narrow ? 'narrow' : 'wide'
  }, [narrow])
  const toggle = () => setNarrow((x) => { localStorage.setItem(NARROW_KEY, x ? 'wide' : 'narrow'); return !x })

  const here = TITLES.find((t) => pathname === t.to || pathname.startsWith(`${t.to}/`))?.label
  useEffect(() => { document.title = here ? `${here} | Catalogue Manager` : 'Catalogue Manager' }, [here])

  return (
    <div className="min-h-screen bg-slate-50">
      <a href="#main" className="btn-primary fixed top-2 left-2 z-[90] -translate-y-20 focus:translate-y-0">Skip to the page</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-(--sidebar-w) transition-[width] duration-150 lg:block">
        <Sidebar narrow={narrow} onToggle={toggle} />
      </aside>
      {mobileOpen && <MobileMenu onClose={() => setMobileOpen(false)} />}

      <div className="transition-[padding] duration-150 lg:pl-(--sidebar-w)">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:px-6 lg:px-8">
          {searching ? (
            <>
              <GlobalSearch autoFocus onDone={() => setSearching(false)} />
              <button type="button" className="btn-icon" onClick={() => setSearching(false)} aria-label="Close the search"><X className="h-5 w-5" /></button>
            </>
          ) : (
            <>
              <button type="button" className="btn-icon lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Show the menu"><MenuIcon className="h-5 w-5" /></button>
              <Link to="/dashboard" className="sm:hidden" aria-label="Go to the dashboard"><Logo className="h-7 w-7" /></Link>
              <div className="hidden flex-1 sm:block"><GlobalSearch /></div>
              <div className="ml-auto flex items-center gap-1">
                <button type="button" className="btn-icon sm:hidden" onClick={() => setSearching(true)} aria-label="Search"><Search className="h-5 w-5" /></button>
                <Menu label={`Your account, ${user?.name || user?.email || ''}`} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-100"
                  items={[
                    { label: 'Settings', icon: Settings, onClick: () => navigate('/settings') },
                    { label: 'Log out', icon: LogOut, danger: true, onClick: async () => { await logout(); navigate('/login') } },
                  ]}>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-800">{user?.name?.[0] || 'U'}</span>
                  <span className="hidden text-sm font-medium text-slate-700 sm:block">{user?.name}</span>
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </Menu>
              </div>
            </>
          )}
        </header>
        <main id="main" tabIndex={-1} className="mx-auto max-w-[90rem] px-4 py-5 outline-none sm:px-6 lg:px-8 lg:py-6">
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
