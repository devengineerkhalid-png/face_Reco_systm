
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord } from './types';
import { dbService } from './services/dbService';

const DEFAULT_ADMIN_CODE = "ADMIN123";

const AdminDashboard: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [fetchedUsers, fetchedLogs] = await Promise.all([
        dbService.getUsers(),
        dbService.getLogs()
      ]);
      
      // Check if fetchedUsers is an array before setting state to avoid type errors with { error: string }
      if (Array.isArray(fetchedUsers)) {
        setUsers(fetchedUsers);
      }

      // Check if fetchedLogs is an array before setting state to avoid type errors with { error: string }
      if (Array.isArray(fetchedLogs)) {
        setAttendance(fetchedLogs);
      }
    } catch (e) {
      console.error("Dashboard Load Error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const savedPin = localStorage.getItem('vc_admin_pin') || DEFAULT_ADMIN_CODE;
    if (pinInput === savedPin) setIsAuthenticated(true);
    else alert("Access Denied: Invalid Administrative PIN.");
  };

  const exportCSV = () => {
    if (attendance.length === 0) return;
    const headers = ['Name', 'Type', 'Date', 'Time'];
    const rows = attendance.map(a => [
      a.userName, a.type, 
      new Date(a.timestamp).toLocaleDateString(), 
      new Date(a.timestamp).toLocaleTimeString()
    ]);
    const content = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance_log_${Date.now()}.csv`;
    link.click();
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-slate-900 p-12 rounded-[3rem] shadow-2xl max-w-md w-full text-center space-y-8 border border-white/5">
           <div className="w-16 h-16 bg-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
             <svg className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
           </div>
           <h1 className="text-3xl font-black text-white tracking-tighter">Admin Portal</h1>
           <input type="password" value={pinInput} onChange={e => setPinInput(e.target.value)} placeholder="••••" className="w-full px-6 py-5 rounded-2xl bg-slate-950 border border-white/10 text-center text-3xl tracking-widest text-white outline-none focus:border-indigo-500" />
           <button type="submit" className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black hover:bg-indigo-700 transition-all">Unlock System</button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="max-w-6xl mx-auto space-y-10">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">System Audit</h1>
            <p className="text-slate-500 font-bold uppercase text-[10px] tracking-[0.4em]">MongoDB Atlas Feed</p>
          </div>
          <div className="flex gap-4 w-full md:w-auto">
            <button onClick={loadData} disabled={isLoading} className="flex-1 md:flex-none px-6 py-3 bg-white border border-slate-200 rounded-2xl font-bold text-sm hover:bg-slate-100 disabled:opacity-50">
              {isLoading ? 'Syncing...' : 'Refresh'}
            </button>
            <button onClick={exportCSV} className="flex-1 md:flex-none px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold text-sm shadow-lg shadow-indigo-600/20">Export CSV</button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden">
             <div className="overflow-x-auto">
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                   <tr><th className="px-8 py-6">Staff Member</th><th className="px-8 py-6">Action</th><th className="px-8 py-6">Timestamp</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {attendance.length === 0 ? (
                     <tr><td colSpan={3} className="px-8 py-12 text-center text-slate-400 font-bold italic">No records found in Atlas.</td></tr>
                   ) : attendance.map(a => (
                     <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                       <td className="px-8 py-6 font-black text-slate-700">{a.userName}</td>
                       <td className="px-8 py-6">
                         <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase ${a.type === 'CHECK_IN' ? 'bg-indigo-100 text-indigo-600' : 'bg-emerald-100 text-emerald-600'}`}>{a.type.replace('_', ' ')}</span>
                       </td>
                       <td className="px-8 py-6 text-slate-400 text-sm font-medium">{new Date(a.timestamp).toLocaleString()}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             </div>
          </div>

          <div className="bg-slate-900 p-10 rounded-[3rem] text-white h-fit space-y-8 shadow-2xl">
             <div className="flex items-center gap-3 border-b border-white/10 pb-6">
                <div className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse" />
                <h3 className="font-black text-xl">Cloud Statistics</h3>
             </div>
             <div className="grid grid-cols-2 lg:grid-cols-1 gap-6">
                <div>
                   <p className="text-[10px] font-black uppercase text-white/40 mb-1 tracking-widest">Enrolled Staff</p>
                   <p className="text-5xl font-black">{users.length}</p>
                </div>
                <div>
                   <p className="text-[10px] font-black uppercase text-white/40 mb-1 tracking-widest">Total Logs</p>
                   <p className="text-5xl font-black">{attendance.length}</p>
                </div>
             </div>
             <div className="pt-4">
               <button onClick={() => setIsAuthenticated(false)} className="w-full py-4 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-white/10 transition-all">Terminate Admin Session</button>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
