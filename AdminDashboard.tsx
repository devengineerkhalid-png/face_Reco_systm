
import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';

const DEFAULT_ADMIN_CODE = "ADMIN123";

const AdminDashboard: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [adminPin, setAdminPin] = useState(DEFAULT_ADMIN_CODE);
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [minShiftHours, setMinShiftHours] = useState(8);

  useEffect(() => {
    const savedUsers = localStorage.getItem('vc_users');
    const savedLogs = localStorage.getItem('vc_logs');
    const savedPin = localStorage.getItem('vc_admin_pin');
    const savedHours = localStorage.getItem('vc_min_hours');

    if (savedUsers) setUsers(JSON.parse(savedUsers));
    if (savedLogs) setAttendance(JSON.parse(savedLogs));
    if (savedPin) setAdminPin(savedPin);
    if (savedHours) setMinShiftHours(Number(savedHours));
  }, []);

  const stats = useMemo(() => {
    const checkOuts = attendance.filter(a => a.type === 'CHECK_OUT');
    let totalDurationMs = 0;
    let complianceViolations = 0;

    checkOuts.forEach(out => {
      const inLog = attendance.find(a => 
        a.userId === out.userId && a.type === 'CHECK_IN' && 
        new Date(a.timestamp).toDateString() === new Date(out.timestamp).toDateString() &&
        a.timestamp < out.timestamp
      );
      if (inLog) {
        const diff = out.timestamp - inLog.timestamp;
        totalDurationMs += diff;
        if (diff < minShiftHours * 3600000) complianceViolations++;
      }
    });

    const getPeak = (type: AttendanceType) => {
      const logs = attendance.filter(a => a.type === type);
      if (!logs.length) return 'N/A';
      const hours = logs.map(a => new Date(a.timestamp).getHours());
      const counts: Record<number, number> = {};
      hours.forEach(h => counts[h] = (counts[h] || 0) + 1);
      const peak = Object.entries(counts).sort((a,b) => b[1]-a[1])[0]?.[0];
      const p = parseInt(peak!);
      return p === 0 ? '12AM' : p > 12 ? `${p-12}PM` : `${p}${p===12?'PM':'AM'}`;
    };

    return {
      avgShift: checkOuts.length ? (totalDurationMs / checkOuts.length / 3600000).toFixed(1) : "0",
      complianceViolations,
      peakIn: getPeak('CHECK_IN'),
      peakOut: getPeak('CHECK_OUT')
    };
  }, [attendance, minShiftHours]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput === adminPin) setIsAuthenticated(true);
    else alert("Invalid PIN. Use " + DEFAULT_ADMIN_CODE + " if not changed.");
  };

  const exportCSV = () => {
    const headers = ['Employee Name', 'Action', 'Date', 'Time', 'Latitude', 'Longitude'];
    const rows = attendance.map(a => [
      a.userName, 
      a.type, 
      new Date(a.timestamp).toLocaleDateString(),
      new Date(a.timestamp).toLocaleTimeString(),
      a.location?.latitude || 'N/A',
      a.location?.longitude || 'N/A'
    ]);
    const content = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance_log_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-slate-900 border border-white/5 p-12 rounded-[3rem] shadow-2xl max-w-md w-full text-center space-y-8 animate-in zoom-in-95 duration-500">
           <div className="bg-indigo-600 text-white w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-indigo-500/20 shadow-2xl">
             <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
           </div>
           <div className="space-y-2">
             <h1 className="text-3xl font-black text-white">Admin Backend</h1>
             <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Authorized Personnel Only</p>
           </div>
           <input 
             type="password" 
             autoFocus
             value={pinInput} 
             onChange={e => setPinInput(e.target.value)} 
             placeholder="Enter Security PIN" 
             className="w-full px-6 py-5 rounded-2xl bg-slate-950 border border-white/10 outline-none focus:border-indigo-500 text-center text-2xl tracking-[0.5em] font-black text-white transition-all" 
           />
           <button type="submit" className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-700 active:scale-95 transition-all shadow-xl shadow-indigo-500/10">Unlock Dashboard</button>
           <p className="text-slate-600 text-[10px] font-bold uppercase">Default PIN: {DEFAULT_ADMIN_CODE}</p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12 selection:bg-indigo-100">
      <div className="max-w-6xl mx-auto space-y-10">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-1">
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">System Dashboard</h1>
            <p className="text-slate-500 font-bold uppercase text-[10px] tracking-widest">VisionCheck AI Audit Control</p>
          </div>
          <div className="flex flex-wrap gap-3">
             <button onClick={exportCSV} className="px-6 py-3 bg-emerald-600 text-white font-black rounded-2xl shadow-lg hover:bg-emerald-700 active:scale-95 transition-all flex items-center gap-2 text-sm">
               <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
               Export .CSV
             </button>
             <button onClick={() => setIsAuthenticated(false)} className="px-6 py-3 bg-white text-red-600 border border-red-100 font-black rounded-2xl text-sm hover:bg-red-50 transition-colors">Lock Session</button>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 animate-in slide-in-from-top-4 duration-500">
           {[
             { label: 'Avg Shift', val: `${stats.avgShift}h`, color: 'bg-indigo-600', text: 'text-white' },
             { label: 'Compliance Alerts', val: stats.complianceViolations, color: 'bg-white', text: 'text-red-600' },
             { label: 'Peak Check-In', val: stats.peakIn, color: 'bg-white', text: 'text-slate-800' },
             { label: 'Peak Check-Out', val: stats.peakOut, color: 'bg-white', text: 'text-slate-800' },
           ].map((s, i) => (
             <div key={i} className={`${s.color} p-8 rounded-[2.5rem] shadow-sm border border-slate-200 flex flex-col justify-between h-44 transition-transform hover:scale-[1.02]`}>
                <p className={`text-[10px] font-black uppercase tracking-widest ${s.text} opacity-60`}>{s.label}</p>
                <p className={`text-5xl font-black ${s.text} tracking-tighter`}>{s.val}</p>
             </div>
           ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
           <div className="lg:col-span-2 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden">
             <div className="p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
               <h3 className="font-black text-xl text-slate-800 uppercase tracking-tight">Staff Database</h3>
               <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 bg-white px-4 py-1.5 rounded-full border border-slate-200">{users.length} Enrolled</span>
             </div>
             <div className="overflow-x-auto max-h-[500px]">
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100">
                   <tr><th className="px-8 py-5">Employee</th><th className="px-8 py-5">ID</th><th className="px-8 py-5">Role</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {users.map(u => (
                     <tr key={u.id} className="hover:bg-slate-50 transition-colors group">
                       <td className="px-8 py-5 flex items-center gap-4">
                         <img src={u.photo} className="w-12 h-12 rounded-2xl object-cover ring-2 ring-slate-100 group-hover:ring-indigo-200 transition-all" />
                         <span className="font-black text-slate-700">{u.name}</span>
                       </td>
                       <td className="px-8 py-5 text-slate-400 font-mono text-xs">{u.employeeId}</td>
                       <td className="px-8 py-5">
                         <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-full font-bold text-[10px] uppercase">{u.role}</span>
                       </td>
                     </tr>
                   ))}
                   {users.length === 0 && (
                     <tr>
                       <td colSpan={3} className="px-8 py-20 text-center text-slate-400 font-bold italic">No employees enrolled in system database.</td>
                     </tr>
                   )}
                 </tbody>
               </table>
             </div>
           </div>

           <div className="space-y-6">
              <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-200 space-y-6">
                 <h3 className="font-black text-xl text-slate-800 border-b border-slate-100 pb-4">Shift Policy</h3>
                 <div className="space-y-4">
                   <div className="flex justify-between items-end">
                     <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Min. Hours Requirement</label>
                     <span className="text-3xl font-black text-indigo-600">{minShiftHours}h</span>
                   </div>
                   <input 
                     type="range" 
                     min="1" 
                     max="12" 
                     value={minShiftHours} 
                     onChange={e => {
                       setMinShiftHours(Number(e.target.value)); 
                       localStorage.setItem('vc_min_hours', e.target.value)
                     }} 
                     className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600" 
                   />
                   <p className="text-[9px] text-slate-400 font-medium">Controls shift compliance flags in reports.</p>
                 </div>
              </div>

              <div className="bg-slate-900 p-10 rounded-[3rem] shadow-2xl text-white space-y-6">
                 <h3 className="font-black text-xl border-b border-white/10 pb-4">Security</h3>
                 <div className="space-y-4">
                   <label className="text-[10px] font-black uppercase tracking-widest text-white/40">Update Dashboard PIN</label>
                   <input 
                     type="text" 
                     placeholder="New PIN (Enter to Save)"
                     className="w-full bg-white/5 border border-white/10 px-6 py-5 rounded-2xl font-black text-center text-xl tracking-[0.3em] outline-none focus:border-indigo-500 transition-all"
                     onKeyDown={e => {
                        if (e.key === 'Enter') {
                          const val = (e.target as HTMLInputElement).value;
                          if (val.length < 4) return alert("PIN must be at least 4 characters.");
                          setAdminPin(val);
                          localStorage.setItem('vc_admin_pin', val);
                          (e.target as HTMLInputElement).value = '';
                          alert("System PIN Updated successfully.");
                        }
                     }}
                   />
                   <p className="text-[9px] text-slate-500 font-medium italic text-center">System logout recommended after PIN change.</p>
                 </div>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
