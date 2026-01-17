
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import Camera from './components/Camera';
import { recognizeFace } from './services/geminiService';
import { dbService } from './services/dbService';

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  const [dbState, setDbState] = useState<'CONNECTING' | 'CONNECTED' | 'ERROR_CONFIG' | 'ERROR_NET'>('CONNECTING');
  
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
      // Check if credentials exist before trying
      if (!process.env.MONGODB_URL || process.env.MONGODB_URL === 'undefined') {
        setDbState('ERROR_CONFIG');
        return;
      }

      const [fetchedUsers, fetchedLogs] = await Promise.all([
        dbService.getUsers(),
        dbService.getLogs()
      ]);
      
      if (fetchedUsers === null || fetchedLogs === null) {
        setDbState('ERROR_NET');
      } else {
        setUsers(fetchedUsers);
        setAttendance(fetchedLogs);
        setDbState('CONNECTED');
      }
    } catch (e) {
      setDbState('ERROR_NET');
    }
  };

  const handleAttendanceScan = async (photo: string) => {
    if (!activeAction || activeAction === 'REGISTER') return;
    setStatus({ type: 'loading', message: 'Verifying Identity...' });
    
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
            if (userTodayLogs[0]?.type === 'CHECK_IN') {
              setStatus({ type: 'warning', message: `${user.name} is already Checked-In.` });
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
            if (!saved) throw new Error("DB Save Failed");

            setAttendance([newRecord, ...attendance]);
            setStatus({ type: 'success', message: `Welcome, ${user.name}!` });
          } else {
            if (!userTodayLogs.some(l => l.type === 'CHECK_IN') || userTodayLogs[0]?.type === 'CHECK_OUT') {
              setStatus({ type: 'error', message: `No active session for ${user.name}.` });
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
            if (!saved) throw new Error("DB Save Failed");

            setAttendance([newRecord, ...attendance]);
            setStatus({ type: 'success', message: `Goodbye, ${user.name}!` });
          }
          setTimeout(() => setActiveAction(null), 4000);
        }
      } else {
        setStatus({ type: 'error', message: 'Identity not recognized.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Biometric link failed. Try again.' });
    }
  };

  const handleRegister = async () => {
    if (!regName || !regEmployeeId || !capturedPhoto) return;
    setStatus({ type: 'loading', message: 'Transmitting Biometrics...' });
    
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
        loadData();
      } else {
        setStatus({ type: 'error', message: 'Enrollment rejected by Cloud DB.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Network error during enrollment.' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 md:p-12 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-indigo-500/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-2xl w-full space-y-8 relative z-10">
        <header className="text-center space-y-3">
          <div className="bg-indigo-600 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-2xl mb-6 border border-white/10 ring-8 ring-indigo-500/5">
            <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          </div>
          <h1 className="text-5xl font-black tracking-tighter">VisionCheck</h1>
          <div className="flex items-center justify-center gap-2">
            <div className={`h-1.5 w-1.5 rounded-full ${dbState === 'CONNECTED' ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">
              {dbState === 'CONNECTED' ? 'System Online' : dbState === 'ERROR_CONFIG' ? 'Config Missing' : 'Network Error'}
            </p>
          </div>
        </header>

        {dbState === 'ERROR_CONFIG' ? (
          <div className="bg-red-500/10 border-2 border-red-500/20 p-8 rounded-[2.5rem] text-center space-y-4">
            <h2 className="text-xl font-black text-red-400">Database Secrets Missing</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              The application environment variables are not set. Ensure <b>MONGODB_URL</b> and <b>MONGODB_API_KEY</b> are configured in your deployment settings.
            </p>
          </div>
        ) : !activeAction ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8">
            <button onClick={() => setActiveAction('CHECK_IN')} className="group p-8 bg-indigo-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-indigo-500">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Clock-In</span>
            </button>
            <button onClick={() => setActiveAction('CHECK_OUT')} className="group p-8 bg-emerald-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-emerald-500">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Clock-Out</span>
            </button>
            <button onClick={() => setActiveAction('REGISTER')} className="group p-8 bg-slate-800 rounded-[2.5rem] hover:scale-105 transition-all border border-slate-700 flex flex-col items-center gap-4">
              <svg className="h-12 w-12 text-slate-400 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Enroll</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {activeAction === 'REGISTER' && capturedPhoto ? (
              <div className="bg-slate-800 p-10 rounded-[3rem] border border-slate-700 space-y-8">
                 <div className="flex items-center gap-6">
                   <img src={capturedPhoto} className="w-24 h-24 rounded-3xl object-cover ring-4 ring-indigo-500/30" />
                   <div>
                     <h3 className="font-black text-2xl text-white">Enrollment Ready</h3>
                     <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Biometric Captured</p>
                   </div>
                 </div>
                 <div className="space-y-4">
                   <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-900 border border-slate-700 px-6 py-5 rounded-2xl font-bold text-lg outline-none focus:border-indigo-500" />
                   <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="Employee ID" className="w-full bg-slate-900 border border-slate-700 px-6 py-5 rounded-2xl font-bold text-lg outline-none focus:border-indigo-500" />
                 </div>
                 <button onClick={handleRegister} disabled={status.type === 'loading'} className="w-full py-6 bg-indigo-600 text-white rounded-2xl font-black text-xl hover:bg-indigo-700 transition-all disabled:opacity-50">
                   {status.type === 'loading' ? 'Saving Profile...' : 'Complete Enrollment'}
                 </button>
                 <button onClick={() => setCapturedPhoto(null)} className="w-full text-[10px] text-slate-500 uppercase font-black tracking-widest hover:text-white">Retake Photo</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[3rem] border border-slate-700 overflow-hidden relative">
                <div className="flex justify-between items-center mb-6 px-4">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.3em] text-indigo-400">{activeAction === 'REGISTER' ? '3D Scan' : 'Identity Verification'}</h2>
                  <button onClick={() => setActiveAction(null)} className="text-slate-500 hover:text-white"><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
                <Camera onCapture={activeAction === 'REGISTER' ? setCapturedPhoto : handleAttendanceScan} isRegistering={activeAction === 'REGISTER'} />
              </div>
            )}
            
            {status.type !== 'idle' && (
              <div className={`p-5 rounded-3xl text-center border-2 shadow-lg animate-in slide-in-from-top-4 ${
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

      <footer className="mt-16 text-slate-600 font-bold text-[10px] uppercase tracking-[0.5em] text-center opacity-50">
        VisionCheck AI • MongoDB Atlas Cloud
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
