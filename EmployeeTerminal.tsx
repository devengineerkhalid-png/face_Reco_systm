
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import Camera from './components/Camera';
import { recognizeFace } from './services/geminiService';

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  
  // Registration Inputs (Post-Capture)
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });

  useEffect(() => {
    const savedUsers = localStorage.getItem('vc_users');
    const savedLogs = localStorage.getItem('vc_logs');
    if (savedUsers) setUsers(JSON.parse(savedUsers));
    if (savedLogs) setAttendance(JSON.parse(savedLogs));
  }, []);

  const saveToDisk = (config: { users?: User[], logs?: AttendanceRecord[] }) => {
    if (config.users) localStorage.setItem('vc_users', JSON.stringify(config.users));
    if (config.logs) localStorage.setItem('vc_logs', JSON.stringify(config.logs));
  };

  const calculateDailyHours = (userId: string, additionalRecords: AttendanceRecord[] = []) => {
    const today = new Date().toDateString();
    const allRelevantLogs = [...attendance, ...additionalRecords]
      .filter(a => a.userId === userId && new Date(a.timestamp).toDateString() === today)
      .sort((a, b) => a.timestamp - b.timestamp);

    let totalMs = 0;
    let lastIn: number | null = null;
    
    for (const log of allRelevantLogs) {
      if (log.type === 'CHECK_IN') {
        lastIn = log.timestamp;
      } else if (log.type === 'CHECK_OUT' && lastIn !== null) {
        totalMs += (log.timestamp - lastIn);
        lastIn = null;
      }
    }
    return totalMs / 3600000;
  };

  const getLocation = (): Promise<{latitude: number, longitude: number} | undefined> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(undefined);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => resolve(undefined), { timeout: 5000 }
      );
    });
  };

  const handleAttendanceScan = async (photo: string) => {
    if (!activeAction || activeAction === 'REGISTER') return;
    setStatus({ type: 'loading', message: 'Authenticating biometric credentials...' });
    
    try {
      const location = await getLocation();
      const result = await recognizeFace(photo, users);
      
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          const today = new Date().toDateString();
          const userTodayLogs = attendance.filter(a => 
            a.userId === user.id && 
            new Date(a.timestamp).toDateString() === today
          ).sort((a, b) => b.timestamp - a.timestamp);

          const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

          if (activeAction === 'CHECK_IN') {
            const lastLog = userTodayLogs[userTodayLogs.length - 1];
            if (lastLog && lastLog.type === 'CHECK_IN') {
              setStatus({ 
                type: 'warning', 
                message: `Identity Verified: ${user.name}. You are already clocked in (since ${new Date(lastLog.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).` 
              });
              return;
            }

            const newRecord: AttendanceRecord = {
              id: crypto.randomUUID(),
              userId: user.id,
              userName: user.name,
              timestamp: Date.now(),
              confidence: result.confidence,
              type: 'CHECK_IN',
              location
            };
            const updated = [newRecord, ...attendance];
            setAttendance(updated);
            saveToDisk({ logs: updated });
            
            const totalHoursSoFar = calculateDailyHours(user.id);
            setStatus({ 
              type: 'success', 
              message: `Welcome ${user.name}! Check-in Successful. Hours for today: ${totalHoursSoFar.toFixed(2)}h. Started at ${currentTime}.` 
            });
          } else if (activeAction === 'CHECK_OUT') {
            const lastInLog = [...userTodayLogs].reverse().find(l => l.type === 'CHECK_IN');
            const lastOutLog = [...userTodayLogs].reverse().find(l => l.type === 'CHECK_OUT');

            if (!lastInLog || (lastOutLog && lastOutLog.timestamp > lastInLog.timestamp)) {
              setStatus({ 
                type: 'error', 
                message: `Compliance Alert: ${user.name}, no active Check-In found. You must check-in before checking out.` 
              });
              return;
            }

            const newRecord: AttendanceRecord = {
              id: crypto.randomUUID(),
              userId: user.id,
              userName: user.name,
              timestamp: Date.now(),
              confidence: result.confidence,
              type: 'CHECK_OUT',
              location
            };
            const updated = [newRecord, ...attendance];
            setAttendance(updated);
            saveToDisk({ logs: updated });

            const shiftDuration = (newRecord.timestamp - lastInLog.timestamp) / 3600000;
            const totalDayHours = calculateDailyHours(user.id, [newRecord]);
            
            setStatus({ 
              type: 'success', 
              message: `Goodbye ${user.name}! Check-out Successful. Shift duration: ${shiftDuration.toFixed(2)}h. Total hours today: ${totalDayHours.toFixed(2)}h.` 
            });
          }
          
          setTimeout(() => setActiveAction(null), 6000);
        }
      } else {
        setStatus({ type: 'error', message: 'Biometric Mismatch: Face not recognized in authorized database.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Communication Timeout: Biometric server is busy. Please try again.' });
    }
  };

  const handleRegister = () => {
    if (!regName || !regEmployeeId || !capturedPhoto) return;
    const newUser: User = {
      id: crypto.randomUUID(),
      employeeId: regEmployeeId,
      name: regName,
      role: regRole,
      photo: capturedPhoto,
      registeredAt: Date.now()
    };
    const updated = [...users, newUser];
    setUsers(updated);
    saveToDisk({ users: updated });
    setCapturedPhoto(null);
    setRegName(''); setRegEmployeeId(''); setRegRole('');
    setActiveAction(null);
    alert(`Staff Profile Created: ${newUser.name} is now authorized for biometric access.`);
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 md:p-12">
      <div className="max-w-2xl w-full space-y-8">
        <header className="text-center space-y-2">
          <div className="bg-indigo-600 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-2xl shadow-indigo-500/20 mb-6">
            <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          </div>
          <h1 className="text-4xl font-black tracking-tight text-white">Biometric Terminal</h1>
          <p className="text-slate-400 font-medium tracking-wide uppercase text-xs">VisionCheck AI Secure Portal</p>
        </header>

        {!activeAction ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <button onClick={() => setActiveAction('CHECK_IN')} className="group p-8 bg-indigo-600 rounded-[2rem] hover:scale-105 transition-all shadow-xl shadow-indigo-500/10 flex flex-col items-center gap-4 border border-indigo-500">
              <svg className="h-10 w-10 group-hover:animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" /></svg>
              <span className="font-black uppercase tracking-widest text-[10px]">Staff Check-In</span>
            </button>
            <button onClick={() => setActiveAction('CHECK_OUT')} className="group p-8 bg-emerald-600 rounded-[2rem] hover:scale-105 transition-all shadow-xl shadow-emerald-500/10 flex flex-col items-center gap-4 border border-emerald-500">
              <svg className="h-10 w-10 group-hover:animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" /></svg>
              <span className="font-black uppercase tracking-widest text-[10px]">Staff Check-Out</span>
            </button>
            <button onClick={() => setActiveAction('REGISTER')} className="group p-8 bg-slate-800 rounded-[2rem] hover:scale-105 transition-all border border-slate-700 flex flex-col items-center gap-4">
              <svg className="h-10 w-10 group-hover:rotate-12 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
              <span className="font-black uppercase tracking-widest text-[10px]">New Enrollment</span>
            </button>
          </div>
        ) : (
          <div className="space-y-8 animate-in zoom-in-95 duration-500">
            {activeAction === 'REGISTER' && capturedPhoto ? (
              <div className="bg-slate-800 p-8 rounded-[2.5rem] border border-slate-700 space-y-6 shadow-2xl">
                 <div className="flex items-center gap-4 mb-4">
                   <img src={capturedPhoto} className="w-20 h-20 rounded-2xl object-cover ring-4 ring-indigo-500/20" />
                   <div>
                     <h3 className="font-black text-xl">Finalize Identity</h3>
                     <p className="text-xs text-slate-400">Biometric signature validated.</p>
                   </div>
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <div className="space-y-1 md:col-span-2">
                     <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1">Staff Full Name</label>
                     <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="e.g. Alex Johnson" className="w-full bg-slate-900 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-sm outline-none focus:border-indigo-500" />
                   </div>
                   <div className="space-y-1">
                     <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1">Employee ID</label>
                     <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="EMP-1234" className="w-full bg-slate-900 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-sm outline-none focus:border-indigo-500" />
                   </div>
                   <div className="space-y-1">
                     <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1">Department</label>
                     <input value={regRole} onChange={e => setRegRole(e.target.value)} placeholder="Operations" className="w-full bg-slate-900 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-sm outline-none focus:border-indigo-500" />
                   </div>
                 </div>
                 <button onClick={handleRegister} disabled={!regName || !regEmployeeId} className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-700 transition-all disabled:opacity-30 shadow-xl shadow-indigo-500/20">Authorize and Save Profile</button>
                 <button onClick={() => setCapturedPhoto(null)} className="w-full text-slate-400 font-bold text-sm hover:text-white transition-colors">Restart Biometric Liveness Check</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[2.5rem] border border-slate-700 overflow-hidden shadow-2xl relative">
                <div className="flex justify-between items-center mb-6">
                   <h2 className="font-black text-sm uppercase tracking-widest text-indigo-400 flex items-center gap-2">
                     <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse"></span>
                     {activeAction === 'REGISTER' ? 'High-Security Enrollment' : 'Identity Scanner Active'}
                   </h2>
                   <button onClick={() => { setActiveAction(null); setStatus({type:'idle', message:''}); }} className="text-slate-500 hover:text-white transition-colors bg-slate-900 p-2 rounded-xl border border-slate-700"><svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
                
                <Camera 
                  onCapture={activeAction === 'REGISTER' ? setCapturedPhoto : handleAttendanceScan} 
                  isRegistering={activeAction === 'REGISTER'} 
                  label={activeAction === 'REGISTER' ? "Performing AI Liveness Check..." : "Verify Biometric Match"} 
                />

                {status.type !== 'idle' && (
                  <div className={`mt-6 p-6 rounded-2xl flex flex-col items-center justify-center text-center gap-2 animate-in slide-in-from-top-4 duration-500 ${
                    status.type === 'loading' ? 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/20' : 
                    status.type === 'success' ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 shadow-xl shadow-emerald-500/10' : 
                    status.type === 'warning' ? 'bg-amber-500/10 text-amber-300 border border-amber-500/20' :
                    'bg-red-500/10 text-red-300 border border-red-500/20'
                  }`}>
                    {status.type === 'loading' && <div className="h-5 w-5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mb-1"></div>}
                    <p className="font-black text-lg leading-tight uppercase tracking-tight italic">
                      {status.type === 'success' ? 'Access Granted' : status.type === 'error' ? 'Access Denied' : status.type === 'warning' ? 'Attention Required' : 'Authenticating'}
                    </p>
                    <p className="font-medium text-sm opacity-90">{status.message}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      
      <footer className="mt-12 text-slate-600 font-bold text-[10px] uppercase tracking-[0.3em]">
        Secured by VisionCheck AI • Biometric Engine 2.5
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
