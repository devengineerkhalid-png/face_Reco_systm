
import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, AppPolicy } from './types';
import { dbService } from './services/dbService';

const DEFAULT_ADMIN_CODE = "ADMIN123";
const AUTH_KEY = 'visioncheck_admin_auth';

const AdminDashboard: React.FC = () => {
  // Persistence: Check localStorage for existing session
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return localStorage.getItem(AUTH_KEY) === 'true';
  });
  
  const [pinInput, setPinInput] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [policy, setPolicy] = useState<AppPolicy>({ enforceShiftDuration: true, requiredHours: 8, dailyBypassSecret: '1234' });
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'AUDIT' | 'TEAM' | 'CONTROL'>('AUDIT');
  
  // User Management State
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const fetchedUsers = await dbService.getUsers();
      const fetchedLogs = await dbService.getLogs();
      const fetchedPolicy = await dbService.getPolicy();
      
      if (Array.isArray(fetchedUsers)) setUsers(fetchedUsers);
      if (Array.isArray(fetchedLogs)) setAttendance(fetchedLogs);
      if (fetchedPolicy) setPolicy(fetchedPolicy);
    } catch (e) {
      console.error("Dashboard Load Error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const currentDailyPIN = useMemo(() => {
    const dateStr = new Date().toDateString();
    let hash = 0;
    const combined = dateStr + policy.dailyBypassSecret;
    for (let i = 0; i < combined.length; i++) {
      hash = (hash << 5) - hash + combined.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash % 10000).toString().padStart(4, '0');
  }, [policy]);

  const avgShiftStats = useMemo(() => {
    if (attendance.length === 0) return { formatted: "0h 0m", count: 0 };
    const dailyShifts: { [key: string]: { in?: number; out?: number } } = {};
    attendance.forEach(log => {
      const dateStr = new Date(log.timestamp).toDateString();
      const key = `${log.userId}_${dateStr}`;
      if (!dailyShifts[key]) dailyShifts[key] = {};
      if (log.type === 'CHECK_IN') {
        if (!dailyShifts[key].in || log.timestamp < dailyShifts[key].in) dailyShifts[key].in = log.timestamp;
      } else {
        if (!dailyShifts[key].out || log.timestamp > dailyShifts[key].out) dailyShifts[key].out = log.timestamp;
      }
    });
    const validDurations = Object.values(dailyShifts).filter(s => s.in && s.out && s.out > s.in).map(s => s.out! - s.in!);
    if (validDurations.length === 0) return { formatted: "0h 0m", count: 0 };
    const avgMs = validDurations.reduce((a, b) => a + b, 0) / validDurations.length;
    const totalMinutes = Math.floor(avgMs / (1000 * 60));
    return { formatted: `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`, count: validDurations.length };
  }, [attendance]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const savedPin = localStorage.getItem('vc_admin_pin') || DEFAULT_ADMIN_CODE;
    if (pinInput === savedPin) {
      setIsAuthenticated(true);
      localStorage.setItem(AUTH_KEY, 'true');
    } else {
      alert("Access Denied.");
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem(AUTH_KEY);
  };

  const handleUpdatePolicy = async (updates: Partial<AppPolicy>) => {
    const newPolicy = { ...policy, ...updates };
    setPolicy(newPolicy);
    await dbService.savePolicy(newPolicy);
  };

  const refreshDailyPIN = async () => {
    // Changing the secret immediately regenerates a new PIN for the current day
    const newSecret = Math.random().toString(36).substring(2, 15);
    await handleUpdatePolicy({ dailyBypassSecret: newSecret });
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm("Are you sure?")) return;
    setIsProcessing(true);
    if (await dbService.deleteUser(userId) === true) setUsers(users.filter(u => u.id !== userId));
    setIsProcessing(false);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsProcessing(true);
    if (await dbService.updateUser(editingUser.id, editingUser) === true) {
      setUsers(users.map(u => u.id === editingUser.id ? editingUser : u));
      setEditingUser(null);
    }
    setIsProcessing(false);
  };

  const formatPKTTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('en-US', {
      timeZone: 'Asia/Karachi',
      hour12: true,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const exportCSV = () => {
    if (attendance.length === 0) return;
    const headers = ['Name', 'Action', 'Date', 'Time (PKT)', 'Lat', 'Lng', 'Override'];
    const rows = attendance.map(a => [
      a.userName, 
      a.type, 
      new Date(a.timestamp).toLocaleDateString(), 
      formatPKTTime(a.timestamp).split(', ')[1], 
      a.location?.latitude || '', 
      a.location?.longitude || '', 
      a.earlyCheckoutApproved ? 'YES' : 'NO'
    ]);
    const content = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `attendance_${Date.now()}.csv`;
    link.click();
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-slate-900 p-12 rounded-[3rem] shadow-2xl max-w-md w-full text-center space-y-8 border border-white/5">
           <div className="w-16 h-16 bg-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4"><svg className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg></div>
           <h1 className="text-3xl font-black text-white tracking-tighter">Admin Portal</h1>
           <input type="password" value={pinInput} onChange={e => setPinInput(e.target.value)} placeholder="••••" className="w-full px-6 py-5 rounded-2xl bg-slate-950 border border-white/10 text-center text-3xl tracking-widest text-white outline-none focus:border-indigo-500" />
           <button type="submit" className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black hover:bg-indigo-700">Unlock</button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12">
      {editingUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-6">
          <form onSubmit={handleUpdateUser} className="bg-white p-10 rounded-[3rem] w-full max-w-lg shadow-2xl space-y-6">
            <h2 className="text-2xl font-black">Edit Identity</h2>
            <div className="space-y-4">
              <input required value={editingUser.name} onChange={e => setEditingUser({...editingUser, name: e.target.value})} className="w-full px-6 py-4 bg-slate-100 rounded-2xl" placeholder="Name" />
              <input required value={editingUser.employeeId} onChange={e => setEditingUser({...editingUser, employeeId: e.target.value})} className="w-full px-6 py-4 bg-slate-100 rounded-2xl" placeholder="Employee ID" />
              <input required value={editingUser.role} onChange={e => setEditingUser({...editingUser, role: e.target.value})} className="w-full px-6 py-4 bg-slate-100 rounded-2xl" placeholder="Department" />
            </div>
            <div className="flex gap-4">
              <button type="button" onClick={() => setEditingUser(null)} className="flex-1 py-4 bg-slate-100 rounded-2xl font-black">Cancel</button>
              <button type="submit" className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-black">Save</button>
            </div>
          </form>
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-10">
        <header className="flex justify-between items-center">
          <div><h1 className="text-4xl font-black text-slate-900">Gatekeeper Control</h1><p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">Policy & Audit Engine</p></div>
          <button onClick={exportCSV} className="px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold">Export Logs</button>
        </header>

        <div className="flex gap-2 p-1.5 bg-slate-200/50 rounded-2xl w-fit">
           <button onClick={() => setActiveTab('AUDIT')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest ${activeTab === 'AUDIT' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Logs</button>
           <button onClick={() => setActiveTab('TEAM')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest ${activeTab === 'TEAM' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Directory</button>
           <button onClick={() => setActiveTab('CONTROL')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest ${activeTab === 'CONTROL' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Control Center</button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          <div className="xl:col-span-3 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden">
             {activeTab === 'AUDIT' && (
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                   <tr><th className="px-8 py-6">Member</th><th className="px-8 py-6">Type</th><th className="px-8 py-6">Status</th><th className="px-8 py-6">Time (PKT)</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {attendance.map(a => (
                     <tr key={a.id} className="hover:bg-slate-50">
                       <td className="px-8 py-6 font-black">{a.userName}</td>
                       <td className="px-8 py-6"><span className={`px-4 py-1 rounded-full text-[10px] font-black ${a.type === 'CHECK_IN' ? 'bg-indigo-100 text-indigo-600' : 'bg-emerald-100 text-emerald-600'}`}>{a.type}</span></td>
                       <td className="px-8 py-6">{a.earlyCheckoutApproved ? <span className="text-red-500 font-bold text-[10px] uppercase">Early Exit (Auth)</span> : <span className="text-slate-400 font-bold text-[10px] uppercase">Standard</span>}</td>
                       <td className="px-8 py-6 text-[11px] font-mono whitespace-nowrap">{formatPKTTime(a.timestamp)}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             )}

             {activeTab === 'TEAM' && (
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                   <tr><th className="px-8 py-6">Name</th><th className="px-8 py-6">ID</th><th className="px-8 py-6 text-right">Actions</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {users.map(u => (
                     <tr key={u.id}>
                       <td className="px-8 py-6 font-black">{u.name}</td>
                       <td className="px-8 py-6 text-slate-400 text-xs">{u.employeeId}</td>
                       <td className="px-8 py-6 text-right">
                         <button onClick={() => setEditingUser(u)} className="p-2 text-indigo-500">Edit</button>
                         <button onClick={() => handleDeleteUser(u.id)} className="p-2 text-red-500">Del</button>
                       </td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             )}

             {activeTab === 'CONTROL' && (
               <div className="p-12 space-y-10">
                 <div className="space-y-4">
                   <h3 className="text-xl font-black">Security Policy</h3>
                   <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-200 flex justify-between items-center">
                     <div><p className="font-bold text-slate-800">Enforce Shift Duration</p><p className="text-xs text-slate-400">Require 8 hours or manager override code.</p></div>
                     <button onClick={() => handleUpdatePolicy({ enforceShiftDuration: !policy.enforceShiftDuration })} className={`w-14 h-8 rounded-full transition-all relative ${policy.enforceShiftDuration ? 'bg-indigo-600' : 'bg-slate-300'}`}><div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${policy.enforceShiftDuration ? 'left-7' : 'left-1'}`} /></button>
                   </div>
                 </div>
                 <div className="space-y-4">
                   <div className="flex justify-between items-end">
                     <h3 className="text-xl font-black">Daily Early Checkout PIN</h3>
                     <button 
                        onClick={refreshDailyPIN}
                        className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-800 flex items-center gap-2 mb-2 group"
                     >
                        <svg className="h-3 w-3 group-active:rotate-180 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                        Refresh PIN
                     </button>
                   </div>
                   <div className="p-10 bg-indigo-600 rounded-[3rem] text-white flex items-center justify-between shadow-2xl shadow-indigo-600/20">
                     <div className="space-y-1"><p className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-200">Today's Bypass Token</p><p className="text-6xl font-black tracking-tighter">{currentDailyPIN}</p></div>
                     <div className="text-right max-w-[200px]"><p className="text-[10px] leading-relaxed text-indigo-100 font-bold italic opacity-80">Provide this 4-digit code to employees requesting early departure for valid reasons.</p></div>
                   </div>
                 </div>
               </div>
             )}
          </div>

          <div className="space-y-6">
            <div className="bg-slate-900 p-8 rounded-[3rem] text-white shadow-2xl">
               <h3 className="font-black text-xl mb-6 border-b border-white/10 pb-4">Snap Stats</h3>
               <div className="space-y-6">
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40">Team</p><p className="text-4xl font-black">{users.length}</p></div>
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40">Avg Shift</p><p className="text-4xl font-black">{avgShiftStats.formatted}</p></div>
               </div>
               <button onClick={handleLogout} className="w-full mt-10 py-4 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest">Logout & Lock</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
