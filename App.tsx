
import React, { useState } from 'react';
import EmployeeTerminal from './EmployeeTerminal';
import AdminDashboard from './AdminDashboard';
import { AppView } from './types';

const App: React.FC = () => {
  // In a real separate deployment, you wouldn't need this state.
  // Project A (Client) would just render <EmployeeTerminal />
  // Project B (Admin) would just render <AdminDashboard />
  const [currentApp, setCurrentApp] = useState<AppView>(AppView.TERMINAL);

  return (
    <div className="min-h-screen">
      {/* Navigation for demonstration purposes within this single preview */}
      <div className="fixed bottom-4 right-4 z-50 flex gap-2">
        <button 
          onClick={() => setCurrentApp(AppView.TERMINAL)}
          className={`px-4 py-2 rounded-full font-bold text-xs shadow-lg transition-all ${currentApp === AppView.TERMINAL ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'}`}
        >
          Terminal View
        </button>
        <button 
          onClick={() => setCurrentApp(AppView.ADMIN_PORTAL)}
          className={`px-4 py-2 rounded-full font-bold text-xs shadow-lg transition-all ${currentApp === AppView.ADMIN_PORTAL ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'}`}
        >
          Admin Portal
        </button>
      </div>

      {currentApp === AppView.TERMINAL ? <EmployeeTerminal /> : <AdminDashboard />}
    </div>
  );
};

export default App;
