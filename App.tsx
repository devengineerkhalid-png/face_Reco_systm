
import React, { useState, useEffect } from 'react';
import EmployeeTerminal from './EmployeeTerminal';
import AdminDashboard from './AdminDashboard';
import { AppView } from './types';

// The hidden path to access the admin dashboard.
const SECRET_ADMIN_PATH = '/gatekeeper';

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.TERMINAL);

  useEffect(() => {
    const handleRoute = () => {
      const path = window.location.pathname;
      if (path === SECRET_ADMIN_PATH) {
        setView(AppView.ADMIN_PORTAL);
      } else {
        setView(AppView.TERMINAL);
      }
    };

    // Listen for manual URL changes
    const originalPushState = window.history.pushState;
    window.history.pushState = function(...args) {
      originalPushState.apply(window.history, args);
      handleRoute();
    };

    // Secret Keyboard Shortcut: Ctrl + Shift + A to go to Admin
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'A') {
        const nextPath = window.location.pathname === SECRET_ADMIN_PATH ? '/' : SECRET_ADMIN_PATH;
        window.history.pushState({}, '', nextPath);
      }
    };

    handleRoute();
    window.addEventListener('popstate', handleRoute);
    window.addEventListener('keydown', handleKeyDown);
    
    return () => {
      window.removeEventListener('popstate', handleRoute);
      window.removeEventListener('keydown', handleKeyDown);
      window.history.pushState = originalPushState;
    };
  }, []);

  const navigateToTerminal = () => {
    window.history.pushState({}, '', '/');
  };

  return (
    <div className="min-h-screen selection:bg-indigo-500/30">
      {view === AppView.TERMINAL ? (
        <EmployeeTerminal />
      ) : (
        <AdminDashboard />
      )}
      
      {view === AppView.ADMIN_PORTAL && (
        <button 
          onClick={navigateToTerminal}
          className="fixed bottom-6 right-6 px-6 py-3 bg-slate-900 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-2xl border border-white/10 z-50 flex items-center gap-2"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
          Exit Dashboard
        </button>
      )}
    </div>
  );
};

export default App;
