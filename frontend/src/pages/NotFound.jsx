import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { HiOutlineExclamationCircle, HiOutlineHome, HiOutlineViewGrid } from 'react-icons/hi';

export default function NotFound() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-[calc(100vh-180px)] flex items-center justify-center px-4 py-12 animate-fade-in">
      <div className="text-center max-w-md">
        <HiOutlineExclamationCircle className="w-20 h-20 text-slate-300 mx-auto mb-5" />
        <h1 className="text-6xl font-bold text-slate-900 mb-2">404</h1>
        <h2 className="text-2xl font-semibold text-slate-700 mb-3">Page Not Found</h2>
        <p className="text-slate-500 mb-8">
          The page you&apos;re looking for doesn&apos;t exist or may have been moved.
        </p>
        <div className="flex flex-wrap gap-3 justify-center">
          {isAuthenticated && (
            <Link to="/dashboard" className="btn-primary inline-flex items-center gap-2">
              <HiOutlineViewGrid className="w-5 h-5" />
              Dashboard
            </Link>
          )}
          <Link
            to="/"
            className={`${isAuthenticated ? 'btn-secondary' : 'btn-primary'} inline-flex items-center gap-2`}
          >
            <HiOutlineHome className="w-5 h-5" />
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
