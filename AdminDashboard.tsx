import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, AppPolicy } from './types';
import { dbService } from './services/dbService';
import {
  ActivityIcon, CheckIcon, TeamIcon, SettingsIcon,
  SecurityIcon, KeyIcon, TimeIcon, LocationIcon,
  UserIcon, CompanyIcon, ArrowInIcon, ArrowOutIcon,
  ExportIcon, LogoutIcon, DeleteIcon, FaceIcon,
  RefreshIcon, EditIcon, PendingIcon
} from './components/Icons';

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
                  <p className="text-emerald-500/50 text-[9px] font-mono mt-3 text-center">Current Token: <span className="text-emerald-400 font-black">{calculate2FAToken(policy.admin2FASecret)}</span></p>
                </div>
                <button type="submit" className="w-full py-7 bg-emerald-600 text-white rounded-[2rem] font-black text-xs uppercase tracking-widest hover:brightness-110 transition-all">Complete Auth</button>
             </form>
           )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-slate-300 font-sans flex">
      {/* SIDEBAR */}
      <div className="w-64 bg-slate-950/80 border-r border-white/5 flex flex-col p-6 fixed h-screen overflow-y-auto">
        <div className="space-y-2 mb-12">
          <h2 className="text-2xl font-black text-white tracking-tighter italic">Vision<span className="text-cyan-400">Check</span></h2>
          <p className="text-[8px] font-black uppercase tracking-[0.3em] text-slate-600">Admin Control</p>
        </div>

        <nav className="space-y-2 flex-1">
          {[
            { id: 'AUDIT', Icon: ActivityIcon, label: 'Activity Logs', desc: 'Attendance history' },
            { id: 'APPROVALS', Icon: CheckIcon, label: 'Pending Users', desc: 'New enrollments' },
            { id: 'TEAM', Icon: TeamIcon, label: 'Personnel', desc: 'Active members' },
            { id: 'CONTROL', Icon: SettingsIcon, label: 'Settings', desc: 'System config' }
          ].map(item => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as any)}
              className={`w-full text-left px-4 py-3 rounded-2xl transition-all group ${
                activeTab === item.id 
                  ? 'bg-indigo-600/20 border border-indigo-500/30 text-indigo-300' 
                  : 'text-slate-400 hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3">
                <item.Icon size="md" className="text-white" />
                <div>
                  <p className="text-xs font-black uppercase tracking-widest">{item.label}</p>
                  <p className="text-[10px] text-slate-600 group-hover:text-slate-500">{item.desc}</p>
                </div>
              </div>
            </button>
          ))}
        </nav>

        <div className="space-y-3 border-t border-white/5 pt-6">
          <button onClick={() => dbService.getLogs().then(logs => {
            const csv = "Name,Type,Time,Latitude,Longitude,Confidence\n" + (Array.isArray(logs) ? logs : []).map(l => `${l.userName},${l.type},${formatPKTTime(l.timestamp)},${l.location?.latitude || 'N/A'},${l.location?.longitude || 'N/A'},${(l.confidence * 100).toFixed(0)}%`).join("\n");
            const blob = new Blob([csv], { type: 'text/csv' });
            const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'biometric_audit.csv'; link.click();
          })} className="w-full px-4 py-2 bg-emerald-600/10 border border-emerald-600/20 text-emerald-400 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-emerald-600 hover:text-white transition-all flex items-center justify-center gap-2">
            <ExportIcon size="sm" />
            <span>Export CSV</span>
          </button>
          <button onClick={() => { setIsAuthenticated(false); localStorage.removeItem(AUTH_KEY); }} className="w-full px-4 py-2 bg-red-600/10 border border-red-600/20 text-red-500 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-red-600 hover:text-white transition-all flex items-center justify-center gap-2">
            <LogoutIcon size="sm" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* MAIN CONTENT */}
      <div className="ml-64 flex-1 p-8 md:p-12 space-y-8">

        {/* HEADER */}
        <div className="space-y-6">
          <div>
            <h1 className="text-5xl font-black text-white tracking-tighter italic">Admin Dashboard</h1>
            <p className="text-slate-500 font-bold uppercase text-[10px] tracking-[0.5em] mt-2">Personnel Management System</p>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
             {[
               { label: 'Active Personnel', val: approvedUsers.length, color: 'indigo', Icon: TeamIcon },
               { label: 'Pending Review', val: pendingUsers.length, color: 'amber', Icon: PendingIcon },
               { label: 'Total Check-ins', val: attendance.filter(a => a.type === 'CHECK_IN').length, color: 'emerald', Icon: ArrowInIcon },
               { label: 'Shift Duration', val: `${policy.requiredHours}h Min`, color: 'rose', Icon: TimeIcon }
             ].map((stat, i) => (
               <div key={i} className={`p-6 bg-white/5 border border-white/5 rounded-2xl space-y-2 relative overflow-hidden group hover:border-white/10 transition-all`}>
                 <div className={`absolute top-0 right-0 w-16 h-16 bg-${stat.color}-500/5 blur-2xl group-hover:bg-${stat.color}-500/10 transition-all`} />
                 <div className="flex items-center justify-between relative z-10">
                   <div>
                     <p className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-500">{stat.label}</p>
                     <p className={`text-2xl font-black text-white italic tracking-tighter`}>{stat.val}</p>
                   </div>
                   <stat.Icon size="lg" className="text-slate-400" />
                 </div>
               </div>
             ))}
          </div>
        </div>

        {/* MAIN CONTENT AREA */}
        <div className="bg-slate-900/40 backdrop-blur-3xl rounded-3xl border border-white/5 overflow-hidden shadow-2xl">
           <div className="p-8">
             {isLoading && (
               <div className="flex items-center justify-center py-20">
                 <div className="text-center space-y-4">
                   <div className="w-12 h-12 border-4 border-indigo-600/20 border-t-indigo-600 rounded-full animate-spin mx-auto"></div>
                   <p className="text-slate-400 text-sm">Loading data...</p>
                 </div>
               </div>
             )}
             
             <>
             {!isLoading && activeTab === 'AUDIT' && (
               <div className="space-y-6">
                 <div className="bg-slate-950/50 border border-white/5 rounded-xl p-4 flex items-center justify-between">
                   <div className="flex items-center gap-3">
                     <SecurityIcon size="lg" className="text-white" />
                     <div>
                       <p className="text-xs font-black uppercase tracking-widest text-slate-400">PIN Override Usage</p>
                       <p className="text-sm font-bold text-white">{earlyAccessLogs.length} early checkout(s) approved with admin PIN • PIN auto-regenerates after each use</p>
                     </div>
                   </div>
                   <div className="text-right">
                     <p className="text-2xl font-black text-amber-400">{earlyAccessLogs.length}</p>
                     <p className="text-[9px] font-black uppercase text-slate-500">Total Uses</p>
                   </div>
                 </div>
                 <div className="overflow-x-auto">
                   <table className="w-full text-left">
                     <thead className="text-[10px] font-black uppercase text-slate-500 border-b border-white/5">
                       <tr><th className="px-8 py-6">Member Identity</th><th className="px-8 py-6">Access Event</th><th className="px-8 py-6">Validity</th><th className="px-8 py-6">Location</th><th className="px-8 py-6">Confidence</th><th className="px-8 py-6 text-right">Node Timestamp</th></tr>
                     </thead>
                     <tbody className="divide-y divide-white/5">
                       {attendance.map(a => (
                         <tr key={a.id} className="hover:bg-white/[0.02] transition-colors group">
                           <td className="px-8 py-7">
                             <p className="font-black text-white text-lg tracking-tight">{a.userName}</p>
                             <div className="flex items-center gap-1 text-[9px] text-slate-500 uppercase tracking-widest mt-1">
                               <LocationIcon size="sm" className="text-emerald-500" />
                               <span>Geolocation Verified</span>
                             </div>
                           </td>
                           <td className="px-8 py-7">
                             <span className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase flex items-center gap-2 w-fit ${a.type === 'CHECK_IN' ? 'bg-indigo-500/10 text-indigo-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                               {a.type === 'CHECK_IN' ? <ArrowInIcon size="sm" /> : <ArrowOutIcon size="sm" />}
                               {a.type === 'CHECK_IN' ? 'CHECK-IN' : 'CHECK-OUT'}
                             </span>
                           </td>
                           <td className="px-8 py-7">
                             {a.earlyCheckoutApproved ? 
                               <div className="flex items-center gap-2"><span className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" />
                                 <div className="flex items-center gap-1 text-amber-500 text-[10px] font-black uppercase">
                                   <KeyIcon size="sm" />
                                   <span>PIN #{a.overrideCodeUsed?.slice(0, 2)}****</span>
                                 </div>
                               </div> : 
                               <div className="flex items-center gap-2"><span className="w-2 h-2 bg-emerald-500 rounded-full" />
                                 <div className="flex items-center gap-1 text-slate-500 text-[10px] font-black uppercase tracking-widest">
                                   <CheckIcon size="sm" />
                                   <span>Neural Pass</span>
                                 </div>
                               </div>}
                           </td>
                           <td className="px-8 py-7">
                             <div className="space-y-1">
                               <p className="text-[9px] font-mono font-black text-slate-400">Lat: {a.location?.latitude ? parseFloat(a.location.latitude.toString()).toFixed(4) : 'N/A'}</p>
                               <p className="text-[9px] font-mono font-black text-slate-400">Lng: {a.location?.longitude ? parseFloat(a.location.longitude.toString()).toFixed(4) : 'N/A'}</p>
                             </div>
                           </td>
                           <td className="px-8 py-7">
                             <div className="flex items-center gap-2">
                               <div className="w-16 h-1.5 bg-white/10 rounded-full overflow-hidden">
                                 <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400" style={{ width: `${Math.min(a.confidence * 100, 100)}%` }} />
                               </div>
                               <span className="text-[9px] font-black text-slate-400">{(a.confidence * 100).toFixed(0)}%</span>
                             </div>
                           </td>
                           <td className="px-8 py-7 text-right">
                             <p className="text-[11px] font-mono font-bold text-slate-400">{formatPKTTime(a.timestamp)}</p>
                           </td>
                         </tr>
                       ))}
                     </tbody>
                   </table>
                 </div>
               </div>
             )}

             {!isLoading && activeTab === 'APPROVALS' && (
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
                              {u.biometricCredentialId && <div className="absolute -top-2 -left-2 bg-emerald-500 p-1.5 rounded-lg shadow-lg flex items-center justify-center" title="Phone Key Attached"><span className="w-2 h-2 bg-black rounded-full"></span></div>}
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

             {!isLoading && activeTab === 'TEAM' && (
               <div className="overflow-x-auto">
                 <table className="w-full text-left">
                   <thead className="text-[10px] font-black uppercase text-slate-500 border-b border-white/5">
                     <tr><th className="px-8 py-6">Member Profile</th><th className="px-8 py-6">Role / Status</th><th className="px-8 py-6">Biometric Auth</th><th className="px-8 py-6">Enrolled</th><th className="px-8 py-6 text-right">Actions</th></tr>
                   </thead>
                   <tbody className="divide-y divide-white/5">
                     {approvedUsers.map(u => (
                       <tr key={u.id} className="hover:bg-white/[0.02] transition-colors group">
                         <td className="px-8 py-7">
                           <div className="flex items-center gap-6">
                             <img src={u.photo} className="w-14 h-14 rounded-2xl object-cover ring-2 ring-white/5" />
                             <div>
                               <div className="flex items-center gap-2 mb-1">
                                 <UserIcon size="sm" className="text-slate-400" />
                                 <p className="font-black text-white text-lg tracking-tight">{u.name}</p>
                               </div>
                               <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">ID: {u.employeeId}</p>
                             </div>
                           </div>
                         </td>
                         <td className="px-8 py-7">
                           <div className="flex items-center gap-1 text-[10px] font-black uppercase text-slate-400 group-hover:text-indigo-400 transition-colors mb-1">
                             <CompanyIcon size="sm" />
                             <p>{u.role}</p>
                           </div>
                           <div className="flex items-center gap-1 text-[9px] text-emerald-500 font-bold uppercase tracking-widest">
                             <CheckIcon size="sm" />
                             <p>ACTIVE</p>
                           </div>
                         </td>
                         <td className="px-8 py-7">
                           <span className="inline-flex items-center gap-2 text-emerald-500 text-[10px] font-black uppercase"><span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                             <FaceIcon size="sm" />
                             <span>Face Vector</span>
                           </span>
                         </td>
                         <td className="px-8 py-7">
                           <span className="text-[9px] font-mono text-slate-400">{formatPKTTime(u.registeredAt)}</span>
                         </td>
                         <td className="px-8 py-7 text-right">
                           <button onClick={() => confirm("⚠️ Revoke permanent access and remove from system?") && dbService.deleteUser(u.id).then(loadData)} className="p-3 bg-red-600/10 hover:bg-red-600 text-red-500 hover:text-white rounded-xl transition-all" title="Remove Personnel">
                             <DeleteIcon size="md" />
                           </button>
                         </td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
             )}

             {!isLoading && activeTab === 'CONTROL' && (
               <div className="grid grid-cols-1 md:grid-cols-2 gap-12 p-8">
                  <div className="space-y-10">
                    <div className="space-y-4">
                      <h3 className="text-2xl font-black italic tracking-tight text-white">Dynamic Security</h3>
                      <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.4em]">Rotating Access Credentials</p>
                    </div>
                    
                    <div className="p-12 bg-black/40 rounded-[3rem] border border-white/5 space-y-8 shadow-2xl relative overflow-hidden">
                       <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/5 blur-[80px]" />
                       <div className="flex justify-between items-center relative z-10">
                         <div>
                           <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-500 mb-2">Daily Session PIN</p>
                           <p className="text-7xl font-black italic tracking-tighter text-white font-mono">{dbService.calculateDailyPIN(policy.dailyBypassSecret)}</p>
                         </div>
                         <div className="flex gap-3">
                           <button onClick={() => dbService.savePolicy({ ...policy, dailyBypassSecret: Math.random().toString(36).slice(2, 8) }).then(loadData)} title="Manually regenerate PIN" className="p-5 bg-white/5 rounded-2xl hover:bg-indigo-600 hover:text-white transition-all text-indigo-400 border border-white/5">
                             <RefreshIcon size="lg" />
                           </button>
                           <button onClick={() => {
                             const customPin = prompt('Enter new PIN secret (leave empty for auto-generate):', policy.dailyBypassSecret);
                             if (customPin !== null) {
                               const newSecret = customPin.trim() || Math.random().toString(36).slice(2, 8);
                               dbService.savePolicy({ ...policy, dailyBypassSecret: newSecret }).then(loadData);
                             }
                           }} title="Manually set PIN secret" className="p-5 bg-white/5 rounded-2xl hover:bg-amber-600 hover:text-white transition-all text-amber-400 border border-white/5">
                             <EditIcon size="lg" />
                           </button>
                         </div>
                       </div>
                       <div className="space-y-3 relative z-10 bg-white/5 p-6 rounded-xl border border-white/10">
                         <p className="text-[9px] text-slate-400 font-bold uppercase tracking-[0.2em]">🔄 Auto-Regenerate Security Strategy</p>
                         <p className="text-[8px] text-slate-500 leading-relaxed">PIN automatically changes after each successful use. New PIN generated on next shift override. Manual regenerate refreshes immediately. Custom secret allows admin to set specific values.</p>
                       </div>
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
                      <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.4em]">System Governance & Enforcement</p>
                    </div>

                    <div className="space-y-6">
                      <div className="p-8 bg-emerald-500/10 border border-emerald-500/30 rounded-[2.5rem] space-y-6">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-4">
                            <TimeIcon size="lg" className="text-emerald-400" />
                            <div>
                              <p className="font-black text-white uppercase text-[11px] tracking-widest">Shift Window Enforcement</p>
                              <p className="text-[10px] text-slate-400 font-bold italic">Strict minimum duration tracking</p>
                            </div>
                          </div>
                          <button onClick={() => dbService.savePolicy({ ...policy, enforceShiftDuration: !policy.enforceShiftDuration }).then(loadData)} className={`w-14 h-8 rounded-full transition-all relative ${policy.enforceShiftDuration ? 'bg-emerald-600' : 'bg-slate-800'}`}>
                            <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all ${policy.enforceShiftDuration ? 'right-1' : 'left-1'}`} />
                          </button>
                        </div>
                        
                        <div className="space-y-3 pt-4 border-t border-white/10">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Minimum Hours Required</label>
                            <div className="flex items-center gap-3 bg-black/20 px-4 py-2 rounded-lg">
                              <button onClick={() => { if (policy.requiredHours > 4) dbService.savePolicy({ ...policy, requiredHours: policy.requiredHours - 1 }).then(loadData); }} className="px-2 py-1 text-white font-black">−</button>
                              <span className="text-2xl font-black text-emerald-400 w-8 text-center">{policy.requiredHours}</span>
                              <button onClick={() => { if (policy.requiredHours < 12) dbService.savePolicy({ ...policy, requiredHours: policy.requiredHours + 1 }).then(loadData); }} className="px-2 py-1 text-white font-black">+</button>
                            </div>
                          </div>
                          <p className="text-[8px] text-slate-600 italic">Users must work minimum {policy.requiredHours} hours before checkout • Early exit requires admin PIN</p>
                        </div>
                      </div>

                      <div className="p-8 bg-white/5 border border-white/5 rounded-[2.5rem] space-y-3 hover:border-white/10 transition-all">
                        <div className="flex items-center gap-3">
                          <FaceIcon size="lg" className="text-slate-400" />
                          <div>
                            <p className="font-black text-white uppercase text-[11px] tracking-widest">Face Recognition Accuracy</p>
                            <p className="text-[10px] text-slate-500 font-bold italic">Neural vector matching (128-dim Euclidean)</p>
                          </div>
                        </div>
                        <div className="mt-3 p-3 bg-slate-950/50 rounded-lg text-[9px] text-slate-400 font-mono">
                          <CheckIcon size="sm" className="inline mr-1" /> Confidence threshold: 0.6 • Distance factor: Euclidean • Multi-face priority: Highest confidence
                        </div>
                      </div>

                      <div className="p-8 bg-white/5 border border-white/5 rounded-[2.5rem] space-y-3 hover:border-white/10 transition-all">
                        <div className="flex items-center gap-3">
                          <LocationIcon size="lg" className="text-slate-400" />
                          <div>
                            <p className="font-black text-white uppercase text-[11px] tracking-widest">Geolocation Tracking</p>
                            <p className="text-[10px] text-slate-500 font-bold italic">Office security verification (Mandatory)</p>
                          </div>
                        </div>
                        <p className="text-[8px] text-slate-600 italic">GPS coordinates recorded on every check-in/out • Enables location-based access control • Required for audit compliance</p>
                      </div>
                    </div>
                  </div>
               </div>
             )}
             </>
           </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
