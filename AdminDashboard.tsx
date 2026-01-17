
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
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (isAuthenticated) loadData();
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
    } catch (e) { console.error(e); } finally { setIsLoading(false); }
  };

  const pendingUsers = useMemo(() => users.filter(u => u.registrationStatus === 'PENDING' || !u.isApproved), [users]);
  const approvedUsers = useMemo(() => users.filter(u => u.isApproved && u.id !== "__SYSTEM_POLICY__"), [users]);
  const earlyAccessLogs = useMemo(() => attendance.filter(a => a.earlyCheckoutApproved === true), [attendance]);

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

  const formatPKTTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('en-US', {
      timeZone: 'Asia/Karachi',
      hour12: true,
      year: 'numeric',
      month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    });
  };

  const handleApproveUser = async (user: User) => {
    setIsProcessing(true);
    const updates = { isApproved: true, registrationStatus: 'APPROVED' as const };
    const response = await dbService.updateUser(user.id, updates);
    if (response === true) setUsers(prev => prev.map(u => u.id === user.id ? { ...u, ...updates } : u));
    setIsProcessing(false);
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#020617] flex items-center justify-center p-8">
        <div className="bg-slate-900/40 backdrop-blur-3xl p-16 rounded-[4rem] shadow-3xl max-w-lg w-full text-center space-y-12 border border-white/5 relative overflow-hidden">
           <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-indigo-500 to-transparent" />
           <div className="w-24 h-24 mx-auto rounded-[2rem] flex items-center justify-center bg-indigo-600 shadow-2xl shadow-indigo-600/30">
             <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
           </div>
           <div className="space-y-4">
             <h1 className="text-4xl font-black text-white tracking-tighter italic">VisionCheck <span className="text-slate-500">Gatekeeper</span></h1>
             <p className="text-slate-500 font-black uppercase text-[10px] tracking-[0.4em]">Administrative Security Protocol</p>
           </div>
           
           {loginStep === 'PIN' ? (
             <form onSubmit={(e) => { e.preventDefault(); if (pinInput === (localStorage.getItem('vc_admin_pin') || DEFAULT_ADMIN_CODE)) setLoginStep('2FA'); else setError("Unauthorized PIN Access."); }} className="space-y-8">
               <div className="relative group">
                 <input type="password" autoFocus value={pinInput} onChange={e => { setPinInput(e.target.value); setError(null); }} className="w-full bg-black/40 border border-white/10 px-8 py-10 rounded-[2.5rem] text-center text-4xl text-white outline-none focus:border-indigo-500/50 transition-all font-mono" placeholder="••••" />
                 {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest mt-4">{error}</p>}
               </div>
               <button type="submit" className="w-full py-7 bg-indigo-600 text-white rounded-[2rem] font-black text-xs uppercase tracking-widest hover:brightness-110 transition-all">Verify Credentials</button>
             </form>
           ) : (
             <form onSubmit={(e) => { e.preventDefault(); if (twoFaInput === calculate2FAToken(policy.admin2FASecret)) { setIsAuthenticated(true); localStorage.setItem(AUTH_KEY, 'true'); } else setError("2FA Token Invalid."); }} className="space-y-8">
                <div className="relative group">
                  <input type="text" autoFocus maxLength={6} value={twoFaInput} onChange={e => { setTwoFaInput(e.target.value); setError(null); }} className="w-full bg-black/40 border border-white/10 px-8 py-10 rounded-[2.5rem] text-center text-5xl font-black text-emerald-400 outline-none focus:border-emerald-500/50 transition-all tracking-[0.2em] font-mono" placeholder="000000" />
                  {error && <p className="text-red-500 text-[10px] font-black uppercase tracking-widest mt-4">{error}</p>}
                </div>
                <button type="submit" className="w-full py-7 bg-emerald-600 text-white rounded-[2rem] font-black text-xs uppercase tracking-widest hover:brightness-110 transition-all">Complete Auth</button>
             </form>
           )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-slate-300 p-8 md:p-12 font-sans">
      <div className="max-w-7xl mx-auto space-y-12">
        <header className="flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="text-center md:text-left">
            <h1 className="text-5xl font-black text-white tracking-tighter italic">VisionCheck Dashboard</h1>
            <p className="text-slate-500 font-bold uppercase text-[10px] tracking-[0.5em] mt-2">Central Personnel Intelligence Command</p>
          </div>
          <div className="flex gap-4">
             <button onClick={() => dbService.getLogs().then(logs => {
               const csv = "Name,Type,Time\n" + (Array.isArray(logs) ? logs : []).map(l => `${l.userName},${l.type},${formatPKTTime(l.timestamp)}`).join("\n");
               const blob = new Blob([csv], { type: 'text/csv' });
               const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'biometric_audit.csv'; link.click();
             })} className="px-8 py-4 bg-white/5 border border-white/10 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-white/10 transition-all flex items-center gap-3">
               <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
               Sync Audit Logs
             </button>
             <button onClick={() => { setIsAuthenticated(false); localStorage.removeItem(AUTH_KEY); }} className="px-8 py-4 bg-red-600/10 border border-red-600/20 text-red-500 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-red-600 hover:text-white transition-all">Lock</button>
          </div>
        </header>

        {/* Dynamic Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
           {[
             { label: 'Active Personnel', val: approvedUsers.length, color: 'indigo' },
             { label: 'Pending Review', val: pendingUsers.length, color: 'amber' },
             { label: 'Security Overrides', val: earlyAccessLogs.length, color: 'red' },
             { label: 'Neural Precision', val: '99.8%', color: 'emerald' }
           ].map((stat, i) => (
             <div key={i} className={`p-8 bg-white/5 border border-white/5 rounded-[2.5rem] space-y-2 relative overflow-hidden group`}>
               <div className={`absolute top-0 right-0 w-24 h-24 bg-${stat.color}-500/5 blur-2xl group-hover:bg-${stat.color}-500/10 transition-all`} />
               <p className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-500">{stat.label}</p>
               <p className={`text-4xl font-black text-white italic tracking-tighter group-hover:scale-105 transition-transform origin-left`}>{stat.val}</p>
             </div>
           ))}
        </div>

        <div className="bg-slate-900/40 backdrop-blur-3xl rounded-[3.5rem] border border-white/5 overflow-hidden min-h-[700px] shadow-2xl">
           <div className="flex gap-2 p-6 bg-white/5 border-b border-white/5 overflow-x-auto">
              {[
                { id: 'AUDIT', label: 'Activity Feed' },
                { id: 'APPROVALS', label: 'Identity Queue' },
                { id: 'TEAM', label: 'Registry' },
                { id: 'CONTROL', label: 'Kernel Config' }
              ].map(tab => (
                <button key={tab.id} onClick={() => setActiveTab(tab.id as any)} className={`px-10 py-4 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' : 'text-slate-500 hover:bg-white/5'}`}>{tab.label}</button>
              ))}
           </div>

           <div className="p-8">
             {activeTab === 'AUDIT' && (
               <div className="overflow-x-auto">
                 <table className="w-full text-left">
                   <thead className="text-[10px] font-black uppercase text-slate-500 border-b border-white/5">
                     <tr><th className="px-8 py-6">Member Identity</th><th className="px-8 py-6">Access Event</th><th className="px-8 py-6">Validity</th><th className="px-8 py-6 text-right">Node Timestamp</th></tr>
                   </thead>
                   <tbody className="divide-y divide-white/5">
                     {attendance.map(a => (
                       <tr key={a.id} className="hover:bg-white/[0.02] transition-colors group">
                         <td className="px-8 py-7">
                           <p className="font-black text-white text-lg tracking-tight">{a.userName}</p>
                           <p className="text-[9px] text-slate-500 uppercase tracking-widest">Authorized Access</p>
                         </td>
                         <td className="px-8 py-7">
                           <span className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase ${a.type === 'CHECK_IN' ? 'bg-indigo-500/10 text-indigo-400' : 'bg-emerald-500/10 text-emerald-400'}`}>{a.type}</span>
                         </td>
                         <td className="px-8 py-7">
                           {a.earlyCheckoutApproved ? 
                             <div className="flex items-center gap-2"><span className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" /><span className="text-amber-500 text-[10px] font-black uppercase">Admin Override</span></div> : 
                             <div className="flex items-center gap-2"><span className="w-2 h-2 bg-emerald-500 rounded-full" /><span className="text-slate-500 text-[10px] font-black uppercase tracking-widest">Neural Pass</span></div>}
                         </td>
                         <td className="px-8 py-7 text-right">
                           <p className="text-[11px] font-mono font-bold text-slate-400">{formatPKTTime(a.timestamp)}</p>
                         </td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
             )}

             {activeTab === 'APPROVALS' && (
               <div className="space-y-12">
                 <div className="flex items-center gap-4">
                   <h2 className="text-3xl font-black italic tracking-tight text-white">Identity Verification Queue</h2>
                   {pendingUsers.length > 0 && <span className="bg-amber-500 text-black px-4 py-1.5 rounded-full text-[10px] font-black">{pendingUsers.length} PENDING</span>}
                 </div>
                 {pendingUsers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-32 space-y-6">
                       <div className="w-24 h-24 bg-white/5 rounded-[2.5rem] flex items-center justify-center border border-white/5">
                         <svg className="h-10 w-10 text-slate-700" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                       </div>
                       <p className="text-slate-500 font-black uppercase text-[10px] tracking-[0.5em]">No Pending Identity Requests</p>
                    </div>
                 ) : (
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                     {pendingUsers.map(u => (
                       <div key={u.id} className="p-10 bg-white/5 border border-white/5 rounded-[3rem] hover:border-indigo-500/30 transition-all group relative overflow-hidden">
                          <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 blur-3xl" />
                          <div className="flex items-start gap-8 relative z-10">
                            <div className="relative">
                              <img src={u.photo} className="w-24 h-24 rounded-[2rem] object-cover ring-4 ring-white/5 shadow-2xl group-hover:scale-105 transition-transform" />
                              {u.biometricCredentialId && <div className="absolute -top-2 -left-2 bg-emerald-500 p-1.5 rounded-lg shadow-lg" title="Phone Key Attached"><svg className="h-3 w-3 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg></div>}
                            </div>
                            <div className="space-y-4 flex-1">
                              <div>
                                <p className="text-2xl font-black text-white tracking-tight">{u.name}</p>
                                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">{u.role} • ID: {u.employeeId}</p>
                              </div>
                              <div className="flex gap-4 pt-4">
                                <button disabled={isProcessing} onClick={() => dbService.deleteUser(u.id).then(loadData)} className="flex-1 py-4 bg-red-600/10 hover:bg-red-600 hover:text-white text-red-500 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all">Reject</button>
                                <button disabled={isProcessing} onClick={() => handleApproveUser(u)} className="flex-[2] py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-indigo-600/20 transition-all">Approve Access</button>
                              </div>
                            </div>
                          </div>
                       </div>
                     ))}
                   </div>
                 )}
               </div>
             )}

             {activeTab === 'TEAM' && (
               <table className="w-full text-left">
                 <thead className="text-[10px] font-black uppercase text-slate-500 border-b border-white/5">
                   <tr><th className="px-8 py-6">Member Profile</th><th className="px-8 py-6">Identity Metrics</th><th className="px-8 py-6">Secured via</th><th className="px-8 py-6 text-right">Protocols</th></tr>
                 </thead>
                 <tbody className="divide-y divide-white/5">
                   {approvedUsers.map(u => (
                     <tr key={u.id} className="hover:bg-white/[0.02] transition-colors group">
                       <td className="px-8 py-7">
                         <div className="flex items-center gap-6">
                           <img src={u.photo} className="w-14 h-14 rounded-2xl object-cover ring-2 ring-white/5" />
                           <div>
                             <p className="font-black text-white text-lg tracking-tight">{u.name}</p>
                             <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">{u.employeeId}</p>
                           </div>
                         </div>
                       </td>
                       <td className="px-8 py-7">
                         <p className="text-[10px] font-black uppercase text-slate-400 group-hover:text-indigo-400 transition-colors">{u.role}</p>
                         <p className="text-[9px] text-slate-600 font-bold uppercase tracking-widest">Permanent Registry</p>
                       </td>
                       <td className="px-8 py-7">
                         {u.biometricCredentialId ? 
                           <span className="inline-flex items-center gap-2 text-emerald-500 text-[10px] font-black uppercase"><div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" /> Hardware Key</span> : 
                           <span className="text-slate-600 text-[10px] font-black uppercase tracking-widest">Face Only</span>}
                       </td>
                       <td className="px-8 py-7 text-right">
                         <button onClick={() => confirm("Revoke permanent access?") && dbService.deleteUser(u.id).then(loadData)} className="p-3 bg-red-600/10 hover:bg-red-600 text-red-500 hover:text-white rounded-xl transition-all"><svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button>
                       </td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             )}

             {activeTab === 'CONTROL' && (
               <div className="grid grid-cols-1 md:grid-cols-2 gap-12 p-8">
                  <div className="space-y-10">
                    <div className="space-y-4">
                      <h3 className="text-2xl font-black italic tracking-tight text-white">Dynamic Security</h3>
                      <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.4em]">Rotating Access Credentials</p>
                    </div>
                    
                    <div className="p-12 bg-black/40 rounded-[3rem] border border-white/5 space-y-10 shadow-2xl relative overflow-hidden">
                       <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/5 blur-[80px]" />
                       <div className="flex justify-between items-center relative z-10">
                         <div>
                           <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-500 mb-2">Daily Session PIN</p>
                           <p className="text-7xl font-black italic tracking-tighter text-white font-mono">{dbService.calculateDailyPIN(policy.dailyBypassSecret)}</p>
                         </div>
                         <button onClick={() => dbService.savePolicy({ ...policy, dailyBypassSecret: Math.random().toString(36).slice(2) }).then(loadData)} className="p-5 bg-white/5 rounded-2xl hover:bg-indigo-600 hover:text-white transition-all text-indigo-400 border border-white/5">
                           <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                         </button>
                       </div>
                       <p className="text-[9px] text-slate-600 font-bold uppercase tracking-[0.2em] relative z-10">Valid for current 24H cycle in PKT timezone.</p>
                    </div>

                    <div className="p-12 bg-indigo-600 rounded-[3rem] text-white space-y-10 shadow-2xl relative group overflow-hidden">
                       <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                       <div className="flex justify-between items-center relative z-10">
                         <div>
                           <p className="text-[10px] font-black uppercase tracking-[0.4em] text-white/50 mb-2">Admin 2FA Token</p>
                           <p className="text-7xl font-black italic tracking-tighter text-white font-mono">{calculate2FAToken(policy.admin2FASecret)}</p>
                         </div>
                         <div className="w-14 h-14 bg-white/20 rounded-2xl flex items-center justify-center animate-pulse">
                            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
                         </div>
                       </div>
                       <p className="text-[9px] font-black uppercase tracking-[0.4em] text-white/70 relative z-10">Rotating every 5 minutes • Phase Locked</p>
                    </div>
                  </div>

                  <div className="space-y-10">
                    <div className="space-y-4">
                      <h3 className="text-2xl font-black italic tracking-tight text-white">Kernel Policies</h3>
                      <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.4em]">System Governance</p>
                    </div>

                    <div className="space-y-6">
                      {[
                        { label: 'Shift Window Enforcement', desc: 'Strict 8-hour duration tracking', active: policy.enforceShiftDuration, toggle: () => dbService.savePolicy({ ...policy, enforceShiftDuration: !policy.enforceShiftDuration }).then(loadData) },
                        { label: 'Neural Matching Threshold', desc: '0.6 Euclidean distance factor', active: true, readOnly: true },
                        { label: 'Hardware Key Required', desc: 'Mandatory phone biometrics (WIP)', active: false, readOnly: true }
                      ].map((item, i) => (
                        <div key={i} className="flex items-center justify-between p-8 bg-white/5 border border-white/5 rounded-[2.5rem] group hover:border-white/10 transition-all">
                           <div>
                             <p className="font-black text-white uppercase text-[11px] tracking-widest">{item.label}</p>
                             <p className="text-[10px] text-slate-500 font-bold italic">{item.desc}</p>
                           </div>
                           {item.readOnly ? (
                              <span className="text-[9px] font-black uppercase text-slate-700">READ_ONLY</span>
                           ) : (
                             <button onClick={item.toggle} className={`w-14 h-8 rounded-full transition-all relative ${item.active ? 'bg-indigo-600' : 'bg-slate-800'}`}>
                                <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${item.active ? 'right-1' : 'left-1'}`} />
                             </button>
                           )}
                        </div>
                      ))}
                    </div>
                  </div>
               </div>
             )}
           </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
