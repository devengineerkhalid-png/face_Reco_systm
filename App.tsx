
import React, { useState, useEffect } from 'react';
import EmployeeTerminal from './EmployeeTerminal';
import AdminDashboard from './AdminDashboard';
import { AppView } from './types';

// The "secret" path to access the admin dashboard. 
// Share this URL only with authorized personnel: domain.com/system-access-99x2-alpha
const SECRET_ADMIN_PATH = '/system-access-99x2-alpha';

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.TERMINAL);

  useEffect(() => {
    // Advanced path-based router with obfuscated admin path
    const handleRoute = () => {
      const path = window.location.pathname;
      if (path === SECRET_ADMIN_PATH) {
        setView(AppView.ADMIN_PORTAL);
      } else {
        setView(AppView.TERMINAL);
      }
    };

    handleRoute();
    window.addEventListener('popstate', handleRoute);
    return () => window.removeEventListener('popstate', handleRoute);
  }, []);

  return (
    <div className="min-h-screen selection:bg-indigo-500/30">
      {view === AppView.TERMINAL ? (
        <EmployeeTerminal />
      ) : (
        <AdminDashboard />
      )}
      
      {/* 
        ADMIN ACCESS BUTTON REMOVED 
        The admin portal is now "hidden". Users must manually navigate to the secret path.
      */}
      
      {view === AppView.ADMIN_PORTAL && (
        <button 
          onClick={() => {
            window.history.pushState({}, '', '/');
            setView(AppView.TERMINAL);
          }}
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
