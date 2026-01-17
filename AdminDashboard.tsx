
import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import { dbService } from './services/dbService';

const DEFAULT_ADMIN_CODE = "ADMIN123";

const AdminDashboard: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated]);

  const loadData = async () => {
    const [fetchedUsers, fetchedLogs] = await Promise.all([
      dbService.getUsers(),
      dbService.getLogs()
    ]);
    setUsers(fetchedUsers);
    setAttendance(fetchedLogs);
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const savedPin = localStorage.getItem('vc_admin_pin') || DEFAULT_ADMIN_CODE;
    if (pinInput === savedPin) setIsAuthenticated(true);
    else alert("Invalid PIN.");
  };

  const exportCSV = () => {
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
    link.download = `attendance_atlas_${Date.now()}.csv`;
    link.click();
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-slate-900 p-12 rounded-[3rem] shadow-2xl max-w-md w-full text-center space-y-8">
           <h1 className="text-3xl font-black text-white">Admin Dashboard</h1>
           <input type="password" value={pinInput} onChange={e => setPinInput(e.target.value)} placeholder="PIN" className="w-full px-6 py-5 rounded-2xl bg-slate-950 border border-white/10 text-center text-2xl text-white" />
           <button type="submit" className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black">Unlock Atlas Data</button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="max-w-6xl mx-auto space-y-10">
        <header className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">System Audit</h1>
            <p className="text-slate-500 font-bold uppercase text-[10px] tracking-widest">Real-time MongoDB Feed</p>
          </div>
          <div className="flex gap-4">
            <button onClick={loadData} className="px-6 py-3 bg-white border border-slate-200 rounded-2xl font-bold text-sm hover:bg-slate-100 transition-all">Refresh Feed</button>
            <button onClick={exportCSV} className="px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold text-sm shadow-lg">Export CSV</button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden">
             <table className="w-full text-left">
               <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                 <tr><th className="px-8 py-5">Employee</th><th className="px-8 py-5">Action</th><th className="px-8 py-5">Time</th></tr>
               </thead>
               <tbody className="divide-y divide-slate-100">
                 {attendance.map(a => (
                   <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                     <td className="px-8 py-5 font-black text-slate-700">{a.userName}</td>
                     <td className="px-8 py-5">
                       <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${a.type === 'CHECK_IN' ? 'bg-indigo-100 text-indigo-600' : 'bg-emerald-100 text-emerald-600'}`}>{a.type}</span>
                     </td>
                     <td className="px-8 py-5 text-slate-400 text-sm">{new Date(a.timestamp).toLocaleString()}</td>
                   </tr>
                 ))}
               </tbody>
             </table>
          </div>

          <div className="bg-slate-900 p-10 rounded-[3rem] text-white h-fit space-y-8 shadow-2xl">
             <h3 className="font-black text-xl border-b border-white/10 pb-4">Cloud Statistics</h3>
             <div className="space-y-6">
                <div>
                   <p className="text-[10px] font-black uppercase text-white/40 mb-1">Total Enrolled</p>
                   <p className="text-4xl font-black">{users.length}</p>
                </div>
                <div>
                   <p className="text-[10px] font-black uppercase text-white/40 mb-1">Logs Recorded</p>
                   <p className="text-4xl font-black">{attendance.length}</p>
                </div>
                <button onClick={() => setIsAuthenticated(false)} className="w-full py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold hover:bg-white/10 transition-all">Logout Session</button>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
