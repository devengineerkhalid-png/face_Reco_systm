
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import Camera from './components/Camera';
import { recognizeFace } from './services/geminiService';
import { dbService } from './services/dbService';

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  const [dbState, setDbState] = useState<'CONNECTING' | 'CONNECTED' | 'ERROR_CONFIG'>('CONNECTING');
  
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const url = (window as any).process?.env?.SUPABASE_URL || '';
    const key = (window as any).process?.env?.SUPABASE_ANON_KEY || '';

    if (!url || url === 'undefined' || !url.startsWith('https://') || !key || key === 'undefined') {
      setDbState('ERROR_CONFIG');
      return;
    }

    try {
      const result = await dbService.getUsers();
      if (Array.isArray(result)) {
        setUsers(result);
        const logs = await dbService.getLogs();
        if (Array.isArray(logs)) setAttendance(logs);
        setDbState('CONNECTED');
      } else {
        console.error("DB Load failure:", result);
        setDbState('ERROR_CONFIG');
      }
    } catch (e) {
      console.error("Connectivity error:", e);
      setDbState('ERROR_CONFIG');
    }
  };

  const getLocation = (): Promise<{ latitude: number, longitude: number } | undefined> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(undefined);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => resolve(undefined),
        { timeout: 5000 }
      );
    });
  };

  const isDuplicateEntry = (userId: string, type: AttendanceType) => {
    const today = new Date().toDateString();
    return attendance.some(record => 
      record.userId === userId && 
      record.type === type && 
      new Date(record.timestamp).toDateString() === today
    );
  };

  const handleAttendanceScan = async (photo: string) => {
    if (!activeAction || activeAction === 'REGISTER') return;
    setStatus({ type: 'loading', message: 'Analyzing Biometrics...' });
    
    try {
      const result = await recognizeFace(photo, users);
      
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          if (isDuplicateEntry(user.id, activeAction as AttendanceType)) {
            setStatus({ type: 'warning', message: `Already ${activeAction === 'CHECK_IN' ? 'Checked In' : 'Checked Out'} Today.` });
            return;
          }

          setStatus({ type: 'loading', message: 'Verifying Location...' });
          const location = await getLocation();

          const newRecord: AttendanceRecord = {
            id: crypto.randomUUID(),
            userId: user.id,
            userName: user.name,
            timestamp: Date.now(),
            confidence: result.confidence,
            type: activeAction as AttendanceType,
            location
          };
          
          setStatus({ type: 'loading', message: 'Syncing Attendance...' });
          const response = await dbService.saveLog(newRecord);
          
          if (response === true) {
            setAttendance([newRecord, ...attendance]);
            setStatus({ type: 'success', message: `Confirmed: ${user.name}` });
            setTimeout(() => setActiveAction(null), 3000);
          } else {
            setStatus({ type: 'error', message: typeof response === 'string' ? response : 'Database save failed.' });
          }
        }
      } else {
        setStatus({ type: 'error', message: result.message || 'Face Not Recognized' });
      }
    } catch (err: any) {
      console.error("Attendance scan error:", err);
      setStatus({ type: 'error', message: err.message || 'Verification Error. Check API Key.' });
    }
  };

  const handleRegister = async () => {
    if (!regName.trim() || !regEmployeeId.trim() || !regRole.trim() || !capturedPhoto) {
      setStatus({ type: 'warning', message: 'Please provide Name, ID, and Role.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Saving Biometric Profile...' });
    
    const newUser: User = {
      id: crypto.randomUUID(),
      employeeId: regEmployeeId,
      name: regName,
      role: regRole,
      photo: capturedPhoto,
      registeredAt: Date.now()
    };
    
    try {
      const response = await dbService.saveUser(newUser);
      if (response === true) {
        setUsers(prev => [...prev, newUser]);
        setActiveAction(null);
        setCapturedPhoto(null);
        setRegName('');
        setRegEmployeeId('');
        setRegRole('');
        setStatus({ type: 'success', message: `Successfully Enrolled: ${newUser.name}` });
      } else {
        setStatus({ type: 'error', message: typeof response === 'string' ? response : 'Registration failed.' });
      }
    } catch (err: any) {
      setStatus({ type: 'error', message: err.message || 'Network Failure. Verify Keys.' });
    }
  };

  if (dbState === 'ERROR_CONFIG') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-3xl w-full bg-slate-900 p-8 md:p-12 rounded-[3rem] border-2 border-emerald-500/20 shadow-3xl space-y-8 animate-in fade-in zoom-in-95">
          <div className="flex flex-col md:flex-row items-center gap-6 text-center md:text-left">
            <div className="w-20 h-20 bg-emerald-500/10 rounded-3xl flex items-center justify-center border border-emerald-500/20 flex-shrink-0">
              <svg className="h-10 w-10 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M5 12l4-4m-4 4l4 4" /></svg>
            </div>
            <div>
              <h2 className="text-3xl font-black tracking-tight">Database Required</h2>
              <p className="text-slate-400 font-medium text-sm">VisionCheck requires a Supabase backend to store biometrics and logs.</p>
            </div>
          </div>

          <div className="bg-black/60 rounded-[2rem] border border-white/5 overflow-hidden">
            <div className="bg-white/5 px-6 py-3 border-b border-white/5 flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Setup SQL Script</span>
              <span className="text-[10px] font-bold text-emerald-500 underline underline-offset-4">Run in Supabase Editor</span>
            </div>
            <pre className="p-6 text-[10px] font-mono text-emerald-400/80 overflow-x-auto leading-relaxed">
{`create table users (
  id uuid primary key,
  "employeeId" text,
  name text,
  role text,
  photo text,
  "registeredAt" bigint
);

create table attendance (
  id uuid primary key,
  "userId" uuid references users(id),
  "userName" text,
  timestamp bigint,
  confidence float,
  type text,
  location jsonb
);

-- IMPORTANT: Access Control
alter table users disable row level security;
alter table attendance disable row level security;`}
            </pre>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button onClick={() => window.location.reload()} className="py-5 bg-white text-black font-black rounded-2xl hover:bg-slate-200 transition-all shadow-xl active:scale-95">
              Check Connection
            </button>
            <button onClick={() => window.history.pushState({}, '', '/gatekeeper')} className="py-5 bg-slate-800 text-white font-black rounded-2xl border border-white/10 hover:bg-slate-700 transition-all active:scale-95">
              Admin Portal
            </button>
          </div>

          <p className="text-[10px] text-center text-slate-500 font-bold uppercase tracking-widest flex items-center justify-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-700" /> 
            Powered by Gemini 3 Flash Biometrics
            <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
          </p>
        </div>
      </div>
    );
  }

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
            <div className={`h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse`} />
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">Biometric Terminal • Operational</p>
          </div>
        </header>

        {!activeAction ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8">
            <button onClick={() => setActiveAction('CHECK_IN')} className="group p-8 bg-indigo-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-indigo-500 shadow-xl shadow-indigo-600/20">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Clock-In</span>
            </button>
            <button onClick={() => setActiveAction('CHECK_OUT')} className="group p-8 bg-emerald-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-emerald-500 shadow-xl shadow-emerald-600/20">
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
              <div className="bg-slate-800 p-8 md:p-10 rounded-[3rem] border border-slate-700 space-y-6 md:space-y-8 shadow-3xl">
                 <div className="flex items-center gap-6">
                   <div className="relative">
                      <img src={capturedPhoto} className="w-20 h-20 md:w-24 md:h-24 rounded-3xl object-cover ring-4 ring-indigo-500/30" />
                      <div className="absolute -bottom-2 -right-2 bg-emerald-500 rounded-full p-1.5 shadow-lg border-2 border-slate-800">
                        <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                      </div>
                   </div>
                   <div>
                     <h3 className="font-black text-xl md:text-2xl text-white">Profile Setup</h3>
                     <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Digital Twin Captured</p>
                   </div>
                 </div>
                 <div className="space-y-4">
                   <div className="space-y-1">
                     <label className="text-[10px] font-black text-slate-500 uppercase ml-4 tracking-widest">Full Legal Name</label>
                     <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="e.g. John Doe" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 md:py-5 rounded-2xl font-bold text-base md:text-lg outline-none focus:border-indigo-500 transition-all text-white" />
                   </div>
                   <div className="space-y-1">
                     <label className="text-[10px] font-black text-slate-500 uppercase ml-4 tracking-widest">Internal Employee ID</label>
                     <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="e.g. EMP-001" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 md:py-5 rounded-2xl font-bold text-base md:text-lg outline-none focus:border-indigo-500 transition-all text-white" />
                   </div>
                   <div className="space-y-1">
                     <label className="text-[10px] font-black text-slate-500 uppercase ml-4 tracking-widest">Professional Role</label>
                     <input value={regRole} onChange={e => setRegRole(e.target.value)} placeholder="e.g. Senior Architect" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 md:py-5 rounded-2xl font-bold text-base md:text-lg outline-none focus:border-indigo-500 transition-all text-white" />
                   </div>
                 </div>
                 <button onClick={handleRegister} disabled={status.type === 'loading'} className="w-full py-5 md:py-6 bg-indigo-600 text-white rounded-2xl font-black text-lg md:text-xl hover:bg-indigo-700 transition-all disabled:opacity-50 shadow-2xl">
                   {status.type === 'loading' ? 'Encrypting & Saving...' : 'Confirm Enrollment'}
                 </button>
                 <button onClick={() => setCapturedPhoto(null)} className="w-full text-[10px] text-slate-500 uppercase font-black tracking-widest hover:text-white transition-colors">Retake Biometric Scan</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[3rem] border border-slate-700 overflow-hidden relative shadow-3xl">
                <div className="flex justify-between items-center mb-6 px-4">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <h2 className="text-[11px] font-black uppercase tracking-[0.3em] text-indigo-400">{activeAction === 'REGISTER' ? '3D Biometric Scan' : 'Identity Verification'}</h2>
                  </div>
                  <button onClick={() => { setActiveAction(null); setStatus({ type: 'idle', message: '' }); }} className="text-slate-500 hover:text-white transition-colors p-2"><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
                <Camera onCapture={activeAction === 'REGISTER' ? setCapturedPhoto : handleAttendanceScan} isRegistering={activeAction === 'REGISTER'} />
              </div>
            )}
            
            {status.type !== 'idle' && (
              <div className={`p-5 rounded-3xl text-center border-2 shadow-lg animate-in slide-in-from-top-4 flex items-center justify-center gap-3 transition-colors ${
                status.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 
                status.type === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-400' : 
                status.type === 'warning' ? 'bg-amber-500/10 border-amber-500/20 text-amber-400' :
                'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
              }`}>
                {status.type === 'loading' && <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />}
                <p className="font-black text-xs uppercase tracking-[0.2em]">{status.message}</p>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="mt-16 text-slate-600 font-bold text-[10px] uppercase tracking-[0.5em] text-center opacity-50 flex flex-col gap-2">
        <span>VisionCheck AI v2.5 • Biometric Node</span>
        <span className="text-[8px] text-slate-500 tracking-[0.2em]">Secure P2P Backend via Supabase Cloud</span>
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
