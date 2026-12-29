import { useState, useEffect } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { HiOutlineMenu, HiOutlineX } from 'react-icons/hi';
import { FiLogOut, FiUser } from 'react-icons/fi';
import BrandMark from './BrandMark';

const NAV_LINKS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/resume-analyzer', label: 'Resume Analyzer' },
  { to: '/interview', label: 'Interview' },
  { to: '/analytics', label: 'Analytics' },
];

export default function Navbar() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    navigate('/');
  };

  const desktopLinkClass = ({ isActive }) =>
    `text-sm font-medium transition-colors px-2.5 py-1.5 rounded-lg ${
      isActive
        ? 'text-primary-700 bg-primary-50'
        : 'text-slate-600 hover:text-primary-700 hover:bg-slate-100'
    }`;

  const mobileLinkClass = ({ isActive }) =>
    `block px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'text-primary-700 bg-primary-50'
        : 'text-slate-700 hover:text-primary-700 hover:bg-slate-100'
    }`;

  return (
    <nav
      aria-label="Main navigation"
      className="bg-white/90 backdrop-blur-md border-b border-slate-200 sticky top-0 z-50"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center gap-4">
          {/* Logo */}
          <Link
            to={isAuthenticated ? '/dashboard' : '/'}
            className="flex items-center gap-2.5 flex-shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            aria-label="AI CareerForge Home"
          >
            <BrandMark className="w-9 h-9" />
            <span className="text-lg font-bold gradient-text hidden sm:block">AI CareerForge</span>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-2">
            {loading ? (
              <div className="flex items-center gap-3" aria-hidden="true">
                <div className="h-4 w-20 bg-slate-200 rounded animate-pulse" />
                <div className="h-4 w-24 bg-slate-200 rounded animate-pulse" />
                <div className="h-8 w-8 bg-slate-200 rounded-full animate-pulse" />
              </div>
            ) : isAuthenticated ? (
              <>
                {NAV_LINKS.map((link) => (
                  <NavLink key={link.to} to={link.to} className={desktopLinkClass}>
                    {link.label}
                  </NavLink>
                ))}
                <div className="flex items-center gap-2 ml-3 pl-3 border-l border-slate-200">
                  <NavLink
                    to="/profile"
                    className={({ isActive }) =>
                      `text-sm flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors max-w-[160px] ${
                        isActive
                          ? 'bg-primary-50 text-primary-700 font-medium'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`
                    }
                    title={user?.name || 'Profile'}
                  >
                    <FiUser className="w-4 h-4 flex-shrink-0" />
                    <span className="truncate">{user?.name}</span>
                  </NavLink>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                    title="Logout"
                    aria-label="Logout"
                  >
                    <FiLogOut className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <NavLink to="/login" className={desktopLinkClass}>
                  Login
                </NavLink>
                <Link to="/register" className="btn-primary text-sm !py-2 !px-4">
                  Get Started
                </Link>
              </div>
            )}
          </div>

          {/* Mobile toggle */}
          <button
            type="button"
            className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
          >
            {mobileOpen ? <HiOutlineX className="w-6 h-6" /> : <HiOutlineMenu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div
          id="mobile-menu"
          className="md:hidden bg-white border-t border-slate-200 py-3 px-4 space-y-1 animate-fade-in shadow-lg"
        >
          {loading ? (
            <div className="py-3 text-sm text-slate-400">Loading menu...</div>
          ) : isAuthenticated ? (
            <>
              <div className="px-3 py-2 mb-1 border-b border-slate-100 flex items-center gap-2 text-sm text-slate-700 font-medium">
                <FiUser className="w-4 h-4 text-primary-600 flex-shrink-0" />
                <span className="truncate">{user?.name}</span>
              </div>
              {NAV_LINKS.map((link) => (
                <NavLink key={link.to} to={link.to} className={mobileLinkClass}>
                  {link.label}
                </NavLink>
              ))}
              <NavLink to="/profile" className={mobileLinkClass}>
                Profile &amp; Settings
              </NavLink>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 mt-1"
              >
                <FiLogOut className="w-4 h-4" />
                Logout
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={mobileLinkClass}>
                Login
              </NavLink>
              <NavLink
                to="/register"
                className="block px-3 py-2.5 rounded-lg text-sm font-semibold text-primary-700 bg-primary-50"
              >
                Get Started
              </NavLink>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
