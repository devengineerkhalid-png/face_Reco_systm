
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
      const hours = attendance.filter(a => a.type === type).map(a => new Date(a.timestamp).getHours());
      const counts: Record<number, number> = {};
      hours.forEach(h => counts[h] = (counts[h] || 0) + 1);
      const peak = Object.entries(counts).sort((a,b) => b[1]-a[1])[0]?.[0];
      if (!peak) return 'N/A';
      const p = parseInt(peak);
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
    else alert("Invalid PIN");
  };

  const exportCSV = () => {
    const headers = ['Employee', 'Action', 'Time', 'Location'];
    const rows = attendance.map(a => [a.userName, a.type, new Date(a.timestamp).toLocaleString(), a.location ? `${a.location.latitude},${a.location.longitude}` : 'N/A']);
    const content = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-white p-12 rounded-[3rem] shadow-2xl max-w-md w-full text-center space-y-8">
           <div className="bg-slate-900 text-white w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-xl"><svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg></div>
           <h1 className="text-3xl font-black text-slate-900">Admin Backend</h1>
           <input type="password" value={pinInput} onChange={e => setPinInput(e.target.value)} placeholder="Enter Secure PIN" className="w-full px-6 py-4 rounded-2xl bg-slate-50 border-2 border-slate-100 outline-none focus:border-indigo-600 text-center text-2xl tracking-[0.5em] font-black" />
           <button type="submit" className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-lg hover:bg-black transition-all">Unlock Dashboard</button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12">
      <div className="max-w-6xl mx-auto space-y-10">
        <header className="flex justify-between items-center">
          <div>
            <h1 className="text-4xl font-black text-slate-900">System Dashboard</h1>
            <p className="text-slate-500 font-medium">Compliance & Audit Control Center</p>
          </div>
          <div className="flex gap-3">
             <button onClick={exportCSV} className="px-6 py-3 bg-emerald-600 text-white font-bold rounded-2xl shadow-lg hover:bg-emerald-700 transition-all flex items-center gap-2">
               <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
               Export .CSV
             </button>
             <button onClick={() => setIsAuthenticated(false)} className="px-6 py-3 bg-white text-red-600 border border-red-100 font-bold rounded-2xl">Lock Session</button>
          </div>
        </header>

        {/* Aggregate Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 animate-in slide-in-from-top-4 duration-500">
           {[
             { label: 'Avg Shift', val: `${stats.avgShift}h`, color: 'bg-indigo-600', text: 'text-white' },
             { label: 'Compliance Alerts', val: stats.complianceViolations, color: 'bg-white', text: 'text-red-600' },
             { label: 'Peak Check-In', val: stats.peakIn, color: 'bg-white', text: 'text-slate-800' },
             { label: 'Peak Check-Out', val: stats.peakOut, color: 'bg-white', text: 'text-slate-800' },
           ].map((s, i) => (
             <div key={i} className={`${s.color} p-8 rounded-[2.5rem] shadow-sm border border-slate-200 flex flex-col justify-between h-40`}>
                <p className={`text-[10px] font-black uppercase tracking-widest ${s.text} opacity-60`}>{s.label}</p>
                <p className={`text-4xl font-black ${s.text}`}>{s.val}</p>
             </div>
           ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
           {/* Staff List */}
           <div className="lg:col-span-2 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden">
             <div className="p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
               <h3 className="font-bold text-xl">Staff Database</h3>
               <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 bg-white px-3 py-1 rounded-full border border-slate-200">{users.length} Enrolled</span>
             </div>
             <div className="overflow-x-auto max-h-[500px]">
               <table className="w-full text-left">
                 <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                   <tr><th className="px-8 py-5">Employee</th><th className="px-8 py-5">ID</th><th className="px-8 py-5">Role</th></tr>
                 </thead>
                 <tbody className="divide-y divide-slate-100">
                   {users.map(u => (
                     <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                       <td className="px-8 py-5 flex items-center gap-4">
                         <img src={u.photo} className="w-10 h-10 rounded-xl object-cover" />
                         <span className="font-bold text-slate-700">{u.name}</span>
                       </td>
                       <td className="px-8 py-5 text-slate-400 font-mono text-xs">{u.employeeId}</td>
                       <td className="px-8 py-5 font-bold text-slate-500">{u.role}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             </div>
           </div>

           {/* Settings */}
           <div className="space-y-6">
              <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-200 space-y-6">
                 <h3 className="font-bold text-xl border-b border-slate-100 pb-4">Shift Policy</h3>
                 <div className="space-y-4">
                   <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Min. Hours Requirement</label>
                   <div className="flex items-center gap-4">
                     <input type="range" min="1" max="12" value={minShiftHours} onChange={e => {setMinShiftHours(Number(e.target.value)); localStorage.setItem('vc_min_hours', e.target.value)}} className="flex-1 accent-indigo-600" />
                     <span className="text-2xl font-black text-indigo-600">{minShiftHours}h</span>
                   </div>
                 </div>
              </div>

              <div className="bg-slate-900 p-10 rounded-[3rem] shadow-2xl text-white space-y-6">
                 <h3 className="font-bold text-xl border-b border-white/10 pb-4">Security Keys</h3>
                 <div className="space-y-4">
                   <label className="text-[10px] font-black uppercase tracking-widest text-white/40">New Access PIN</label>
                   <input 
                     type="text" 
                     placeholder="Update PIN"
                     className="w-full bg-white/5 border border-white/10 px-6 py-4 rounded-2xl font-black text-center text-xl tracking-widest outline-none focus:border-indigo-500"
                     onKeyDown={e => {
                        if (e.key === 'Enter') {
                          const val = (e.target as HTMLInputElement).value;
                          setAdminPin(val);
                          localStorage.setItem('vc_admin_pin', val);
                          alert("System PIN Updated.");
                        }
                     }}
                   />
                 </div>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
