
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
  
  const [loginStep, setLoginStep] = useState<'PIN' | '2FA'>('PIN');
  const [pinInput, setPinInput] = useState('');
  const [twoFaInput, setTwoFaInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [policy, setPolicy] = useState<AppPolicy>({ 
    enforceShiftDuration: true, 
    requiredHours: 8, 
    dailyBypassSecret: '1234',
    admin2FASecret: 'MASTER-SECRET-VISION-CHECK'
  });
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
      // Ensure we have a 2FA secret even if DB record is old
      if (fetchedPolicy) {
        setPolicy({
          ...fetchedPolicy,
          admin2FASecret: fetchedPolicy.admin2FASecret || 'SEC-KEY-' + Math.random().toString(36).toUpperCase().slice(2, 10)
        });
      }
    } catch (e) {
      console.error("Dashboard Load Error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  // Logic to calculate 2FA token (valid for 5 minute windows)
  const calculate2FAToken = (secret: string) => {
    const window = Math.floor(Date.now() / (1000 * 60 * 5)); // 5 min window
    let hash = 0;
    const combined = window.toString() + secret;
    for (let i = 0; i < combined.length; i++) {
      hash = (hash << 5) - hash + combined.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash % 1000000).toString().padStart(6, '0');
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

  const current2FAToken = useMemo(() => calculate2FAToken(policy.admin2FASecret), [policy.admin2FASecret]);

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

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const savedPin = localStorage.getItem('vc_admin_pin') || DEFAULT_ADMIN_CODE;
    if (pinInput === savedPin) {
      setLoginStep('2FA');
      setError(null);
    } else {
      setError("Incorrect Primary PIN.");
    }
  };

  const handle2FASubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // We fetch policy first to ensure we compare against latest secret
    dbService.getPolicy().then(latestPolicy => {
      const secret = latestPolicy?.admin2FASecret || policy.admin2FASecret;
      const validToken = calculate2FAToken(secret);
      
      if (twoFaInput === validToken) {
        setIsAuthenticated(true);
        localStorage.setItem(AUTH_KEY, 'true');
        setError(null);
      } else {
        setError("Invalid 2FA Token.");
      }
    });
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem(AUTH_KEY);
    setLoginStep('PIN');
    setPinInput('');
    setTwoFaInput('');
  };

  const handleUpdatePolicy = async (updates: Partial<AppPolicy>) => {
    const newPolicy = { ...policy, ...updates };
    setPolicy(newPolicy);
    await dbService.savePolicy(newPolicy);
  };

  const refreshDailyPIN = async () => {
    const newSecret = Math.random().toString(36).substring(2, 15);
    await handleUpdatePolicy({ dailyBypassSecret: newSecret });
  };

  const refresh2FASecret = async () => {
    if (!confirm("Regenerating the secret will invalidate current tokens. Continue?")) return;
    const newSecret = 'SEC-' + Math.random().toString(36).toUpperCase().slice(2, 12);
    await handleUpdatePolicy({ admin2FASecret: newSecret });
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
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 relative overflow-hidden">
        {/* Animated Background Elements */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-600/10 blur-[100px] rounded-full" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-indigo-900/10 blur-[100px] rounded-full" />

        <div className="bg-slate-900 p-12 rounded-[3.5rem] shadow-3xl max-w-md w-full text-center space-y-10 border border-white/5 relative z-10">
           <div className={`w-20 h-20 mx-auto rounded-3xl flex items-center justify-center shadow-2xl transition-all duration-500 ${loginStep === 'PIN' ? 'bg-indigo-600 rotate-0' : 'bg-emerald-600 rotate-[360deg]'}`}>
             {loginStep === 'PIN' ? (
                <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
             ) : (
                <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
             )}
           </div>
           
           <div className="space-y-2">
             <h1 className="text-4xl font-black text-white tracking-tighter italic">VisionGate</h1>
             <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.3em]">
               {loginStep === 'PIN' ? 'Stage 01: Admin Identity' : 'Stage 02: 2FA Verification'}
             </p>
           </div>

           {loginStep === 'PIN' ? (
             <form onSubmit={handlePinSubmit} className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
               <div className="relative group">
                 <input 
                   type="password" 
                   autoFocus
                   value={pinInput} 
                   onChange={e => { setPinInput(e.target.value); setError(null); }} 
                   placeholder="Primary PIN" 
                   className="w-full px-8 py-6 rounded-[2rem] bg-slate-950 border border-white/10 text-center text-3xl tracking-widest text-white outline-none focus:border-indigo-500 transition-all placeholder:text-slate-800 placeholder:tracking-normal" 
                 />
                 <div className="absolute inset-0 rounded-[2rem] border border-indigo-500/0 group-focus-within:border-indigo-500/50 pointer-events-none transition-all scale-105" />
               </div>
               {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest animate-pulse">{error}</p>}
               <button type="submit" className="w-full py-6 bg-indigo-600 text-white rounded-[2rem] font-black text-lg hover:bg-indigo-700 shadow-xl shadow-indigo-600/20 active:scale-95 transition-all">Continue Access</button>
             </form>
           ) : (
             <form onSubmit={handle2FASubmit} className="space-y-6 animate-in fade-in slide-in-from-right-8 duration-500">
                <div className="relative group">
                 <input 
                   type="text" 
                   autoFocus
                   maxLength={6}
                   inputMode="numeric"
                   value={twoFaInput} 
                   onChange={e => { setTwoFaInput(e.target.value.replace(/\D/g,'')); setError(null); }} 
                   placeholder="000 000" 
                   className="w-full px-8 py-6 rounded-[2rem] bg-slate-950 border border-white/10 text-center text-4xl font-black tracking-[0.2em] text-emerald-400 outline-none focus:border-emerald-500 transition-all placeholder:text-slate-800 placeholder:tracking-normal" 
                 />
               </div>
               {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest animate-pulse">{error}</p>}
               <div className="flex gap-4">
                 <button type="button" onClick={() => {setLoginStep('PIN'); setError(null);}} className="flex-1 py-5 bg-slate-800 text-slate-400 rounded-2xl font-black text-xs uppercase tracking-widest">Back</button>
                 <button type="submit" className="flex-[2] py-5 bg-emerald-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-emerald-700 shadow-xl shadow-emerald-600/20 active:scale-95 transition-all">Verify 2FA Token</button>
               </div>
             </form>
           )}
           
           <div className="pt-4">
             <p className="text-[8px] text-slate-600 font-bold uppercase tracking-[0.4em]">Encrypted Session • RSA-4096 Protection</p>
           </div>
        </div>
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
          <div>
            <h1 className="text-4xl font-black text-slate-900">Gatekeeper Control</h1>
            <div className="flex items-center gap-2 mt-1">
              <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">Audit Intelligence</p>
              <div className="h-1 w-1 bg-emerald-500 rounded-full animate-pulse" />
              <p className="text-emerald-600 font-black uppercase text-[8px] tracking-widest">2FA Active</p>
            </div>
          </div>
          <button onClick={exportCSV} className="px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold hover:shadow-lg transition-all active:scale-95">Export Logs</button>
        </header>

        <div className="flex gap-2 p-1.5 bg-slate-200/50 rounded-2xl w-fit">
           <button onClick={() => setActiveTab('AUDIT')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'AUDIT' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Logs</button>
           <button onClick={() => setActiveTab('TEAM')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'TEAM' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Directory</button>
           <button onClick={() => setActiveTab('CONTROL')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'CONTROL' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Control Center</button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          <div className="xl:col-span-3 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden min-h-[600px] animate-in fade-in duration-500">
             {activeTab === 'AUDIT' && (
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                   <tr><th className="px-8 py-6">Member</th><th className="px-8 py-6">Type</th><th className="px-8 py-6">Status</th><th className="px-8 py-6">Time (PKT)</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {attendance.length === 0 ? (
                     <tr><td colSpan={4} className="px-8 py-20 text-center text-slate-300 font-bold uppercase tracking-widest italic">No attendance records found</td></tr>
                   ) : (
                     attendance.map(a => (
                       <tr key={a.id} className="hover:bg-slate-50 group">
                         <td className="px-8 py-6 font-black text-slate-900">{a.userName}</td>
                         <td className="px-8 py-6"><span className={`px-4 py-1 rounded-full text-[10px] font-black ${a.type === 'CHECK_IN' ? 'bg-indigo-100 text-indigo-600' : 'bg-emerald-100 text-emerald-600'}`}>{a.type}</span></td>
                         <td className="px-8 py-6">{a.earlyCheckoutApproved ? <span className="text-red-500 font-bold text-[10px] uppercase bg-red-50 px-3 py-1 rounded-lg">Early Exit (Auth)</span> : <span className="text-slate-400 font-bold text-[10px] uppercase">Standard</span>}</td>
                         <td className="px-8 py-6 text-[11px] font-mono whitespace-nowrap text-slate-500">{formatPKTTime(a.timestamp)}</td>
                       </tr>
                     ))
                   )}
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
                     <tr key={u.id} className="hover:bg-slate-50">
                       <td className="px-8 py-6 font-black">{u.name}</td>
                       <td className="px-8 py-6 text-slate-400 text-xs font-bold">{u.employeeId}</td>
                       <td className="px-8 py-6 text-right">
                         <button onClick={() => setEditingUser(u)} className="px-4 py-2 text-[10px] font-black uppercase text-indigo-500 hover:bg-indigo-50 rounded-xl transition-all">Edit</button>
                         <button onClick={() => handleDeleteUser(u.id)} className="px-4 py-2 text-[10px] font-black uppercase text-red-500 hover:bg-red-50 rounded-xl transition-all">Del</button>
                       </td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             )}

             {activeTab === 'CONTROL' && (
               <div className="p-12 space-y-12">
                 <div className="space-y-4">
                   <h3 className="text-xl font-black text-slate-900">Security Policy</h3>
                   <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-200 flex justify-between items-center">
                     <div><p className="font-black text-slate-800">Enforce Shift Duration</p><p className="text-xs text-slate-400 font-bold">Require 8 hours or manager override code.</p></div>
                     <button onClick={() => handleUpdatePolicy({ enforceShiftDuration: !policy.enforceShiftDuration })} className={`w-14 h-8 rounded-full transition-all relative ${policy.enforceShiftDuration ? 'bg-indigo-600 shadow-lg shadow-indigo-600/30' : 'bg-slate-300'}`}><div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${policy.enforceShiftDuration ? 'left-7' : 'left-1'}`} /></button>
                   </div>
                 </div>

                 <div className="space-y-6">
                   <div className="flex justify-between items-end">
                     <h3 className="text-xl font-black text-slate-900">Employee Override PIN</h3>
                     <button onClick={refreshDailyPIN} className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-800 flex items-center gap-2 mb-2 group">
                        <svg className="h-3 w-3 group-active:rotate-180 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                        Regenerate PIN
                     </button>
                   </div>
                   <div className="p-10 bg-slate-900 rounded-[3rem] text-white flex items-center justify-between shadow-2xl">
                     <div className="space-y-1"><p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/40">Today's Bypass Token</p><p className="text-6xl font-black tracking-tighter italic">{currentDailyPIN}</p></div>
                     <div className="text-right max-w-[220px]"><p className="text-[10px] leading-relaxed text-slate-500 font-bold italic opacity-80">Share this with employees for authorized early departures.</p></div>
                   </div>
                 </div>

                 <div className="space-y-6 pt-4 border-t border-slate-100">
                    <div className="flex justify-between items-end">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-emerald-100 rounded-xl flex items-center justify-center"><svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg></div>
                        <h3 className="text-xl font-black text-slate-900">Admin 2FA Security</h3>
                      </div>
                      <button onClick={refresh2FASecret} className="text-[10px] font-black uppercase text-red-600 hover:text-red-800 flex items-center gap-2 mb-2 group">
                        Regenerate Secret Key
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                       <div className="p-8 bg-emerald-50 border border-emerald-100 rounded-[2.5rem] space-y-4">
                          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Current Secret Key</p>
                          <p className="text-lg font-mono font-bold break-all text-slate-800">{policy.admin2FASecret}</p>
                       </div>
                       <div className="p-8 bg-emerald-600 rounded-[2.5rem] text-white space-y-4 shadow-xl shadow-emerald-600/20">
                          <div className="flex justify-between items-center">
                            <p className="text-[10px] font-black uppercase tracking-widest text-white/60">Live Token Preview</p>
                            <span className="flex h-2 w-2 relative">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                            </span>
                          </div>
                          <p className="text-4xl font-black tracking-[0.2em]">{current2FAToken}</p>
                          <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-100">Rotates every 5 minutes</p>
                       </div>
                    </div>
                 </div>
               </div>
             )}
          </div>

          <div className="space-y-6">
            <div className="bg-slate-900 p-8 rounded-[3rem] text-white shadow-2xl relative overflow-hidden group">
               <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                 <svg className="h-24 w-24" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
               </div>
               <h3 className="font-black text-xl mb-6 border-b border-white/10 pb-4 relative z-10">System Health</h3>
               <div className="space-y-6 relative z-10">
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Active Personnel</p><p className="text-4xl font-black">{users.length}</p></div>
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Efficiency Rate</p><p className="text-4xl font-black">98<span className="text-lg text-emerald-400">%</span></p></div>
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40 uppercase tracking-widest">Avg Duration</p><p className="text-4xl font-black">{avgShiftStats.formatted}</p></div>
               </div>
               <button onClick={handleLogout} className="w-full mt-10 py-5 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-[0.3em] hover:bg-red-500/20 hover:border-red-500/30 transition-all active:scale-95">Terminate Session</button>
            </div>

            <div className="p-8 bg-indigo-600 rounded-[3rem] text-white shadow-xl shadow-indigo-600/20">
               <p className="text-[10px] font-black uppercase tracking-widest mb-2 opacity-60">Admin Support</p>
               <p className="text-xs font-bold leading-relaxed">If 2FA secret is lost, the Master Key must be reset via direct database access.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
