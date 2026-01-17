
import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, AppPolicy } from './types';
import { dbService } from './services/dbService';

const DEFAULT_ADMIN_CODE = "ADMIN123";
const AUTH_KEY = 'visioncheck_admin_auth';

const AdminDashboard: React.FC = () => {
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
  const [activeTab, setActiveTab] = useState<'AUDIT' | 'TEAM' | 'CONTROL' | 'APPROVALS'>('AUDIT');
  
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

  const pendingUsers = useMemo(() => {
    return users.filter(u => u.registrationStatus === 'PENDING' || !u.isApproved);
  }, [users]);

  const approvedUsers = useMemo(() => {
    return users.filter(u => u.isApproved && u.id !== "__SYSTEM_POLICY__");
  }, [users]);

  const earlyAccessLogs = useMemo(() => {
    return attendance.filter(a => a.earlyCheckoutApproved === true);
  }, [attendance]);

  const calculate2FAToken = (secret: string) => {
    const window = Math.floor(Date.now() / (1000 * 60 * 5)); 
    let hash = 0;
    const combined = window.toString() + secret;
    for (let i = 0; i < combined.length; i++) {
      hash = (hash << 5) - hash + combined.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash % 1000000).toString().padStart(6, '0');
  };

  const currentDailyPIN = useMemo(() => {
    return dbService.calculateDailyPIN(policy.dailyBypassSecret);
  }, [policy.dailyBypassSecret]);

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

  const handleApproveUser = async (user: User) => {
    setIsProcessing(true);
    const updates = { isApproved: true, registrationStatus: 'APPROVED' as const };
    const response = await dbService.updateUser(user.id, updates);
    if (response === true) {
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, ...updates } : u));
    } else {
      alert(`Approval Failed: ${response}`);
    }
    setIsProcessing(false);
  };

  const handleRejectUser = async (userId: string) => {
    if (!confirm("Reject and delete this registration request?")) return;
    setIsProcessing(true);
    if (await dbService.deleteUser(userId) === true) {
      setUsers(users.filter(u => u.id !== userId));
    }
    setIsProcessing(false);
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
             <h1 className="text-4xl font-black text-white tracking-tighter">VisionCheck</h1>
             <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.3em]">{loginStep === 'PIN' ? 'Stage 01: Identity' : 'Stage 02: 2FA'}</p>
           </div>
           {loginStep === 'PIN' ? (
             <form onSubmit={handlePinSubmit} className="space-y-6">
               <input type="password" autoFocus value={pinInput} onChange={e => { setPinInput(e.target.value); setError(null); }} placeholder="PIN" className="w-full px-8 py-6 rounded-[2rem] bg-slate-950 border border-white/10 text-center text-3xl tracking-widest text-white outline-none focus:border-indigo-500" />
               {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest">{error}</p>}
               <button type="submit" className="w-full py-6 bg-indigo-600 text-white rounded-[2rem] font-black">Continue</button>
             </form>
           ) : (
             <form onSubmit={handle2FASubmit} className="space-y-6">
                <input type="text" autoFocus maxLength={6} inputMode="numeric" value={twoFaInput} onChange={e => { setTwoFaInput(e.target.value.replace(/\D/g,'')); setError(null); }} placeholder="000 000" className="w-full px-8 py-6 rounded-[2rem] bg-slate-950 border border-white/10 text-center text-4xl font-black tracking-[0.2em] text-emerald-400 outline-none" />
               {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest">{error}</p>}
               <div className="flex gap-4">
                 <button type="button" onClick={() => setLoginStep('PIN')} className="flex-1 py-5 bg-slate-800 text-slate-400 rounded-2xl font-black text-xs uppercase tracking-widest">Back</button>
                 <button type="submit" className="flex-[2] py-5 bg-emerald-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest">Verify</button>
               </div>
             </form>
           )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="max-w-7xl mx-auto space-y-10">
        <header className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-black text-slate-900 italic">VisionCheck Admin</h1>
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em] mt-1">Personnel Oversight System</p>
          </div>
          <button onClick={exportCSV} className="px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold">Export Logs</button>
        </header>

        <div className="flex gap-2 p-1.5 bg-slate-200/50 rounded-2xl w-fit">
           <button onClick={() => setActiveTab('AUDIT')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'AUDIT' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Logs</button>
           <button onClick={() => setActiveTab('APPROVALS')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all relative ${activeTab === 'APPROVALS' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>
             Approvals
             {pendingUsers.length > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-[10px] flex items-center justify-center rounded-full border-2 border-white animate-bounce">{pendingUsers.length}</span>}
           </button>
           <button onClick={() => setActiveTab('TEAM')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'TEAM' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Directory</button>
           <button onClick={() => setActiveTab('CONTROL')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'CONTROL' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>Security & Access</button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          <div className="xl:col-span-3 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden min-h-[600px]">
             {activeTab === 'AUDIT' && (
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                   <tr><th className="px-8 py-6">Member</th><th className="px-8 py-6">Type</th><th className="px-8 py-6">Status</th><th className="px-8 py-6">Time (PKT)</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {attendance.map(a => (
                     <tr key={a.id} className="hover:bg-slate-50 group">
                       <td className="px-8 py-6 font-black text-slate-900">{a.userName}</td>
                       <td className="px-8 py-6"><span className={`px-4 py-1 rounded-full text-[10px] font-black ${a.type === 'CHECK_IN' ? 'bg-indigo-100 text-indigo-600' : 'bg-emerald-100 text-emerald-600'}`}>{a.type}</span></td>
                       <td className="px-8 py-6">{a.earlyCheckoutApproved ? <span className="text-red-500 font-bold text-[10px] uppercase bg-red-50 px-3 py-1 rounded-lg">Early Exit</span> : <span className="text-slate-400 font-bold text-[10px] uppercase">Normal</span>}</td>
                       <td className="px-8 py-6 text-[11px] font-mono text-slate-500">{formatPKTTime(a.timestamp)}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             )}

             {activeTab === 'APPROVALS' && (
               <div className="p-12 space-y-8">
                 <h2 className="text-2xl font-black">Pending Registrations</h2>
                 {pendingUsers.length === 0 ? (
                   <div className="text-center py-20 bg-slate-50 rounded-[2.5rem] border border-dashed border-slate-200">
                     <p className="text-slate-400 font-bold uppercase text-xs tracking-widest italic">No pending requests</p>
                   </div>
                 ) : (
                   <div className="grid gap-6">
                     {pendingUsers.map(u => (
                       <div key={u.id} className="p-8 bg-white border border-slate-200 rounded-[2.5rem] flex items-center justify-between shadow-sm hover:shadow-md transition-all">
                          <div className="flex items-center gap-6">
                            <img src={u.photo} className="w-20 h-20 rounded-2xl object-cover ring-2 ring-indigo-500/10" />
                            <div>
                              <p className="text-xl font-black">{u.name}</p>
                              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">{u.role} • ID: {u.employeeId}</p>
                            </div>
                          </div>
                          <div className="flex gap-3">
                            <button disabled={isProcessing} onClick={() => handleRejectUser(u.id)} className="px-6 py-3 bg-red-50 text-red-600 rounded-xl text-[10px] font-black uppercase tracking-widest disabled:opacity-50">Reject</button>
                            <button disabled={isProcessing} onClick={() => handleApproveUser(u)} className="px-6 py-3 bg-emerald-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-emerald-600/20 disabled:opacity-50">Approve Identity</button>
                          </div>
                       </div>
                     ))}
                   </div>
                 )}
               </div>
             )}

             {activeTab === 'TEAM' && (
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                   <tr><th className="px-8 py-6">Member</th><th className="px-8 py-6">ID / Role</th><th className="px-8 py-6 text-right">Actions</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {approvedUsers.map(u => (
                     <tr key={u.id} className="hover:bg-slate-50 group">
                       <td className="px-8 py-6">
                         <div className="flex items-center gap-4">
                           <img src={u.photo} className="w-10 h-10 rounded-xl object-cover grayscale group-hover:grayscale-0 transition-all" />
                           <p className="font-black">{u.name}</p>
                         </div>
                       </td>
                       <td className="px-8 py-6">
                         <p className="text-xs font-bold text-slate-400">{u.employeeId} • {u.role}</p>
                       </td>
                       <td className="px-8 py-6 text-right">
                         <button disabled={isProcessing} onClick={() => handleDeleteUser(u.id)} className="text-red-500 font-black text-[10px] uppercase tracking-widest hover:bg-red-50 px-4 py-2 rounded-xl disabled:opacity-50">Revoke</button>
                       </td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             )}

             {activeTab === 'CONTROL' && (
               <div className="p-10 space-y-12">
                 <div className="space-y-6">
                   <h3 className="text-xl font-black italic text-slate-900">Security Configuration</h3>
                   <div className="overflow-hidden border border-slate-200 rounded-3xl">
                     <table className="w-full text-left">
                       <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                         <tr>
                           <th className="px-6 py-4">Security Parameter</th>
                           <th className="px-6 py-4">Status / Value</th>
                           <th className="px-6 py-4 text-right">Actions</th>
                         </tr>
                       </thead>
                       <tbody className="divide-y divide-slate-100">
                         <tr className="group">
                           <td className="px-6 py-5">
                             <p className="font-black text-slate-800">Shift Duration Enforcement</p>
                             <p className="text-[10px] text-slate-400 font-bold">Require PIN for early checkout (8h window)</p>
                           </td>
                           <td className="px-6 py-5">
                             <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase ${policy.enforceShiftDuration ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-400'}`}>
                               {policy.enforceShiftDuration ? 'Active' : 'Disabled'}
                             </span>
                           </td>
                           <td className="px-6 py-5 text-right">
                             <button onClick={() => dbService.savePolicy({ ...policy, enforceShiftDuration: !policy.enforceShiftDuration }).then(() => setPolicy(p => ({...p, enforceShiftDuration: !p.enforceShiftDuration})))} 
                               className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${policy.enforceShiftDuration ? 'bg-red-50 text-red-600' : 'bg-indigo-600 text-white'}`}>
                               {policy.enforceShiftDuration ? 'Disable' : 'Enable'}
                             </button>
                           </td>
                         </tr>
                         <tr className="group">
                           <td className="px-6 py-5">
                             <p className="font-black text-slate-800">Daily Override PIN</p>
                             <p className="text-[10px] text-slate-400 font-bold italic">Generated from secret in PKT time</p>
                           </td>
                           <td className="px-6 py-5">
                             <code className="bg-slate-900 text-white px-3 py-1.5 rounded-lg font-mono text-lg font-black">{currentDailyPIN}</code>
                           </td>
                           <td className="px-6 py-5 text-right">
                             <button onClick={() => dbService.savePolicy({ ...policy, dailyBypassSecret: Math.random().toString(36).slice(2) }).then(loadData)} 
                               className="px-4 py-2 bg-indigo-50 text-indigo-600 rounded-xl text-[10px] font-black uppercase hover:bg-indigo-100">
                               Refresh Secret
                             </button>
                           </td>
                         </tr>
                         <tr className="group">
                           <td className="px-6 py-5">
                             <p className="font-black text-slate-800">Admin 2FA Master Secret</p>
                             <p className="text-[10px] text-slate-400 font-bold">RSA-Hashed token seed</p>
                           </td>
                           <td className="px-6 py-5">
                             <code className="text-[10px] font-mono font-bold text-slate-500 break-all">{policy.admin2FASecret}</code>
                           </td>
                           <td className="px-6 py-5 text-right">
                             <button onClick={() => confirm("Invalidate current tokens?") && dbService.savePolicy({ ...policy, admin2FASecret: 'SEC-' + Math.random().toString(36).toUpperCase().slice(2, 12) }).then(loadData)} 
                               className="px-4 py-2 bg-red-50 text-red-600 rounded-xl text-[10px] font-black uppercase hover:bg-red-100">
                               Revoke Key
                             </button>
                           </td>
                         </tr>
                       </tbody>
                     </table>
                   </div>
                 </div>

                 <div className="space-y-6">
                   <div className="flex justify-between items-center">
                     <h3 className="text-xl font-black italic text-slate-900">Early Access Audit Log</h3>
                     <span className="text-[10px] font-black uppercase text-amber-600 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">Override Events Only</span>
                   </div>
                   <div className="overflow-hidden border border-slate-200 rounded-3xl">
                     <table className="w-full text-left">
                       <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400">
                         <tr>
                           <th className="px-6 py-4">Employee</th>
                           <th className="px-6 py-4">Auth Code Used</th>
                           <th className="px-6 py-4">Timestamp (PKT)</th>
                           <th className="px-6 py-4">Location</th>
                         </tr>
                       </thead>
                       <tbody className="divide-y divide-slate-100">
                         {earlyAccessLogs.length === 0 ? (
                           <tr><td colSpan={4} className="px-6 py-12 text-center text-slate-300 font-bold italic uppercase tracking-widest text-xs">No early access events recorded</td></tr>
                         ) : (
                           earlyAccessLogs.map(log => (
                             <tr key={log.id} className="hover:bg-amber-50/30 transition-colors">
                               <td className="px-6 py-5 font-black text-slate-900">{log.userName}</td>
                               <td className="px-6 py-5 font-mono text-amber-700 font-bold">{log.overrideCodeUsed || 'N/A'}</td>
                               <td className="px-6 py-5 text-[11px] font-mono text-slate-500">{formatPKTTime(log.timestamp)}</td>
                               <td className="px-6 py-5">
                                 {log.location ? (
                                   <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-tighter cursor-help" title={`${log.location.latitude}, ${log.location.longitude}`}>Verified GPS</span>
                                 ) : (
                                   <span className="text-[10px] font-bold text-slate-300 uppercase italic">No GPS Data</span>
                                 )}
                               </td>
                             </tr>
                           ))
                         )}
                       </tbody>
                     </table>
                   </div>
                 </div>
               </div>
             )}
          </div>

          <div className="space-y-6">
            <div className="bg-slate-900 p-8 rounded-[3rem] text-white shadow-2xl space-y-8">
               <h3 className="font-black text-xl border-b border-white/10 pb-4 italic">System Health</h3>
               <div className="space-y-6">
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40 uppercase">Approved</p><p className="text-3xl font-black">{approvedUsers.length}</p></div>
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40 uppercase">Early Exits</p><p className="text-3xl font-black text-amber-400">{earlyAccessLogs.length}</p></div>
                  <div className="flex justify-between items-end"><p className="text-[10px] font-black text-white/40 uppercase">Avg Shift</p><p className="text-3xl font-black">{avgShiftStats.formatted}</p></div>
               </div>
               
               <div className="pt-4 border-t border-white/10">
                 <p className="text-[10px] font-black uppercase text-emerald-400 mb-2">Live 2FA Token</p>
                 <code className="block w-full bg-white/5 p-4 rounded-2xl text-3xl text-center font-black tracking-widest text-emerald-400 border border-emerald-500/20">{current2FAToken}</code>
               </div>

               <button onClick={handleLogout} className="w-full py-5 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-red-500/20 transition-all">Lock Console</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
