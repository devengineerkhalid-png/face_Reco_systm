
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import Camera from './components/Camera';
import { recognizeFace } from './services/geminiService';
import { dbService } from './services/dbService';

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  const [isDBConnected, setIsDBConnected] = useState(true);
  
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [fetchedUsers, fetchedLogs] = await Promise.all([
        dbService.getUsers(),
        dbService.getLogs()
      ]);
      
      // If we get an empty array but the call succeeded, we are connected
      if (fetchedUsers === null || fetchedLogs === null) {
        setIsDBConnected(false);
      } else {
        setUsers(fetchedUsers);
        setAttendance(fetchedLogs);
        setIsDBConnected(true);
      }
    } catch (e) {
      setIsDBConnected(false);
    }
  };

  const calculateDailyHours = (userId: string, currentLogs: AttendanceRecord[]) => {
    const today = new Date().toDateString();
    const allRelevantLogs = currentLogs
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

  const handleAttendanceScan = async (photo: string) => {
    if (!activeAction || activeAction === 'REGISTER') return;
    setStatus({ type: 'loading', message: 'Verifying with VisionCheck AI...' });
    
    try {
      const result = await recognizeFace(photo, users);
      
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          const today = new Date().toDateString();
          const userTodayLogs = attendance.filter(a => 
            a.userId === user.id && 
            new Date(a.timestamp).toDateString() === today
          ).sort((a, b) => b.timestamp - a.timestamp);

          if (activeAction === 'CHECK_IN') {
            const lastLog = userTodayLogs[0];
            if (lastLog && lastLog.type === 'CHECK_IN') {
              setStatus({ type: 'warning', message: `Confirmed: ${user.name}. Already Checked-In.` });
              return;
            }

            const newRecord: AttendanceRecord = {
              id: crypto.randomUUID(),
              userId: user.id,
              userName: user.name,
              timestamp: Date.now(),
              confidence: result.confidence,
              type: 'CHECK_IN',
            };
            
            const saved = await dbService.saveLog(newRecord);
            if (!saved) throw new Error("Database rejected write operation.");

            const updatedLogs = [newRecord, ...attendance];
            setAttendance(updatedLogs);
            setStatus({ type: 'success', message: `Welcome ${user.name}! Check-in Success.` });
          } else {
            const lastInLog = userTodayLogs.find(l => l.type === 'CHECK_IN');
            if (!lastInLog || (userTodayLogs[0]?.type === 'CHECK_OUT')) {
              setStatus({ type: 'error', message: `${user.name}, you have no active Check-In session.` });
              return;
            }

            const newRecord: AttendanceRecord = {
              id: crypto.randomUUID(),
              userId: user.id,
              userName: user.name,
              timestamp: Date.now(),
              confidence: result.confidence,
              type: 'CHECK_OUT',
            };
            
            const saved = await dbService.saveLog(newRecord);
            if (!saved) throw new Error("Database rejected write operation.");

            const updatedLogs = [newRecord, ...attendance];
            setAttendance(updatedLogs);
            const totalHours = calculateDailyHours(user.id, updatedLogs);
            setStatus({ type: 'success', message: `Goodbye ${user.name}! Session closed. (${totalHours.toFixed(2)}h today)` });
          }
          setTimeout(() => setActiveAction(null), 5000);
        }
      } else {
        setStatus({ type: 'error', message: 'Biometric Alert: Identity not matched.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Cloud Error: Could not update your status.' });
    }
  };

  const handleRegister = async () => {
    if (!regName || !regEmployeeId || !capturedPhoto) return;
    setStatus({ type: 'loading', message: 'Creating profile on Atlas...' });
    
    const newUser: User = {
      id: crypto.randomUUID(),
      employeeId: regEmployeeId,
      name: regName,
      role: regRole,
      photo: capturedPhoto,
      registeredAt: Date.now()
    };
    
    try {
      const success = await dbService.saveUser(newUser);
      if (success) {
        setUsers(prev => [...prev, newUser]);
        setActiveAction(null);
        setCapturedPhoto(null);
        setStatus({ type: 'success', message: `Staff Enrolled: ${newUser.name}` });
        // Reload data to ensure sync
        loadData();
      } else {
        setStatus({ type: 'error', message: 'Atlas Data API failed. Verify API Key permissions.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Network Failure: Connection to MongoDB timed out.' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 md:p-12 relative overflow-hidden">
      {/* Background Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-indigo-500/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-2xl w-full space-y-8 relative z-10">
        <header className="text-center space-y-3">
          <div className="bg-indigo-600 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-2xl shadow-indigo-500/20 mb-6 border border-white/10 ring-8 ring-indigo-500/5">
            <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          </div>
          <h1 className="text-5xl font-black tracking-tighter">VisionCheck</h1>
          <div className="flex items-center justify-center gap-2">
            <div className={`h-1.5 w-1.5 rounded-full ${isDBConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">{isDBConnected ? 'Cloud Active' : 'Offline'}</p>
          </div>
        </header>

        {!activeAction ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8 duration-700">
            <button onClick={() => setActiveAction('CHECK_IN')} className="group p-8 bg-indigo-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-indigo-500 shadow-2xl shadow-indigo-500/10">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Clock-In</span>
            </button>
            <button onClick={() => setActiveAction('CHECK_OUT')} className="group p-8 bg-emerald-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-emerald-500 shadow-2xl shadow-emerald-500/10">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Clock-Out</span>
            </button>
            <button onClick={() => setActiveAction('REGISTER')} className="group p-8 bg-slate-800 rounded-[2.5rem] hover:scale-105 transition-all border border-slate-700 flex flex-col items-center gap-4">
              <svg className="h-12 w-12 text-slate-400 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px] text-slate-400 group-hover:text-white">Enroll</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6 animate-in zoom-in-95 duration-300">
            {activeAction === 'REGISTER' && capturedPhoto ? (
              <div className="bg-slate-800 p-10 rounded-[3rem] border border-slate-700 space-y-8 shadow-3xl">
                 <div className="flex items-center gap-6">
                   <div className="relative">
                     <img src={capturedPhoto} className="w-24 h-24 rounded-3xl object-cover ring-4 ring-indigo-500/30" />
                     <div className="absolute -bottom-2 -right-2 bg-emerald-500 p-1.5 rounded-full border-4 border-slate-800">
                       <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                     </div>
                   </div>
                   <div>
                     <h3 className="font-black text-2xl text-white">Enrollment Ready</h3>
                     <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Biometric Data Captured</p>
                   </div>
                 </div>
                 
                 <div className="grid grid-cols-1 gap-4">
                   <div className="space-y-2">
                     <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-4">Full Legal Name</label>
                     <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="e.g. John Doe" className="w-full bg-slate-900 border border-slate-700 px-6 py-5 rounded-2xl font-bold text-lg outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all" />
                   </div>
                   <div className="space-y-2">
                     <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-4">Corporate Employee ID</label>
                     <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="e.g. EMP-2024-01" className="w-full bg-slate-900 border border-slate-700 px-6 py-5 rounded-2xl font-bold text-lg outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all" />
                   </div>
                 </div>

                 <button 
                  onClick={handleRegister} 
                  disabled={status.type === 'loading' || !regName || !regEmployeeId}
                  className="w-full py-6 bg-indigo-600 text-white rounded-2xl font-black text-xl hover:bg-indigo-700 transition-all disabled:opacity-50 flex items-center justify-center gap-3 shadow-xl shadow-indigo-500/20"
                >
                  {status.type === 'loading' && <div className="h-5 w-5 border-3 border-white border-t-transparent rounded-full animate-spin" />}
                  {status.type === 'loading' ? 'Encrypting Profile...' : 'Finalize Enrollment'}
                </button>
                <button onClick={() => setCapturedPhoto(null)} className="w-full text-[10px] text-slate-500 uppercase font-black tracking-[0.2em] hover:text-white transition-colors">Invalid Capture? Retake</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[3rem] border border-slate-700 overflow-hidden relative shadow-3xl">
                <div className="flex justify-between items-center mb-6 px-4">
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-2 rounded-full bg-indigo-500 animate-ping" />
                    <h2 className="text-[11px] font-black uppercase tracking-[0.3em] text-indigo-400">{activeAction === 'REGISTER' ? '3D Spatial Mapping' : 'Biometric Auth'}</h2>
                  </div>
                  <button onClick={() => setActiveAction(null)} className="p-2 hover:bg-white/5 rounded-xl text-slate-500 hover:text-white transition-all"><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
                <Camera onCapture={activeAction === 'REGISTER' ? setCapturedPhoto : handleAttendanceScan} isRegistering={activeAction === 'REGISTER'} />
              </div>
            )}
            
            {status.type !== 'idle' && (
              <div className={`p-5 rounded-3xl text-center border-2 animate-in slide-in-from-top-4 duration-500 shadow-lg ${
                status.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 
                status.type === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-400' : 
                'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
              }`}>
                <p className="font-black text-xs uppercase tracking-[0.2em]">{status.message}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {!isDBConnected && (
        <div className="fixed top-8 bg-red-600 text-white px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-2xl animate-bounce border border-white/20 z-50">
          Sync Failure: MongoDB Atlas Unreachable
        </div>
      )}

      <footer className="mt-16 text-slate-600 font-bold text-[10px] uppercase tracking-[0.5em] text-center opacity-50">
        VisionCheck AI • 256-bit AES Encryption • Cloud Secure
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
