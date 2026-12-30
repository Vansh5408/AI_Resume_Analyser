import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';

const MARKETING_LINKS = [
  { id: 'features', to: '/#features', label: 'Features' },
  { id: 'workflow', to: '/#workflow', label: 'How It Works' },
  { id: 'transparency', to: '/#transparency', label: 'AI Engine' },
];

const SECTION_IDS = new Set(MARKETING_LINKS.map((item) => item.id));
const SCROLL_SPY_OFFSET = 180;
const NAV_LOCK_MS = 1200;

export default function Navbar() {
  const { isAuthenticated, loading, logout } = useAuth();
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState('');
  const lockUntilRef = useRef(0);
  const mobileScrollTimerRef = useRef(null);

  useEffect(() => {
    setMobileOpen(false);
    if (mobileScrollTimerRef.current !== null) {
      window.clearTimeout(mobileScrollTimerRef.current);
      mobileScrollTimerRef.current = null;
    }
  }, [pathname]);

  useEffect(() => {
    return () => {
      if (mobileScrollTimerRef.current !== null) {
        window.clearTimeout(mobileScrollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (pathname !== '/') {
      setActiveSection('');
      lockUntilRef.current = 0;
      return undefined;
    }

    const initialHashId = hash ? hash.slice(1) : '';
    if (SECTION_IDS.has(initialHashId)) {
      setActiveSection(initialHashId);
      lockUntilRef.current = Date.now() + NAV_LOCK_MS;
    }

    let rafId = null;

    const syncSectionFromScroll = () => {
      rafId = null;
      if (window.location.pathname !== '/') return;
      if (Date.now() < lockUntilRef.current) return;

      let current = '';
      if (window.scrollY >= 80) {
        for (const item of MARKETING_LINKS) {
          const el = document.getElementById(item.id);
          if (el && el.getBoundingClientRect().top <= SCROLL_SPY_OFFSET) {
            current = item.id;
          }
        }
      }

      setActiveSection((prev) => (prev === current ? prev : current));
      const nextHash = current ? `#${current}` : '';
      if (window.location.hash !== nextHash) {
        const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
        window.history.replaceState(null, '', nextUrl);
      }
    };

    const scheduleSync = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(syncSectionFromScroll);
      }
    };

    const unlockSpy = () => {
      if (Date.now() < lockUntilRef.current) {
        lockUntilRef.current = 0;
        scheduleSync();
      }
    };

    const onKeyScroll = (event) => {
      if (
        ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)
      ) {
        unlockSpy();
      }
    };

    // Only sync immediately when there is no target hash pending ScrollToTop
    if (!SECTION_IDS.has(initialHashId)) {
      scheduleSync();
    }

    const onSectionNav = (event) => {
      const id = event?.detail;
      if (SECTION_IDS.has(id)) {
        setActiveSection(id);
        lockUntilRef.current = Date.now() + NAV_LOCK_MS;
      }
    };

    window.addEventListener('scroll', scheduleSync, { passive: true });
    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('wheel', unlockSpy, { passive: true });
    window.addEventListener('touchstart', unlockSpy, { passive: true });
    window.addEventListener('keydown', onKeyScroll);
    window.addEventListener('careerforge:section-nav', onSectionNav);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('wheel', unlockSpy);
      window.removeEventListener('touchstart', unlockSpy);
      window.removeEventListener('keydown', onKeyScroll);
      window.removeEventListener('careerforge:section-nav', onSectionNav);
    };
  }, [pathname, hash]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/');
  };

  const handleSectionClick = (event, item, fromMobile = false) => {
    if (pathname !== '/') {
      if (fromMobile) setMobileOpen(false);
      return;
    }
    event.preventDefault();
    setActiveSection(item.id);
    lockUntilRef.current = Date.now() + NAV_LOCK_MS;
    const nextUrl = `${window.location.pathname}${window.location.search}#${item.id}`;
    window.history.replaceState(null, '', nextUrl);
    const scrollToTarget = () => {
      document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (mobileScrollTimerRef.current !== null) {
      window.clearTimeout(mobileScrollTimerRef.current);
      mobileScrollTimerRef.current = null;
    }
    if (fromMobile) {
      setMobileOpen(false);
      mobileScrollTimerRef.current = window.setTimeout(() => {
        mobileScrollTimerRef.current = null;
        scrollToTarget();
      }, 220);
    } else {
      scrollToTarget();
    }
  };

  return (
    <header className="no-print sticky top-0 z-50 px-3 sm:px-6 pt-3 pb-2 pointer-events-none">
      <nav
        aria-label="Primary navigation"
        className={`pointer-events-auto mx-auto max-w-6xl rounded-2xl transition-all duration-300 ${
          scrolled
            ? 'glass-strong shadow-glass border border-subtle/90 dark:border-white/10'
            : 'glass border border-subtle/60 dark:border-white/[0.07]'
        }`}
      >
        <div className="flex h-14 items-center justify-between gap-4 px-3.5 sm:px-5">
          {/* Logo */}
          <Link
            to="/"
            className="flex items-center gap-2.5 shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            aria-label="AI CareerForge Home"
          >
            <BrandMark className="h-8 w-8" glow />
            <span className="font-display text-[15px] font-bold tracking-tight text-ink">
              AI <span className="gradient-text">CareerForge</span>
            </span>
          </Link>

          {/* Center links */}
          <div className="hidden md:flex items-center gap-1">
            {MARKETING_LINKS.map((item) => {
              const isActive = pathname === '/' && activeSection === item.id;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={(event) => handleSectionClick(event, item)}
                  aria-current={isActive ? 'location' : undefined}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-brand bg-brand-50 dark:bg-brand-500/15'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-2/70'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          {/* Right actions */}
          <div className="hidden md:flex items-center gap-2">
            <ThemeToggle />

            {loading ? (
              <div className="flex items-center gap-2" aria-hidden="true">
                <div className="h-8 w-16 shimmer rounded-lg" />
                <div className="h-9 w-28 shimmer rounded-xl" />
              </div>
            ) : isAuthenticated ? (
              <>
                <Link to="/dashboard" className="btn-primary !py-2 !px-4 text-xs sm:text-sm">
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  Workspace
                </Link>
              </>
            ) : (
              <>
                <NavLink
                  to="/login"
                  className={({ isActive }) =>
                    `btn-ghost !py-2 !px-3.5 text-sm ${
                      isActive ? 'text-brand bg-brand-50 dark:bg-brand-500/15' : ''
                    }`
                  }
                >
                  Log in
                </NavLink>
                <Link to="/register" className="btn-primary !py-2 !px-4 text-sm">
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>

          {/* Mobile controls */}
          <div className="flex md:hidden items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              aria-controls="public-mobile-menu"
              className="rounded-xl border border-subtle bg-surface-2/80 p-2 text-ink-2 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            >
              {mobileOpen ? (
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              id="public-mobile-menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-subtle/80 md:hidden"
            >
              <div className="space-y-1 p-3">
                {MARKETING_LINKS.map((item) => {
                  const isActive = pathname === '/' && activeSection === item.id;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={(event) => handleSectionClick(event, item, true)}
                      aria-current={isActive ? 'location' : undefined}
                      className={`block rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive
                          ? 'text-brand bg-brand-50 dark:bg-brand-500/15'
                          : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}

                <div className="my-2 border-t border-subtle/70 pt-2 flex flex-col gap-2">
                  {isAuthenticated ? (
                    <>
                      <Link to="/dashboard" className="btn-primary w-full text-sm">
                        <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                        Open Workspace
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="btn-ghost w-full text-sm text-rose-600 dark:text-rose-400"
                      >
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                        Sign Out
                      </button>
                    </>
                  ) : (
                    <>
                      <Link to="/login" className="btn-secondary w-full text-sm">
                        Log in
                      </Link>
                      <Link to="/register" className="btn-primary w-full text-sm">
                        Get Started Free
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>
    </header>
  );
}
