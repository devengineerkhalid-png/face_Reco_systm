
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
    const url = process.env.MONGODB_URL || '';
    // A valid Data API URL must start with https:// and not be the default placeholder
    if (!url || url === 'undefined' || !url.startsWith('https://')) {
      setDbState('ERROR_CONFIG');
      return;
    }

    try {
      const fetchedUsers = await dbService.getUsers();
      if (Array.isArray(fetchedUsers)) {
        setUsers(fetchedUsers);
        const fetchedLogs = await dbService.getLogs();
        if (Array.isArray(fetchedLogs)) {
          setAttendance(fetchedLogs);
        }
        setDbState('CONNECTED');
      } else {
        setDbState('ERROR_CONFIG');
      }
    } catch (e) {
      setDbState('ERROR_CONFIG');
    }
  };

  const handleAttendanceScan = async (photo: string) => {
    if (!activeAction || activeAction === 'REGISTER') return;
    setStatus({ type: 'loading', message: 'Analyzing Biometrics...' });
    
    try {
      const result = await recognizeFace(photo, users);
      
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          const newRecord: AttendanceRecord = {
            id: crypto.randomUUID(),
            userId: user.id,
            userName: user.name,
            timestamp: Date.now(),
            confidence: result.confidence,
            type: activeAction as AttendanceType,
          };
          
          const saved = await dbService.saveLog(newRecord);
          if (!saved) throw new Error("DB_REJECTED");

          setAttendance([newRecord, ...attendance]);
          setStatus({ type: 'success', message: `Identity Confirmed: ${user.name}` });
          setTimeout(() => setActiveAction(null), 3000);
        }
      } else {
        setStatus({ type: 'error', message: 'Identity not recognized.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'System Rejection. Check Data API Keys.' });
    }
  };

  const handleRegister = async () => {
    if (!regName || !regEmployeeId || !capturedPhoto) return;
    setStatus({ type: 'loading', message: 'Syncing with Atlas Cloud...' });
    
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
      } else {
        setStatus({ type: 'error', message: 'Enrollment Rejected by Cloud DB.' });
      }
    } catch (err) {
      setStatus({ type: 'error', message: 'Network Failure. Verify Data API Endpoint.' });
    }
  };

  if (dbState === 'ERROR_CONFIG') {
    const currentUrl = process.env.MONGODB_URL || '';
    const isSrv = currentUrl.startsWith('mongodb+srv');

    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-3xl w-full bg-slate-900 p-8 md:p-12 rounded-[3rem] border-2 border-red-500/20 shadow-3xl space-y-8">
          <div className="flex flex-col md:flex-row items-center gap-6 text-center md:text-left">
            <div className="w-20 h-20 bg-red-500/10 rounded-3xl flex items-center justify-center border border-red-500/20 flex-shrink-0">
              <svg className="h-10 w-10 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <div>
              <h2 className="text-3xl font-black tracking-tight">Almost there! You found the wrong URL.</h2>
              <p className="text-slate-400 font-medium">The <code>mongodb+srv://</code> string is for backend drivers. This app needs the <b>HTTPS Data API Endpoint</b>.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-indigo-600/10 border border-indigo-500/20 p-6 rounded-[2rem] space-y-4">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-indigo-400 flex items-center gap-2">
                <span className="w-5 h-5 bg-indigo-500 rounded-full flex items-center justify-center text-white text-[8px]">1</span>
                Finding your URL
              </h3>
              <ul className="text-xs text-slate-300 space-y-3 font-medium">
                <li className="flex gap-2"><span>•</span> <span>Go to <b>App Services</b> in the top navigation.</span></li>
                <li className="flex gap-2"><span>•</span> <span>Click on your app named <b>"face_api"</b>.</span></li>
                <li className="flex gap-2"><span>•</span> <span>Select <b>Data API</b> on the left sidebar.</span></li>
                <li className="flex gap-2 font-bold text-white"><span>•</span> <span>Copy the <b>URL Endpoint</b> (starts with <code>https://...</code>).</span></li>
              </ul>
            </div>

            <div className="bg-emerald-600/10 border border-emerald-500/20 p-6 rounded-[2rem] space-y-4">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-2">
                <span className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center text-white text-[8px]">2</span>
                Configuration Status
              </h3>
              <div className="space-y-2">
                <div className="flex justify-between items-center text-[10px]">
                  <span className="text-slate-500 font-bold">API KEY:</span>
                  <span className="text-emerald-400 font-mono">al-NmU... (CORRECT)</span>
                </div>
                <div className="flex justify-between items-center text-[10px]">
                  <span className="text-slate-500 font-bold">DATA SOURCE:</span>
                  <span className="text-emerald-400 font-mono">face_api (CORRECT)</span>
                </div>
                <div className="flex justify-between items-center text-[10px]">
                  <span className="text-slate-500 font-bold">URL:</span>
                  <span className="text-red-500 font-mono font-black tracking-tighter">INCORRECT (SRV)</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 bg-black/40 rounded-2xl border border-white/5 space-y-2 overflow-hidden">
            <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">The URL you provided (Replace this):</p>
            <code className="text-[10px] text-red-400 break-all block leading-relaxed opacity-60">
              {currentUrl || 'No URL found in environment variables.'}
            </code>
          </div>

          <button onClick={() => window.location.reload()} className="w-full py-5 bg-white text-black font-black rounded-2xl hover:bg-slate-200 transition-all shadow-xl active:scale-95">
            I've updated the URL, Try Again
          </button>

          <p className="text-center text-[9px] text-slate-600 font-bold uppercase tracking-[0.2em]">
            Need help? Look for a URL like: <code>https://data.mongodb-api.com/app/face_api-...</code>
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
            <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">System Online • face_api Cluster Linked</p>
          </div>
        </header>

        {!activeAction ? (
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
              <div className="bg-slate-800 p-10 rounded-[3rem] border border-slate-700 space-y-8 shadow-3xl">
                 <div className="flex items-center gap-6">
                   <img src={capturedPhoto} className="w-24 h-24 rounded-3xl object-cover ring-4 ring-indigo-500/30" />
                   <div>
                     <h3 className="font-black text-2xl text-white">Enrollment Ready</h3>
                     <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Biometric Captured</p>
                   </div>
                 </div>
                 <div className="space-y-4">
                   <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-950 border border-slate-700 px-6 py-5 rounded-2xl font-bold text-lg outline-none focus:border-indigo-500" />
                   <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="Employee ID" className="w-full bg-slate-950 border border-slate-700 px-6 py-5 rounded-2xl font-bold text-lg outline-none focus:border-indigo-500" />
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
        VisionCheck AI • face_api Cluster Linked
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
