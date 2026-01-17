
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType } from './types';
import Camera from './components/Camera';
import { recognizeFace } from './services/geminiService';
import { dbService } from './services/dbService';

const MS_PER_HOUR = 60 * 60 * 1000;
const REQUIRED_SHIFT_HOURS = 8;

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  const [dbState, setDbState] = useState<'CONNECTING' | 'CONNECTED' | 'ERROR_CONFIG'>('CONNECTING');
  const [hasKey, setHasKey] = useState<boolean>(true);
  
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });

  useEffect(() => {
    checkApiKey();
    loadData();
  }, []);

  const checkApiKey = async () => {
    const envKey = (window as any).process?.env?.API_KEY;
    if (!envKey) {
      if ((window as any).aistudio) {
        const selected = await (window as any).aistudio.hasSelectedApiKey();
        setHasKey(selected);
      } else {
        setHasKey(false);
      }
    } else {
      setHasKey(true);
    }
  };

  const handleOpenKeyPicker = async () => {
    if ((window as any).aistudio) {
      await (window as any).aistudio.openSelectKey();
      setHasKey(true); // Assume success per race condition guidelines
      setStatus({ type: 'success', message: 'API Key Configured' });
      setTimeout(() => setStatus({ type: 'idle', message: '' }), 2000);
    }
  };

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
        setDbState('ERROR_CONFIG');
      }
    } catch (e) {
      setDbState('ERROR_CONFIG');
    }
  };

  const isToday = (timestamp: number) => {
    return new Date(timestamp).toDateString() === new Date().toDateString();
  };

  const handleAttendanceScan = async (photo: string) => {
    if (!activeAction || activeAction === 'REGISTER') return;
    
    if (!hasKey && !(window as any).process?.env?.API_KEY) {
      setStatus({ type: 'error', message: 'API Key Required. Click "Configure Biometrics".' });
      return;
    }

    setStatus({ type: 'loading', message: 'Analyzing Biometrics...' });
    
    try {
      const result = await recognizeFace(photo, users);
      
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          const todayRecords = attendance.filter(r => r.userId === user.id && isToday(r.timestamp));
          const alreadyCheckedIn = todayRecords.some(r => r.type === 'CHECK_IN');
          const alreadyCheckedOut = todayRecords.some(r => r.type === 'CHECK_OUT');

          if (activeAction === 'CHECK_IN') {
            if (alreadyCheckedIn) {
              setStatus({ type: 'warning', message: 'Already checked in for today.' });
              return;
            }
          }

          if (activeAction === 'CHECK_OUT') {
            if (!alreadyCheckedIn) {
              setStatus({ type: 'error', message: 'No check-in record found for today.' });
              return;
            }
            if (alreadyCheckedOut) {
              setStatus({ type: 'warning', message: 'Already checked out for today.' });
              return;
            }

            const checkInRecord = todayRecords.find(r => r.type === 'CHECK_IN')!;
            const elapsedMs = Date.now() - checkInRecord.timestamp;
            const elapsedHours = elapsedMs / MS_PER_HOUR;

            if (elapsedHours < REQUIRED_SHIFT_HOURS) {
              const remaining = (REQUIRED_SHIFT_HOURS - elapsedHours).toFixed(1);
              setStatus({ 
                type: 'error', 
                message: `Shift too short. Required: 8h. Remaining: ${remaining}h` 
              });
              return;
            }
          }

          setStatus({ type: 'loading', message: 'Verifying Location...' });
          const location = await new Promise<{ latitude: number, longitude: number } | undefined>((res) => {
            navigator.geolocation.getCurrentPosition(
              (p) => res({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
              () => res(undefined),
              { timeout: 3000 }
            );
          });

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
            setStatus({ type: 'error', message: 'Database sync error.' });
          }
        }
      } else {
        setStatus({ type: 'error', message: result.message || 'Face Not Recognized' });
      }
    } catch (err: any) {
      console.error("Attendance Error:", err);
      // Surface actual error message (e.g., API Key invalid, Quota)
      setStatus({ type: 'error', message: err.message || 'Verification Error' });
      
      if (err.message?.includes('entity was not found') || err.message?.includes('API_KEY')) {
        setHasKey(false);
      }
    }
  };

  const handleRegister = async () => {
    if (!regName.trim() || !regEmployeeId.trim() || !regRole.trim() || !capturedPhoto) {
      setStatus({ type: 'warning', message: 'All fields are required.' });
      return;
    }

    setStatus({ type: 'loading', message: 'Performing Duplicate Check...' });

    try {
      const duplicateCheck = await recognizeFace(capturedPhoto, users);
      
      if (duplicateCheck.recognized) {
        setStatus({ 
          type: 'error', 
          message: `Denied: Face already registered under "${duplicateCheck.name}"` 
        });
        return;
      }

      const newUser: User = {
        id: crypto.randomUUID(),
        employeeId: regEmployeeId,
        name: regName,
        role: regRole,
        photo: capturedPhoto,
        registeredAt: Date.now()
      };
      
      const response = await dbService.saveUser(newUser);
      if (response === true) {
        setUsers(prev => [...prev, newUser]);
        setActiveAction(null);
        setCapturedPhoto(null);
        setRegName('');
        setRegEmployeeId('');
        setRegRole('');
        setStatus({ type: 'success', message: 'Enrollment Successful' });
      } else {
        setStatus({ type: 'error', message: 'Enrollment Failed.' });
      }
    } catch (err: any) {
      setStatus({ type: 'error', message: err.message || 'Enrollment Error' });
    }
  };

  if (dbState === 'ERROR_CONFIG') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-3xl w-full bg-slate-900 p-8 rounded-[3rem] border-2 border-emerald-500/20 shadow-3xl space-y-8">
           <h2 className="text-3xl font-black">Database Connection Required</h2>
           <p className="text-slate-400">Please verify your Supabase environment variables on Vercel.</p>
           <button onClick={() => window.location.reload()} className="w-full py-5 bg-white text-black font-black rounded-2xl hover:bg-slate-200">Retry Connection</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 md:p-12 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-indigo-500/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-2xl w-full space-y-8 relative z-10">
        {!hasKey && (
          <div className="bg-amber-500/10 border border-amber-500/20 p-6 rounded-[2rem] flex flex-col md:flex-row items-center justify-between gap-6 animate-in fade-in slide-in-from-top-4">
             <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-amber-500/20 rounded-2xl flex items-center justify-center text-amber-500">
                   <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg>
                </div>
                <div>
                   <p className="font-black text-sm text-amber-500 tracking-tight">API Key Required</p>
                   <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Connect to Gemini Biometrics</p>
                </div>
             </div>
             <button onClick={handleOpenKeyPicker} className="px-8 py-3 bg-amber-500 text-black font-black rounded-xl text-xs uppercase tracking-widest hover:bg-amber-400 transition-all shadow-xl shadow-amber-500/20">Configure</button>
          </div>
        )}

        <header className="text-center space-y-3">
          <div className="bg-indigo-600 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-2xl mb-6 border border-white/10 ring-8 ring-indigo-500/5">
            <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          </div>
          <h1 className="text-5xl font-black tracking-tighter">VisionCheck</h1>
          <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">8-Hour Shift Enforcement Enabled</p>
        </header>

        {!activeAction ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8">
            <button onClick={() => setActiveAction('CHECK_IN')} className="group p-8 bg-indigo-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-indigo-500 shadow-xl shadow-indigo-600/20">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Check-In</span>
            </button>
            <button onClick={() => setActiveAction('CHECK_OUT')} className="group p-8 bg-emerald-600 rounded-[2.5rem] hover:scale-105 transition-all flex flex-col items-center gap-4 border border-emerald-500 shadow-xl shadow-emerald-600/20">
              <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Check-Out</span>
            </button>
            <button onClick={() => setActiveAction('REGISTER')} className="group p-8 bg-slate-800 rounded-[2.5rem] hover:scale-105 transition-all border border-slate-700 flex flex-col items-center gap-4">
              <svg className="h-12 w-12 text-slate-400 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">Enroll User</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {activeAction === 'REGISTER' && capturedPhoto ? (
              <div className="bg-slate-800 p-8 md:p-10 rounded-[3rem] border border-slate-700 space-y-6 shadow-3xl">
                 <div className="flex items-center gap-6">
                   <img src={capturedPhoto} className="w-20 h-20 md:w-24 md:h-24 rounded-3xl object-cover ring-4 ring-indigo-500/30" />
                   <div>
                     <h3 className="font-black text-xl md:text-2xl text-white">Enrollment Details</h3>
                     <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Biometric Check in Progress</p>
                   </div>
                 </div>
                 <div className="space-y-4">
                   <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-white outline-none focus:border-indigo-500" />
                   <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="Employee ID" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-white outline-none focus:border-indigo-500" />
                   <input value={regRole} onChange={e => setRegRole(e.target.value)} placeholder="Role / Designation" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-white outline-none focus:border-indigo-500" />
                 </div>
                 <button onClick={handleRegister} disabled={status.type === 'loading'} className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-700 disabled:opacity-50">
                   {status.type === 'loading' ? 'Checking Duplicates...' : 'Confirm Enrollment'}
                 </button>
                 <button onClick={() => setCapturedPhoto(null)} className="w-full text-[10px] text-slate-500 uppercase font-black tracking-widest">Retake Photo</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[3rem] border border-slate-700 overflow-hidden relative shadow-3xl">
                <div className="flex justify-between items-center mb-6 px-4">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.3em] text-indigo-400">{activeAction} Scanning</h2>
                  <button onClick={() => { setActiveAction(null); setStatus({ type: 'idle', message: '' }); }} className="text-slate-500 hover:text-white p-2"><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
                <Camera onCapture={activeAction === 'REGISTER' ? setCapturedPhoto : handleAttendanceScan} isRegistering={activeAction === 'REGISTER'} />
              </div>
            )}
            
            {status.type !== 'idle' && (
              <div className={`p-5 rounded-3xl text-center border-2 shadow-lg animate-in slide-in-from-top-4 flex items-center justify-center gap-3 transition-all ${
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
        <span>VisionCheck AI • High Integrity Mode</span>
        <span className="text-[8px] text-slate-500 tracking-[0.2em]">Secure Cloud Node • Powered by Gemini</span>
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
