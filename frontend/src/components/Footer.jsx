import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';

export default function Footer() {
  const { isAuthenticated } = useAuth();

  return (
    <footer className="bg-slate-900 text-slate-300 py-10 mt-auto border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-2">
            <Link to="/" className="flex items-center gap-2.5">
              <BrandMark className="w-8 h-8" />
              <span className="text-white font-semibold text-base">AI CareerForge</span>
            </Link>
            <p className="text-xs text-slate-400 max-w-md">
              ATS resume analysis, cover letters, and mock interview practice powered by AI with automatic smart fallback scoring.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {isAuthenticated ? (
              <>
                <Link to="/dashboard" className="hover:text-white transition-colors">Dashboard</Link>
                <Link to="/resume-analyzer" className="hover:text-white transition-colors">Resume Analyzer</Link>
                <Link to="/interview" className="hover:text-white transition-colors">Interview</Link>
                <Link to="/analytics" className="hover:text-white transition-colors">Analytics</Link>
                <Link to="/profile" className="hover:text-white transition-colors">Profile</Link>
              </>
            ) : (
              <>
                <Link to="/" className="hover:text-white transition-colors">Home</Link>
                <Link to="/login" className="hover:text-white transition-colors">Login</Link>
                <Link to="/register" className="hover:text-white transition-colors">Get Started</Link>
              </>
            )}
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-2 text-xs text-slate-400">
          <p>&copy; {new Date().getFullYear()} AI CareerForge. All rights reserved.</p>
          <p>Always review AI-generated resume and cover letter drafts before sending.</p>
        </div>
      </div>
    </footer>
  );
}
