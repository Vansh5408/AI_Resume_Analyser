import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { MotionConfig } from 'framer-motion';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';

function ThemedToaster() {
  const { isDark } = useTheme();

  return (
    <Toaster
      position="top-right"
      gutter={10}
      toastOptions={{
        duration: 3600,
        style: isDark
          ? {
              borderRadius: '14px',
              background: 'rgba(13, 18, 31, 0.88)',
              color: '#F1F5F9',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              boxShadow: '0 20px 44px -16px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(129, 140, 248, 0.12)',
              fontSize: '13.5px',
              padding: '11px 14px',
            }
          : {
              borderRadius: '14px',
              background: 'rgba(255, 255, 255, 0.92)',
              color: '#0C101B',
              border: '1px solid rgba(15, 23, 42, 0.08)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              boxShadow: '0 16px 36px -14px rgba(15, 23, 42, 0.18)',
              fontSize: '13.5px',
              padding: '11px 14px',
            },
        success: {
          iconTheme: {
            primary: isDark ? '#2DD4BF' : '#0D9488',
            secondary: isDark ? '#07090F' : '#FFFFFF',
          },
        },
        error: {
          duration: 4500,
          iconTheme: {
            primary: isDark ? '#FB7185' : '#E11D48',
            secondary: isDark ? '#07090F' : '#FFFFFF',
          },
        },
      }}
    />
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <MotionConfig reducedMotion="user">
          <BrowserRouter>
            <AuthProvider>
              <ThemedToaster />
              <App />
            </AuthProvider>
          </BrowserRouter>
        </MotionConfig>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
