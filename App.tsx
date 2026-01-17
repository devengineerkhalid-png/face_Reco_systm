
import React, { useState, useEffect } from 'react';
import EmployeeTerminal from './EmployeeTerminal';
import AdminDashboard from './AdminDashboard';
import { AppView } from './types';

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.TERMINAL);

  useEffect(() => {
    // Simple path-based router
    const handleRoute = () => {
      const path = window.location.pathname;
      if (path === '/admin') {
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
      
      {/* Discreet link to Admin for authorized staff - can be removed in full production */}
      {view === AppView.TERMINAL && (
        <button 
          onClick={() => {
            window.history.pushState({}, '', '/admin');
            setView(AppView.ADMIN_PORTAL);
          }}
          className="fixed bottom-4 right-4 text-[9px] font-black uppercase tracking-widest text-slate-700 hover:text-slate-500 transition-colors"
        >
          Admin Access
        </button>
      )}
      
      {view === AppView.ADMIN_PORTAL && (
        <button 
          onClick={() => {
            window.history.pushState({}, '', '/');
            setView(AppView.TERMINAL);
          }}
          className="fixed bottom-4 right-4 px-4 py-2 bg-slate-900 text-white rounded-full text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-xl border border-white/10"
        >
          Return to Terminal
        </button>
      )}
    </div>
  );
};

export default App;
