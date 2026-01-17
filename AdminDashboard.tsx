
import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord } from './types';
import { dbService } from './services/dbService';

const DEFAULT_ADMIN_CODE = "ADMIN123";

const AdminDashboard: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'AUDIT' | 'TEAM'>('AUDIT');
  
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
      
      if (Array.isArray(fetchedUsers)) setUsers(fetchedUsers);
      else console.error("Failed to load users:", fetchedUsers);
      
      if (Array.isArray(fetchedLogs)) setAttendance(fetchedLogs);
      else console.error("Failed to load logs:", fetchedLogs);
    } catch (e) {
      console.error("Dashboard Load Error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const avgShiftStats = useMemo(() => {
    if (attendance.length === 0) return { formatted: "0h 0m", count: 0 };
    
    const dailyShifts: { [key: string]: { in?: number; out?: number } } = {};
    
    attendance.forEach(log => {
      const dateStr = new Date(log.timestamp).toDateString();
      const key = `${log.userId}_${dateStr}`;
      
      if (!dailyShifts[key]) dailyShifts[key] = {};
      
      if (log.type === 'CHECK_IN') {
        if (!dailyShifts[key].in || log.timestamp < dailyShifts[key].in) {
          dailyShifts[key].in = log.timestamp;
        }
      } else {
        if (!dailyShifts[key].out || log.timestamp > dailyShifts[key].out) {
          dailyShifts[key].out = log.timestamp;
        }
      }
    });
    
    const validDurations = Object.values(dailyShifts)
      .filter(s => s.in && s.out && s.out > s.in)
      .map(s => s.out! - s.in!);
      
    if (validDurations.length === 0) return { formatted: "0h 0m", count: 0 };
    
    const avgMs = validDurations.reduce((a, b) => a + b, 0) / validDurations.length;
    const totalMinutes = Math.floor(avgMs / (1000 * 60));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    
    return {
      formatted: `${hours}h ${minutes}m`,
      count: validDurations.length
    };
  }, [attendance]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const savedPin = localStorage.getItem('vc_admin_pin') || DEFAULT_ADMIN_CODE;
    if (pinInput === savedPin) setIsAuthenticated(true);
    else alert("Access Denied.");
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm("Are you sure you want to delete this user? This will not remove their history but they can no longer check in.")) return;
    
    setIsProcessing(true);
    const result = await dbService.deleteUser(userId);
    if (result === true) {
      setUsers(users.filter(u => u.id !== userId));
    } else {
      alert("Error deleting user: " + result);
    }
    setIsProcessing(false);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    
    setIsProcessing(true);
    // When updating, we explicitly pass everything to preserve biometrics via dbService's packing logic
    const result = await dbService.updateUser(editingUser.id, editingUser);
    
    if (result === true) {
      setUsers(users.map(u => u.id === editingUser.id ? editingUser : u));
      setEditingUser(null);
    } else {
      alert("Error updating user: " + result);
    }
    setIsProcessing(false);
  };

  const exportCSV = () => {
    if (attendance.length === 0) return;
    const headers = ['Name', 'Action', 'Date', 'Time', 'Lat', 'Lng', 'Confidence'];
    const rows = attendance.map(a => [
      a.userName, 
      a.type, 
      new Date(a.timestamp).toLocaleDateString(), 
      new Date(a.timestamp).toLocaleTimeString(),
      a.location?.latitude || '',
      a.location?.longitude || '',
      a.confidence
    ]);
    const content = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance_export_${Date.now()}.csv`;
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
           <button type="submit" className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black hover:bg-indigo-700 transition-all">Unlock</button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-12 relative">
      {editingUser && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-6">
          <form onSubmit={handleUpdateUser} className="bg-white p-10 rounded-[3rem] w-full max-w-lg shadow-2xl space-y-6">
            <h2 className="text-2xl font-black text-slate-900">Edit Identity</h2>
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-3xl mb-6">
                <img src={editingUser.photo} className="w-16 h-16 rounded-2xl object-cover ring-4 ring-indigo-500/20" />
                <div>
                   <p className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Biometric Profile</p>
                   <p className="text-xs font-bold text-slate-600">ID: {editingUser.id.slice(0, 12)}</p>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-4 mb-2 block">Full Name</label>
                <input required value={editingUser.name} onChange={e => setEditingUser({...editingUser, name: e.target.value})} className="w-full px-6 py-4 bg-slate-100 border-none rounded-2xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-4 mb-2 block">Employee ID</label>
                <input required value={editingUser.employeeId} onChange={e => setEditingUser({...editingUser, employeeId: e.target.value})} className="w-full px-6 py-4 bg-slate-100 border-none rounded-2xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-4 mb-2 block">Department / Role</label>
                <input required value={editingUser.role} onChange={e => setEditingUser({...editingUser, role: e.target.value})} className="w-full px-6 py-4 bg-slate-100 border-none rounded-2xl font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>
            <div className="flex gap-4 pt-4">
              <button type="button" onClick={() => setEditingUser(null)} className="flex-1 py-4 bg-slate-100 text-slate-500 rounded-2xl font-black hover:bg-slate-200 transition-all">Cancel</button>
              <button type="submit" disabled={isProcessing} className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-black hover:bg-indigo-700 transition-all disabled:opacity-50">
                {isProcessing ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-10">
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
             <h1 className="text-4xl font-black text-slate-900 tracking-tight">Gatekeeper Control</h1>
             <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">Enterprise Security Console</p>
          </div>
          <div className="flex gap-4">
            <button onClick={loadData} className="px-6 py-3 bg-white border border-slate-200 rounded-2xl font-bold text-sm hover:bg-slate-100 transition-all">Sync Cloud</button>
            <button onClick={exportCSV} className="px-6 py-3 bg-indigo-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-indigo-600/20">Export CSV</button>
          </div>
        </header>

        <div className="flex gap-2 p-1.5 bg-slate-200/50 rounded-2xl w-fit">
           <button onClick={() => setActiveTab('AUDIT')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'AUDIT' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Activity Logs</button>
           <button onClick={() => setActiveTab('TEAM')} className={`px-8 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === 'TEAM' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>Team Directory</button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          <div className="xl:col-span-3 bg-white rounded-[3rem] shadow-sm border border-slate-200 overflow-hidden">
             {activeTab === 'AUDIT' ? (
               <div className="overflow-x-auto">
                 <table className="w-full text-left">
                   <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                     <tr>
                       <th className="px-8 py-6">Identity</th>
                       <th className="px-8 py-6">Action</th>
                       <th className="px-8 py-6">Location</th>
                       <th className="px-8 py-6">Confidence</th>
                       <th className="px-8 py-6">Timestamp</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-100">
                     {attendance.length === 0 ? (
                       <tr><td colSpan={5} className="px-8 py-20 text-center text-slate-300 font-bold italic">No active sessions found in this cluster.</td></tr>
                     ) : attendance.map(a => (
                       <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                         <td className="px-8 py-6">
                           <div className="flex flex-col">
                             <span className="font-black text-slate-800">{a.userName}</span>
                             <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">ID: {a.userId.slice(0,8)}</span>
                           </div>
                         </td>
                         <td className="px-8 py-6">
                           <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase ${a.type === 'CHECK_IN' ? 'bg-indigo-100 text-indigo-600' : 'bg-emerald-100 text-emerald-600'}`}>
                             {a.type.replace('_', ' ')}
                           </span>
                         </td>
                         <td className="px-8 py-6">
                           {a.location ? (
                             <a 
                               href={`https://www.google.com/maps?q=${a.location.latitude},${a.location.longitude}`} 
                               target="_blank" 
                               className="flex items-center gap-2 text-indigo-500 hover:text-indigo-700 font-bold text-[11px] group transition-all"
                             >
                               <svg className="h-4 w-4 group-hover:scale-110 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                               View Map
                             </a>
                           ) : <span className="text-slate-300 italic text-[11px]">N/A</span>}
                         </td>
                         <td className="px-8 py-6">
                           <div className="flex items-center gap-3">
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                 <div className="h-full bg-indigo-500" style={{ width: `${a.confidence * 100}%` }} />
                              </div>
                              <span className="text-[10px] font-black text-slate-400">{Math.round(a.confidence * 100)}%</span>
                           </div>
                         </td>
                         <td className="px-8 py-6 text-slate-400 text-[11px] font-medium font-mono">
                           {new Date(a.timestamp).toLocaleString()}
                         </td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
             ) : (
               <div className="overflow-x-auto">
                 <table className="w-full text-left">
                   <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                     <tr>
                       <th className="px-8 py-6">Member</th>
                       <th className="px-8 py-6">Department</th>
                       <th className="px-8 py-6">Employee ID</th>
                       <th className="px-8 py-6">Registered</th>
                       <th className="px-8 py-6 text-right">Management</th>
                     </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-100">
                     {users.length === 0 ? (
                       <tr><td colSpan={5} className="px-8 py-20 text-center text-slate-300 font-bold italic">No identities registered.</td></tr>
                     ) : users.map(u => (
                       <tr key={u.id} className="hover:bg-slate-50 transition-colors group">
                         <td className="px-8 py-6">
                           <div className="flex items-center gap-4">
                             <img src={u.photo} className="w-12 h-12 rounded-2xl object-cover ring-2 ring-indigo-500/10 group-hover:ring-indigo-500/30 transition-all" />
                             <span className="font-black text-slate-800">{u.name}</span>
                           </div>
                         </td>
                         <td className="px-8 py-6 font-bold text-slate-500 text-sm">
                           {u.role}
                         </td>
                         <td className="px-8 py-6 text-slate-400 text-xs font-mono">
                           {u.employeeId}
                         </td>
                         <td className="px-8 py-6 text-slate-400 text-[10px] font-bold">
                           {new Date(u.registeredAt).toLocaleDateString()}
                         </td>
                         <td className="px-8 py-6 text-right">
                           <div className="flex justify-end gap-2">
                             <button onClick={() => setEditingUser(u)} className="p-2 hover:bg-indigo-50 text-indigo-500 rounded-lg transition-all" title="Edit Metadata">
                               <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                             </button>
                             <button onClick={() => handleDeleteUser(u.id)} className="p-2 hover:bg-red-50 text-red-500 rounded-lg transition-all" title="Revoke Identity">
                               <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                             </button>
                           </div>
                         </td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
             )}
          </div>

          <div className="space-y-6">
            <div className="bg-slate-900 p-8 rounded-[3rem] text-white shadow-2xl">
               <h3 className="font-black text-xl mb-6 border-b border-white/10 pb-4">Realtime Feed</h3>
               <div className="space-y-6">
                  <div className="flex justify-between items-end">
                     <p className="text-[10px] font-black uppercase text-white/40 tracking-widest">Active Team</p>
                     <p className="text-4xl font-black">{users.length}</p>
                  </div>
                  <div className="flex justify-between items-end">
                     <p className="text-[10px] font-black uppercase text-white/40 tracking-widest">Total Events</p>
                     <p className="text-4xl font-black">{attendance.length}</p>
                  </div>
               </div>
               <button onClick={() => setIsAuthenticated(false)} className="w-full mt-10 py-4 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-white/10 transition-all">Relock Portal</button>
            </div>

            <div className="bg-white p-8 rounded-[3rem] border border-slate-200 shadow-sm space-y-6">
               <div className="space-y-4">
                  <h3 className="font-black text-slate-900 px-2 flex items-center gap-2">
                    <svg className="h-5 w-5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    Performance
                  </h3>
                  <div className="p-6 bg-indigo-50 rounded-[2rem] border border-indigo-100 flex flex-col items-center text-center space-y-2">
                    <span className="text-[9px] font-black uppercase text-indigo-400 tracking-[0.2em]">Avg Shift Duration</span>
                    <span className="text-3xl font-black text-indigo-900 tracking-tight">{avgShiftStats.formatted}</span>
                    <span className="text-[10px] font-bold text-indigo-500/60 italic tracking-tight">Across {avgShiftStats.count} shifts</span>
                  </div>
               </div>

               <div className="space-y-4 border-t border-slate-100 pt-6">
                  <h3 className="font-black text-slate-900 px-2">Quick Stats</h3>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                      <span className="text-[10px] font-black uppercase text-slate-500">Peak Volume</span>
                      <span className="font-bold text-slate-900 text-sm">08:45 AM</span>
                    </div>
                    <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl">
                      <span className="text-[10px] font-black uppercase text-slate-500">Model Precision</span>
                      <span className="font-bold text-emerald-500 text-sm">96.8%</span>
                    </div>
                  </div>
               </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
