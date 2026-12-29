import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';
import CommandPalette from './CommandPalette';

const SIDEBAR_STORAGE_KEY = 'cf-sidebar-collapsed';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { to: '/resume-analyzer', label: 'Resume Studio', icon: FileText },
  { to: '/interview', label: 'Interview Lab', icon: Mic },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/profile', label: 'Settings', icon: User },
];

const ROUTE_TITLES = [
  { prefix: '/dashboard', title: 'Dashboard', subtitle: 'Executive Command Center' },
  { prefix: '/resume-analyzer', title: 'Resume Studio', subtitle: 'ATS Audit & AI Enhancer' },
  { prefix: '/interview', title: 'Interview Lab', subtitle: 'Voice-Ready Mock Practice' },
  { prefix: '/analytics', title: 'Analytics', subtitle: 'Performance & Skill Gaps' },
  { prefix: '/profile', title: 'Settings', subtitle: 'Account & Preferences' },
];

function getInitials(name, email) {
  const source = (name || email || 'CF').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function readCollapsedPref() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [collapsed, setCollapsed] = useState(() =>
    typeof window === 'undefined' ? false : readCollapsedPref()
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);

  const pageMeta = useMemo(() => {
    const match = ROUTE_TITLES.find((entry) => pathname.startsWith(entry.prefix));
    return match || { title: 'Workspace', subtitle: 'AI CareerForge' };
  }, [pathname]);

  const initials = getInitials(user?.name, user?.email);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage write errors
    }
  }, [collapsed]);

  // Close mobile drawer & dropdown on route change
  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (event.key === 'Escape') {
        setMobileOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close user menu on outside click
  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [userMenuOpen]);

  const handleLogout = async () => {
    setUserMenuOpen(false);
    setMobileOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={`no-print hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 z-40 border-r border-subtle bg-surface/90 backdrop-blur-xl transition-[width] duration-300 ease-out ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {/* Brand header */}
        <div
          className={`flex h-16 items-center border-b border-subtle/80 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link
            to="/dashboard"
            className="flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            aria-label="AI CareerForge Dashboard"
          >
            <BrandMark className="h-9 w-9" glow />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate font-display text-[15px] font-bold tracking-tight text-ink leading-tight">
                  CareerForge
                </p>
                <p className="truncate text-[10px] font-medium uppercase tracking-widest text-ink-muted leading-tight">
                  AI Studio
                </p>
              </div>
            )}
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-ink-muted">
              Workspace
            </p>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                className="relative block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              >
                {({ isActive }) => (
                  <div
                    className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-200 ${
                      collapsed ? 'justify-center px-0' : ''
                    } ${isActive ? 'text-ink' : 'text-ink-muted hover:text-ink hover:bg-surface-2/60'}`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="cf-sidebar-active"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 rounded-xl bg-brand-50/90 border border-brand-200/80 dark:bg-brand-500/15 dark:border-brand-400/25 shadow-sm"
                      />
                    )}
                    {isActive && (
                      <motion.span
                        layoutId="cf-sidebar-indicator"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand"
                      />
                    )}
                    <Icon
                      className={`relative z-10 h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive ? 'text-brand' : 'text-ink-muted'
                      }`}
                      aria-hidden="true"
                    />
                    {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
                  </div>
                )}
              </NavLink>
            );
          })}

          {/* Quick command button inside sidebar when expanded */}
          {!collapsed && (
            <div className="pt-4">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="group flex w-full items-center justify-between gap-2 rounded-xl border border-subtle bg-surface-2/55 px-3 py-2 text-xs text-ink-muted hover:border-strong hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              >
                <span className="inline-flex items-center gap-2">
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Quick jump...
                </span>
                <kbd className="rounded border border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px]">
                  ⌘K
                </kbd>
              </button>
            </div>
          )}
        </nav>

        {/* Bottom rail */}
        <div className="border-t border-subtle/80 p-3 space-y-2">
          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="flex w-full items-center justify-center rounded-xl p-2 text-ink-muted hover:bg-surface-2 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <div
            className={`flex items-center gap-2.5 rounded-xl bg-surface-2/65 border border-subtle/70 p-2 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-600 to-teal-500 text-xs font-bold text-white shadow-sm"
              aria-hidden="true"
            >
              {initials}
            </div>
            {!collapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink leading-tight">
                    {user?.name || 'Member'}
                  </p>
                  <p className="truncate text-[11px] text-ink-muted leading-tight mt-0.5">
                    {user?.targetRole || user?.email || 'Career workspace'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile glass drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            className="no-print fixed inset-0 z-50 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-canvas/75 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 400, damping: 36 }}
              className="relative flex h-full w-72 max-w-[85vw] flex-col glass-strong border-r border-subtle shadow-2xl"
            >
              <div className="flex h-16 items-center justify-between border-b border-subtle px-4">
                <Link to="/dashboard" className="flex items-center gap-2.5">
                  <BrandMark className="h-8 w-8" glow />
                  <span className="font-display text-base font-bold text-ink">CareerForge</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-2 text-ink-muted hover:bg-surface-2 hover:text-ink"
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.exact}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-brand-50 text-brand-700 border border-brand-200/80 dark:bg-brand-500/15 dark:text-brand-300 dark:border-brand-400/25'
                            : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                        }`
                      }
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>

              <div className="border-t border-subtle p-3 space-y-2">
                <div className="flex items-center gap-3 rounded-xl bg-surface-2/70 p-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-600 to-teal-500 text-xs font-bold text-white">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
                    <p className="truncate text-xs text-ink-muted">{user?.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 transition-colors"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main content area */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-[padding-left] duration-300 ease-out ${
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {/* Slim sticky command header */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-subtle/80 bg-canvas/80 backdrop-blur-xl px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl border border-subtle bg-surface-2/80 p-2 text-ink-2 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              aria-label="Open navigation menu"
            >
              <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-display text-base sm:text-lg font-bold tracking-tight text-ink">
                  {pageMeta.title}
                </h2>
                <span className="hidden sm:inline-flex badge-brand !py-0.5 !px-2 !text-[10px] font-semibold">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {pageMeta.subtitle}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {/* Cmd+K Search trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-subtle bg-surface-2/80 px-2.5 sm:px-3 text-xs text-ink-muted hover:border-strong hover:text-ink hover:bg-elevated transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              aria-label="Open command palette"
              title="Command palette (⌘K)"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline whitespace-nowrap">Command...</span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                ⌘K
              </kbd>
            </button>

            <ThemeToggle />

            {/* User dropdown */}
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                className="flex h-9 items-center gap-2 rounded-xl border border-subtle bg-surface-2/80 pl-1.5 pr-2 sm:pr-2.5 hover:border-strong hover:bg-elevated transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-brand-600 to-teal-500 text-[10px] font-bold text-white">
                  {initials}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate text-xs font-medium text-ink">
                  {user?.name?.split(' ')[0] || 'Account'}
                </span>
                <ChevronDown
                  className={`hidden sm:inline h-3.5 w-3.5 text-ink-muted transition-transform duration-200 ${
                    userMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {userMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    role="menu"
                    className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl glass-strong border border-subtle shadow-xl p-1.5"
                  >
                    <div className="border-b border-subtle/80 px-3 py-2.5 mb-1">
                      <p className="truncate text-sm font-semibold text-ink">
                        {user?.name || 'Member'}
                      </p>
                      <p className="truncate text-xs text-ink-muted">{user?.email}</p>
                    </div>
                    <Link
                      to="/profile"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors"
                    >
                      <User className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                      Profile &amp; Settings
                    </Link>
                    <Link
                      to="/analytics"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink transition-colors"
                    >
                      <BarChart3 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                      Career Analytics
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors mt-0.5"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign Out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main view slot */}
        <main id="main-content" className="flex-1 w-full">
          {children}
        </main>
      </div>

      {/* Global Command Palette */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
