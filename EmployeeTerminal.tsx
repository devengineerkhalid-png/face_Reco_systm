
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import Camera from './components/Camera';
import { recognizeFace } from './services/geminiService';
import { dbService } from './services/dbService';

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [fetchedUsers, fetchedLogs] = await Promise.all([
      dbService.getUsers(),
      dbService.getLogs()
    ]);
    setUsers(fetchedUsers);
    setAttendance(fetchedLogs);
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
    setStatus({ type: 'loading', message: 'Authenticating biometric credentials...' });
    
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
              setStatus({ 
                type: 'warning', 
                message: `Identity Verified: ${user.name}. You are already clocked in.` 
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
            };
            
            await dbService.saveLog(newRecord);
            const updatedLogs = [newRecord, ...attendance];
            setAttendance(updatedLogs);
            
            const totalHours = calculateDailyHours(user.id, updatedLogs);
            setStatus({ type: 'success', message: `Welcome ${user.name}! Check-in Successful. Daily: ${totalHours.toFixed(2)}h.` });
          } else {
            const lastInLog = userTodayLogs.find(l => l.type === 'CHECK_IN');
            if (!lastInLog || (userTodayLogs[0]?.type === 'CHECK_OUT')) {
              setStatus({ type: 'error', message: `Compliance Alert: ${user.name}, no active Check-In found.` });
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
            
            await dbService.saveLog(newRecord);
            const updatedLogs = [newRecord, ...attendance];
            setAttendance(updatedLogs);
            
            const totalHours = calculateDailyHours(user.id, updatedLogs);
            setStatus({ type: 'success', message: `Goodbye ${user.name}! Check-out Successful. Total today: ${totalHours.toFixed(2)}h.` });
          }
          
          setTimeout(() => setActiveAction(null), 6000);
        }
      } else {
        setStatus({ type: 'error', message: 'Biometric Mismatch: Identity not found.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Database Connection Error. Please try again.' });
    }
  };

  const handleRegister = async () => {
    if (!regName || !regEmployeeId || !capturedPhoto) return;
    setStatus({ type: 'loading', message: 'Creating digital twin in database...' });
    
    const newUser: User = {
      id: crypto.randomUUID(),
      employeeId: regEmployeeId,
      name: regName,
      role: regRole,
      photo: capturedPhoto,
      registeredAt: Date.now()
    };
    
    const success = await dbService.saveUser(newUser);
    if (success) {
      setUsers([...users, newUser]);
      setActiveAction(null);
      setCapturedPhoto(null);
      setStatus({ type: 'success', message: `Enrolled: ${newUser.name}` });
    } else {
      setStatus({ type: 'error', message: 'Failed to save to MongoDB. Check connection.' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 md:p-12">
      <div className="max-w-2xl w-full space-y-8">
        <header className="text-center space-y-2">
          <div className="bg-indigo-600 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-2xl mb-6">
            <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          </div>
          <h1 className="text-4xl font-black tracking-tight">Biometric Terminal</h1>
          <p className="text-slate-400 font-medium tracking-wide uppercase text-xs">VisionCheck AI x MongoDB Atlas</p>
        </header>

        {!activeAction ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <button onClick={() => setActiveAction('CHECK_IN')} className="group p-8 bg-indigo-600 rounded-[2rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-indigo-500">
              <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" /></svg>
              <span className="font-black uppercase tracking-widest text-[10px]">Check-In</span>
            </button>
            <button onClick={() => setActiveAction('CHECK_OUT')} className="group p-8 bg-emerald-600 rounded-[2rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-emerald-500">
              <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" /></svg>
              <span className="font-black uppercase tracking-widest text-[10px]">Check-Out</span>
            </button>
            <button onClick={() => setActiveAction('REGISTER')} className="group p-8 bg-slate-800 rounded-[2rem] hover:scale-105 transition-all border border-slate-700 flex flex-col items-center gap-4">
              <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
              <span className="font-black uppercase tracking-widest text-[10px]">New Enrollment</span>
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {activeAction === 'REGISTER' && capturedPhoto ? (
              <div className="bg-slate-800 p-8 rounded-[2.5rem] border border-slate-700 space-y-6">
                 <div className="flex items-center gap-4">
                   <img src={capturedPhoto} className="w-20 h-20 rounded-2xl object-cover ring-4 ring-indigo-500/20" />
                   <div>
                     <h3 className="font-black text-xl text-white">Finalize Identity</h3>
                     <p className="text-xs text-slate-400">Database Ready</p>
                   </div>
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-900 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-sm outline-none focus:border-indigo-500" />
                   <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="Employee ID" className="w-full bg-slate-900 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-sm outline-none focus:border-indigo-500" />
                 </div>
                 <button onClick={handleRegister} className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-700 transition-all">Enroll to MongoDB</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[2.5rem] border border-slate-700 overflow-hidden relative shadow-2xl">
                <Camera onCapture={activeAction === 'REGISTER' ? setCapturedPhoto : handleAttendanceScan} isRegistering={activeAction === 'REGISTER'} />
                {status.type !== 'idle' && (
                   <div className="mt-6 p-4 rounded-xl bg-indigo-500/10 text-center border border-indigo-500/20">
                     <p className="font-black text-sm uppercase tracking-widest">{status.message}</p>
                   </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <footer className="mt-12 text-slate-600 font-bold text-[10px] uppercase tracking-[0.3em]">
        Cloud Persisted via MongoDB Atlas
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
