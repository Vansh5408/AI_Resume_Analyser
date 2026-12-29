import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Home, LayoutDashboard, ArrowLeft, Compass } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PageTransition from '../components/PageTransition';

export default function NotFound() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <PageTransition className="relative min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-16 overflow-hidden bg-canvas bg-grid-pattern">
      {/* Ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[460px] h-[460px] rounded-full bg-brand/15 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute translate-x-28 translate-y-16 w-[300px] h-[300px] rounded-full bg-teal/15 blur-[90px]"
      />

      <div className="relative text-center max-w-lg mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass border border-subtle text-[11px] font-mono uppercase tracking-widest text-ink-muted mb-6"
        >
          <Compass className="w-3.5 h-3.5 text-brand" />
          ERR_ROUTE_NOT_FOUND
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="relative mb-4 select-none"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 font-mono text-[7rem] sm:text-[10rem] font-extrabold leading-none tracking-[-0.06em] text-brand/25 blur-2xl"
          >
            404
          </span>
          <h1 className="relative font-mono text-[7rem] sm:text-[10rem] font-extrabold leading-none tracking-[-0.06em] gradient-text">
            404
          </h1>
        </motion.div>

        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-ink mb-3">
          This page slipped off the map
        </h2>
        <p className="text-sm sm:text-base text-ink-2 leading-relaxed mb-9 max-w-md mx-auto">
          The route you&apos;re looking for doesn&apos;t exist, was renamed, or moved to another corner of the studio.
        </p>

        <div className="flex flex-wrap gap-3 justify-center">
          {isAuthenticated ? (
            <Link to="/dashboard" className="btn-primary inline-flex items-center gap-2 px-6">
              <LayoutDashboard className="w-4 h-4" />
              Dashboard
            </Link>
          ) : (
            <Link to="/" className="btn-primary inline-flex items-center gap-2 px-6">
              <Home className="w-4 h-4" />
              Back to Home
            </Link>
          )}

          {isAuthenticated && (
            <Link to="/" className="btn-secondary inline-flex items-center gap-2 px-5">
              <Home className="w-4 h-4" />
              Landing
            </Link>
          )}

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn-ghost inline-flex items-center gap-2 px-4"
          >
            <ArrowLeft className="w-4 h-4" />
            Go Back
          </button>
        </div>
      </div>
    </PageTransition>
  );
}
