import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  CornerDownLeft,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Mic,
  Moon,
  Search,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const GROUP_ORDER = ['Navigate', 'Quick Actions', 'Preferences'];

function fuzzyMatch(query, text) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = text.toLowerCase();
  if (haystack.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < haystack.length && qi < q.length; i += 1) {
    if (haystack[i] === q[qi]) qi += 1;
  }
  return qi === q.length;
}

export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const { isAuthenticated, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);

  const commands = useMemo(() => {
    const items = [
      {
        id: 'nav-dashboard',
        group: 'Navigate',
        label: 'Dashboard',
        hint: 'Career readiness overview & recent activity',
        keywords: 'home overview kpi readiness',
        icon: LayoutDashboard,
        action: () => navigate('/dashboard'),
      },
      {
        id: 'nav-resume',
        group: 'Navigate',
        label: 'Resume Analyzer',
        hint: 'ATS scoring, AI enhancer & cover letters',
        keywords: 'pdf ats keywords cover letter enhancer rescore',
        icon: FileText,
        action: () => navigate('/resume-analyzer'),
      },
      {
        id: 'nav-interview',
        group: 'Navigate',
        label: 'Interview Simulator',
        hint: 'Practice role-specific AI mock interviews',
        keywords: 'mock voice practice questions speech',
        icon: Mic,
        action: () => navigate('/interview'),
      },
      {
        id: 'nav-analytics',
        group: 'Navigate',
        label: 'Analytics',
        hint: 'Score trends, radar chart & skill gaps',
        keywords: 'charts insights trends weak areas csv export',
        icon: BarChart3,
        action: () => navigate('/analytics'),
      },
      {
        id: 'nav-profile',
        group: 'Navigate',
        label: 'Profile & Settings',
        hint: 'Account details, theme & security',
        keywords: 'account password settings role',
        icon: User,
        action: () => navigate('/profile'),
      },
      {
        id: 'nav-landing',
        group: 'Navigate',
        label: 'Marketing Home',
        hint: 'View the AI CareerForge landing page',
        keywords: 'landing public showcase',
        icon: Home,
        action: () => navigate('/'),
      },
      {
        id: 'action-analyze',
        group: 'Quick Actions',
        label: 'Analyze a New Resume',
        hint: 'Upload PDF & compare against a job description',
        keywords: 'upload scan new resume ats',
        icon: Sparkles,
        shortcut: 'R',
        action: () => navigate('/resume-analyzer'),
      },
      {
        id: 'action-interview',
        group: 'Quick Actions',
        label: 'Start Mock Interview Session',
        hint: 'Configure role, level & tailored questions',
        keywords: 'launch start new interview practice',
        icon: Mic,
        shortcut: 'I',
        action: () => navigate('/interview'),
      },
      {
        id: 'pref-theme',
        group: 'Preferences',
        label: isDark ? 'Switch to Porcelain Light Theme' : 'Switch to Obsidian Dark Theme',
        hint: isDark ? 'Currently using Obsidian Dark' : 'Currently using Porcelain Light',
        keywords: 'theme dark light mode appearance color',
        icon: isDark ? Sun : Moon,
        action: () => toggleTheme(),
      },
    ];

    if (isAuthenticated) {
      items.push({
        id: 'pref-logout',
        group: 'Preferences',
        label: 'Sign Out',
        hint: 'End your active session on this device',
        keywords: 'logout exit sign out',
        icon: LogOut,
        danger: true,
        action: async () => {
          await logout();
          navigate('/');
        },
      });
    }

    return items;
  }, [isDark, isAuthenticated, navigate, toggleTheme, logout]);

  const filtered = useMemo(
    () => commands.filter((cmd) => fuzzyMatch(query, `${cmd.label} ${cmd.hint} ${cmd.keywords}`)),
    [commands, query]
  );

  const grouped = useMemo(() => {
    const map = new Map();
    GROUP_ORDER.forEach((group) => map.set(group, []));
    filtered.forEach((cmd) => {
      if (!map.has(cmd.group)) map.set(cmd.group, []);
      map.get(cmd.group).push(cmd);
    });
    return Array.from(map.entries()).filter(([, items]) => items.length > 0);
  }, [filtered]);

  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
        return;
      }
      if (filtered.length === 0) return;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const chosen = filtered[activeIndex];
        if (chosen) {
          onClose?.();
          chosen.action();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, filtered, activeIndex, onClose]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  let flatCursor = -1;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="no-print fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-canvas/70 backdrop-blur-sm"
          />

          {/* Modal panel */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl glass-strong shadow-2xl border border-subtle dark:border-white/10"
          >
            {/* Subtle top hairline shimmer */}
            <div
              aria-hidden="true"
              className="h-px w-full bg-gradient-to-r from-transparent via-brand/60 to-transparent"
            />

            {/* Search input */}
            <div className="flex items-center gap-3 border-b border-subtle px-4 py-3.5">
              <Search className="h-[18px] w-[18px] shrink-0 text-ink-muted" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pages, actions, or theme..."
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
                aria-label="Search commands"
              />
              <kbd className="hidden sm:inline-flex items-center rounded-md border border-subtle bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div className="max-h-[55vh] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-ink-2">No matching commands</p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Try searching for &ldquo;resume&rdquo;, &ldquo;interview&rdquo;, or &ldquo;theme&rdquo;.
                  </p>
                </div>
              ) : (
                grouped.map(([group, items]) => (
                  <div key={group} className="mb-2 last:mb-0">
                    <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      {group}
                    </p>
                    <div className="space-y-0.5">
                      {items.map((cmd) => {
                        flatCursor += 1;
                        const currentIndex = flatCursor;
                        const isActive = currentIndex === activeIndex;
                        const Icon = cmd.icon;

                        return (
                          <button
                            key={cmd.id}
                            ref={(el) => {
                              itemRefs.current[currentIndex] = el;
                            }}
                            type="button"
                            onMouseEnter={() => setActiveIndex(currentIndex)}
                            onClick={() => {
                              onClose?.();
                              cmd.action();
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                              isActive
                                ? cmd.danger
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'bg-brand-50 text-ink dark:bg-brand-500/15'
                                : cmd.danger
                                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                  : 'text-ink-2 hover:text-ink'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                  isActive
                                    ? cmd.danger
                                      ? 'border-rose-400/40 bg-rose-500/15 text-rose-500'
                                      : 'border-brand/35 bg-brand/15 text-brand'
                                    : 'border-subtle bg-surface-2/80 text-ink-muted'
                                }`}
                              >
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium leading-tight">
                                  {cmd.label}
                                </p>
                                <p className="truncate text-xs text-ink-muted mt-0.5">
                                  {cmd.hint}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {cmd.shortcut && (
                                <kbd className="rounded-md border border-subtle bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                  {cmd.shortcut}
                                </kbd>
                              )}
                              {isActive && (
                                <CornerDownLeft
                                  className="h-3.5 w-3.5 text-brand"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer hints */}
            <div className="flex items-center justify-between border-t border-subtle bg-surface-2/40 px-4 py-2 text-[11px] text-ink-muted">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-subtle bg-surface px-1 font-mono text-[10px]">
                    ↑↓
                  </kbd>
                  navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-subtle bg-surface px-1 font-mono text-[10px]">
                    ↵
                  </kbd>
                  select
                </span>
              </div>
              <span className="font-mono text-[10px] opacity-80">AI CareerForge</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
