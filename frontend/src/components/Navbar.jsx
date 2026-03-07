import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { HiOutlineMenu, HiOutlineX } from 'react-icons/hi';
import { FiLogOut, FiUser } from 'react-icons/fi';
import { useState } from 'react';

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <nav className="bg-white/80 backdrop-blur-md border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2">
            <div className="w-9 h-9 bg-primary-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-lg">A</span>
            </div>
            <span className="text-xl font-bold gradient-text hidden sm:block">AI CareerForge</span>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-6">
            {isAuthenticated ? (
              <>
                <Link to="/dashboard" className="text-gray-600 hover:text-primary-600 font-medium transition-colors">
                  Dashboard
                </Link>
                <Link to="/resume-analyzer" className="text-gray-600 hover:text-primary-600 font-medium transition-colors">
                  Resume Analyzer
                </Link>
                <Link to="/interview" className="text-gray-600 hover:text-primary-600 font-medium transition-colors">
                  Interview
                </Link>
                <Link to="/analytics" className="text-gray-600 hover:text-primary-600 font-medium transition-colors">
                  Analytics
                </Link>
                <div className="flex items-center gap-3 ml-4 pl-4 border-l border-gray-200">
                  <span className="text-sm text-gray-500 flex items-center gap-1">
                    <FiUser className="w-4 h-4" />
                    {user?.name}
                  </span>
                  <button onClick={handleLogout} className="text-gray-400 hover:text-red-500 transition-colors" title="Logout">
                    <FiLogOut className="w-5 h-5" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <Link to="/login" className="text-gray-600 hover:text-primary-600 font-medium transition-colors">
                  Login
                </Link>
                <Link to="/register" className="btn-primary text-sm !py-2 !px-4">
                  Get Started
                </Link>
              </>
            )}
          </div>

          {/* Mobile toggle */}
          <button className="md:hidden text-gray-600" onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? <HiOutlineX className="w-6 h-6" /> : <HiOutlineMenu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="md:hidden bg-white border-t border-gray-200 py-4 px-4 space-y-3 animate-fade-in">
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="block py-2 text-gray-700 hover:text-primary-600">Dashboard</Link>
              <Link to="/resume-analyzer" onClick={() => setMobileOpen(false)} className="block py-2 text-gray-700 hover:text-primary-600">Resume Analyzer</Link>
              <Link to="/interview" onClick={() => setMobileOpen(false)} className="block py-2 text-gray-700 hover:text-primary-600">Interview</Link>
              <Link to="/analytics" onClick={() => setMobileOpen(false)} className="block py-2 text-gray-700 hover:text-primary-600">Analytics</Link>
              <button onClick={handleLogout} className="w-full text-left py-2 text-red-500">Logout</button>
            </>
          ) : (
            <>
              <Link to="/login" onClick={() => setMobileOpen(false)} className="block py-2 text-gray-700">Login</Link>
              <Link to="/register" onClick={() => setMobileOpen(false)} className="block py-2 text-primary-600 font-semibold">Get Started</Link>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
