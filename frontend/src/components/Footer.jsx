import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';

export default function Footer() {
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();

  const handleSectionClick = (event, id) => {
    if (pathname !== '/') return;
    event.preventDefault();
    const nextUrl = `${window.location.pathname}${window.location.search}#${id}`;
    window.history.replaceState(null, '', nextUrl);
    window.dispatchEvent(new CustomEvent('careerforge:section-nav', { detail: id }));
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <footer className="no-print mt-auto border-t border-subtle bg-surface/65 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          {/* Brand column */}
          <div className="md:col-span-5 space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <BrandMark className="h-8 w-8" />
              <span className="font-display text-base font-bold tracking-tight text-ink">
                AI CareerForge
              </span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-ink-muted">
              Precision ATS resume audits, tailored cover letter drafts, and voice-ready mock
              interviews engineered to help candidates move from application to offer.
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-subtle bg-surface-2/80 px-3 py-1.5 text-xs text-ink-2">
              <ShieldCheck className="h-3.5 w-3.5 text-teal" aria-hidden="true" />
              Live AI + Automatic Smart Heuristic Fallback
            </div>
          </div>

          {/* Product links */}
          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-ink-muted">
              Product
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  to="/#features"
                  onClick={(event) => handleSectionClick(event, 'features')}
                  className="text-ink-2 hover:text-ink transition-colors"
                >
                  Features
                </Link>
              </li>
              <li>
                <Link
                  to="/#workflow"
                  onClick={(event) => handleSectionClick(event, 'workflow')}
                  className="text-ink-2 hover:text-ink transition-colors"
                >
                  Workflow
                </Link>
              </li>
              <li>
                <Link
                  to="/#transparency"
                  onClick={(event) => handleSectionClick(event, 'transparency')}
                  className="text-ink-2 hover:text-ink transition-colors"
                >
                  Scoring Engine
                </Link>
              </li>
            </ul>
          </div>

          {/* Account / Workspace links */}
          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-ink-muted">
              {isAuthenticated ? 'Workspace' : 'Account'}
            </h3>
            <ul className="space-y-2 text-sm">
              {isAuthenticated ? (
                <>
                  <li>
                    <Link to="/dashboard" className="text-ink-2 hover:text-ink transition-colors">
                      Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/resume-analyzer"
                      className="text-ink-2 hover:text-ink transition-colors"
                    >
                      Resume Studio
                    </Link>
                  </li>
                  <li>
                    <Link to="/interview" className="text-ink-2 hover:text-ink transition-colors">
                      Interview Lab
                    </Link>
                  </li>
                  <li>
                    <Link to="/analytics" className="text-ink-2 hover:text-ink transition-colors">
                      Analytics
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link to="/login" className="text-ink-2 hover:text-ink transition-colors">
                      Log in
                    </Link>
                  </li>
                  <li>
                    <Link to="/register" className="text-ink-2 hover:text-ink transition-colors">
                      Create account
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Transparency note */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-ink-muted">
              Transparency
            </h3>
            <p className="text-xs leading-relaxed text-ink-muted">
              Every generated result indicates whether it came from live OpenAI analysis or our
              deterministic fallback engine. Always review tailored resumes and cover letters
              before sending.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-subtle/80 pt-6 text-xs text-ink-muted">
          <p>&copy; {new Date().getFullYear()} AI CareerForge. All rights reserved.</p>
          <p className="font-mono text-[11px] opacity-80">Built for clarity, speed &amp; signal</p>
        </div>
      </div>
    </footer>
  );
}
