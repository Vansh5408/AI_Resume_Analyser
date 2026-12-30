import { Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import AppShell from './components/AppShell';
import ProtectedRoute from './components/ProtectedRoute';
import GuestRoute from './components/GuestRoute';
import ScrollToTop from './components/ScrollToTop';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import ResumeAnalyzer from './pages/ResumeAnalyzer';
import InterviewSimulator from './pages/InterviewSimulator';
import Analytics from './pages/Analytics';
import Profile from './pages/Profile';
import NotFound from './pages/NotFound';

import { WORKSPACE_PREFIXES } from './constants/options';

function isWorkspacePath(pathname) {
  return WORKSPACE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export default function App() {
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const { pathname } = location;

  const isAuthPage = pathname === '/login' || pathname === '/register';
  const showWorkspaceShell = isWorkspacePath(pathname) || (isAuthenticated && pathname !== '/' && !isAuthPage);
  const workspaceKey = user?.id || user?._id || 'anon';

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <ScrollToTop />

      {showWorkspaceShell ? (
        <ProtectedRoute>
          <AppShell key={workspaceKey}>
            <AnimatePresence mode="wait">
              <Routes location={location} key={location.pathname}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/resume-analyzer" element={<ResumeAnalyzer />} />
                <Route path="/resume-analyzer/:id" element={<ResumeAnalyzer />} />
                <Route path="/interview" element={<InterviewSimulator />} />
                <Route path="/interview/:id" element={<InterviewSimulator />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AnimatePresence>
          </AppShell>
        </ProtectedRoute>
      ) : (
        <div className="min-h-screen flex flex-col bg-canvas text-ink">
          <Navbar />
          <main id="main-content" className="flex-1">
            <AnimatePresence mode="wait">
              <Routes location={location} key={location.pathname}>
                <Route path="/" element={<Landing />} />
                <Route
                  path="/login"
                  element={
                    <GuestRoute>
                      <Login />
                    </GuestRoute>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <GuestRoute>
                      <Register />
                    </GuestRoute>
                  }
                />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AnimatePresence>
          </main>
          {!isAuthPage && <Footer />}
        </div>
      )}
    </div>
  );
}
