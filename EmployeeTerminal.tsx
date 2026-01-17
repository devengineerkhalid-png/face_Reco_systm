
import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType, AppPolicy } from './types';
import Camera from './components/Camera';
import { recognizeFaceLocal, initModels } from './services/faceRecognitionService';
import { dbService } from './services/dbService';

const MS_PER_HOUR = 60 * 60 * 1000;

const EmployeeTerminal: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [policy, setPolicy] = useState<AppPolicy>({ 
    enforceShiftDuration: true, 
    requiredHours: 8, 
    dailyBypassSecret: '1234',
    admin2FASecret: 'MASTER-SECRET-VISION-CHECK' 
  });
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | null>(null);
  const [dbState, setDbState] = useState<'CONNECTING' | 'CONNECTED' | 'ERROR_CONFIG'>('CONNECTING');
  const [aiLoaded, setAiLoaded] = useState(false);
  const [cameraRetryKey, setCameraRetryKey] = useState(0); 
  
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedData, setCapturedData] = useState<{image: string, video?: string} | null>(null);
  const [tempDescriptor, setTempDescriptor] = useState<number[] | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });
  const [showOverride, setShowOverride] = useState(false);
  const [overrideInput, setOverrideInput] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [pendingCheckoutData, setPendingCheckoutData] = useState<{ userId: string, userName: string, confidence: number } | null>(null);

  useEffect(() => {
    loadData();
    initializeAI();
  }, []);

  const initializeAI = async () => {
    try {
      await initModels();
      setAiLoaded(true);
    } catch (err) {
      setStatus({ type: 'error', message: 'Neural Network Initialization Failed.' });
    }
  };

  const loadData = async () => {
    try {
      const fetchedPolicy = await dbService.getPolicy();
      setPolicy(fetchedPolicy);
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

  const handleAttendanceScan = async (data: {image: string, video?: string}) => {
    if (!activeAction || activeAction === 'REGISTER' || showOverride) return;
    
    setStatus({ type: 'loading', message: 'Computing Biometric Vector...' });
    
    try {
      const result = await recognizeFaceLocal(data.image, users);
      
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          // CHECK APPROVAL STATUS
          if (!user.isApproved) {
            setStatus({ type: 'error', message: `Identity Pending Approval. Contact Admin.` });
            setTimeout(() => setCameraRetryKey(prev => prev + 1), 2000);
            return;
          }

          const todayRecords = attendance.filter(r => r.userId === user.id && isToday(r.timestamp));
          const alreadyCheckedIn = todayRecords.some(r => r.type === 'CHECK_IN');
          const alreadyCheckedOut = todayRecords.some(r => r.type === 'CHECK_OUT');

          if (activeAction === 'CHECK_IN' && alreadyCheckedIn) {
            setStatus({ type: 'warning', message: 'Already checked in today.' });
            return;
          }

          if (activeAction === 'CHECK_OUT') {
            if (!alreadyCheckedIn) {
              setStatus({ type: 'error', message: 'No check-in record for today.' });
              return;
            }
            if (alreadyCheckedOut) {
              setStatus({ type: 'warning', message: 'Already checked out today.' });
              return;
            }

            const checkInRecord = todayRecords.find(r => r.type === 'CHECK_IN')!;
            const elapsedHours = (Date.now() - checkInRecord.timestamp) / MS_PER_HOUR;

            if (policy.enforceShiftDuration && elapsedHours < policy.requiredHours) {
              const remaining = (policy.requiredHours - elapsedHours).toFixed(1);
              setStatus({ 
                type: 'error', 
                message: `Shift too short. Remaining: ${remaining}h. PIN Required.` 
              });
              setPendingCheckoutData({ userId: user.id, userName: user.name, confidence: result.confidence });
              setShowOverride(true);
              setOverrideInput('');
              setOverrideError(null);
              return;
            }
          }

          finalizeAttendance(user.id, result.confidence, activeAction as AttendanceType);
        }
      } else {
        setStatus({ type: 'error', message: result.message || 'Identity Not Found' });
        setCameraRetryKey(prev => prev + 1);
      }
    } catch (err: any) {
      setStatus({ type: 'error', message: 'Local AI Processing Error' });
      setCameraRetryKey(prev => prev + 1);
    }
  };

  const finalizeAttendance = async (userId: string, confidence: number, type: AttendanceType, overrideCode?: string) => {
    const user = users.find(u => u.id === userId);
    if (!user) return;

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
      confidence: confidence,
      type: type,
      location,
      earlyCheckoutApproved: !!overrideCode,
      overrideCodeUsed: overrideCode
    };
    
    setStatus({ type: 'loading', message: 'Syncing Attendance...' });
    const response = await dbService.saveLog(newRecord);
    
    if (response === true) {
      setAttendance([newRecord, ...attendance]);
      setStatus({ type: 'success', message: `Identity Confirmed: ${user.name}${overrideCode ? ' (Auth Early)' : ''}` });
      setPendingCheckoutData(null);
      setShowOverride(false);
      setOverrideInput('');
      setOverrideError(null);
      setTimeout(() => setActiveAction(null), 3000);
    } else {
      setStatus({ type: 'error', message: `Database Sync Error: ${response}` });
    }
  };

  const handleOverrideSubmit = async () => {
    setOverrideError(null);
    try {
      const latestPolicy = await dbService.getPolicy();
      setPolicy(latestPolicy);
      const dailyPin = dbService.calculateDailyPIN(latestPolicy.dailyBypassSecret);
      
      if (overrideInput === dailyPin && pendingCheckoutData) {
        finalizeAttendance(pendingCheckoutData.userId, pendingCheckoutData.confidence, 'CHECK_OUT', overrideInput);
      } else {
        setOverrideError('Invalid Override PIN');
      }
    } catch (err) {
      setOverrideError('Network failed. Try again.');
    }
  };

  const handleRegister = async () => {
    if (!regName.trim() || !regEmployeeId.trim() || !regRole.trim() || !capturedData || !tempDescriptor) {
      setStatus({ type: 'warning', message: 'All fields and scan are required.' });
      return;
    }

    setStatus({ type: 'loading', message: 'Committing Biometrics...' });

    try {
      const newUser: User = {
        id: crypto.randomUUID(),
        employeeId: regEmployeeId,
        name: regName,
        role: regRole,
        photo: capturedData.image,
        descriptor: tempDescriptor,
        registeredAt: Date.now(),
        isApproved: false, // MANDATORY: Needs admin approval
        registrationStatus: 'PENDING'
      };
      
      const response = await dbService.saveUser(newUser);
      if (response === true) {
        setUsers(prev => [...prev, newUser]);
        setActiveAction(null);
        setCapturedData(null);
        setTempDescriptor(null);
        setRegName('');
        setRegEmployeeId('');
        setRegRole('');
        setStatus({ type: 'success', message: 'Request Submitted. Wait for Admin Approval.' });
      } else {
        setStatus({ type: 'error', message: `Enrollment Failed: ${response}` });
      }
    } catch (err: any) {
      setStatus({ type: 'error', message: 'Enrollment Exception Occurred.' });
    }
  };

  const onRegisterCapture = async (data: {image: string, video?: string}) => {
    setStatus({ type: 'loading', message: 'Extracting Neural Features...' });
    try {
      const result = await recognizeFaceLocal(data.image, users);
      
      if (result.recognized) {
        setStatus({ type: 'error', message: `Identity Conflict: Already enrolled as "${result.name}".` });
        setTimeout(() => setCameraRetryKey(prev => prev + 1), 2000);
        return;
      }
      
      if (result.descriptor) {
        setCapturedData(data);
        setTempDescriptor(result.descriptor);
        setStatus({ type: 'success', message: 'Neural Features Extracted' });
      } else {
        setStatus({ type: 'error', message: result.message || 'Face Not Found. Starting Retake...' });
        setTimeout(() => setCameraRetryKey(prev => prev + 1), 1500);
      }
    } catch (e) {
      setStatus({ type: 'error', message: 'AI Engine Error. Retrying...' });
      setTimeout(() => setCameraRetryKey(prev => prev + 1), 1500);
    }
  };

  if (!aiLoaded) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 p-12 rounded-[3rem] border border-indigo-500/20 shadow-3xl flex flex-col items-center gap-8">
           <div className="w-16 h-16 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
           <div className="text-center space-y-2">
             <h2 className="text-2xl font-black tracking-tight">Initializing Local AI</h2>
             <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Loading Neural Weights</p>
           </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 md:p-12 relative overflow-hidden">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-indigo-500/10 blur-[120px] rounded-full pointer-events-none" />

      {showOverride && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[100] flex items-center justify-center p-6">
           <div className="bg-slate-900 border border-indigo-500/30 p-10 rounded-[3rem] w-full max-w-sm text-center space-y-8 shadow-3xl animate-in fade-in zoom-in-95">
              <div className="w-16 h-16 bg-red-600/20 rounded-2xl flex items-center justify-center mx-auto border border-red-500/30">
                <svg className="h-8 w-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-black tracking-tight">Override for {pendingCheckoutData?.userName}</h3>
                <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Authorized Early Departure PIN</p>
              </div>
              
              <div className="space-y-4">
                <input 
                  type="text" 
                  maxLength={4} 
                  autoFocus
                  inputMode="numeric"
                  value={overrideInput} 
                  onChange={e => { setOverrideInput(e.target.value.replace(/\D/g,'')); setOverrideError(null); }} 
                  placeholder="0000" 
                  className={`w-full bg-black border ${overrideError ? 'border-red-500' : 'border-indigo-500/20'} px-6 py-5 rounded-2xl font-black text-4xl text-center text-white outline-none focus:border-indigo-500 transition-colors`} 
                />
                {overrideError && (
                  <p className="text-red-400 text-[10px] font-black uppercase tracking-widest animate-pulse">{overrideError}</p>
                )}
              </div>

              <div className="flex gap-4">
                <button onClick={() => { setShowOverride(false); setPendingCheckoutData(null); setStatus({ type: 'idle', message: '' }); }} className="flex-1 py-4 bg-slate-800 text-slate-400 rounded-xl font-black text-xs uppercase tracking-widest">Cancel</button>
                <button onClick={handleOverrideSubmit} className="flex-1 py-4 bg-indigo-600 text-white rounded-xl font-black text-xs uppercase tracking-widest hover:bg-indigo-700 active:scale-95 transition-all">Submit</button>
              </div>
           </div>
        </div>
      )}

      <div className="max-w-2xl w-full space-y-8 relative z-10">
        <header className="text-center space-y-3">
          <div className="bg-indigo-600 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto shadow-2xl mb-6 border border-white/10 ring-8 ring-indigo-500/5">
            <svg className="h-10 w-10 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          </div>
          <h1 className="text-5xl font-black tracking-tighter italic">VisionCheck</h1>
          <p className="text-slate-400 font-bold uppercase text-[10px] tracking-[0.4em]">Edge Computing • {policy.enforceShiftDuration ? 'Duration Policy Active' : 'Flexible Access'}</p>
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
            <button onClick={() => { setActiveAction('REGISTER'); setCameraRetryKey(k => k + 1); }} className="group p-8 bg-slate-800 rounded-[2.5rem] hover:scale-105 transition-all border border-slate-700 flex flex-col items-center gap-4">
              <svg className="h-12 w-12 text-slate-400 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              <span className="font-black uppercase tracking-widest text-[11px]">New Profile</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {activeAction === 'REGISTER' && capturedData ? (
              <div className="bg-slate-800 p-8 md:p-10 rounded-[3rem] border border-slate-700 space-y-6 shadow-3xl animate-in zoom-in-95">
                 <div className="flex items-center gap-6">
                   <img src={capturedData.image} className="w-20 h-20 md:w-24 md:h-24 rounded-3xl object-cover ring-4 ring-indigo-500/30" />
                   <div>
                     <h3 className="font-black text-xl md:text-2xl text-white">Neural Map Ready</h3>
                     <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest">Vector Data Extracted</p>
                   </div>
                 </div>
                 <div className="space-y-4">
                   <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="Name" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-white outline-none focus:border-indigo-500" />
                   <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="ID" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-white outline-none focus:border-indigo-500" />
                   <input value={regRole} onChange={e => setRegRole(e.target.value)} placeholder="Dept" className="w-full bg-slate-950 border border-slate-700 px-6 py-4 rounded-2xl font-bold text-white outline-none focus:border-indigo-500" />
                 </div>
                 <button onClick={handleRegister} disabled={status.type === 'loading'} className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black text-lg hover:bg-indigo-700 disabled:opacity-50">Request Enrollment</button>
                 <button onClick={() => { setCapturedData(null); setTempDescriptor(null); setCameraRetryKey(k => k + 1); setStatus({ type: 'idle', message: '' }); }} className="w-full text-[10px] text-slate-500 uppercase font-black tracking-widest hover:text-white transition-colors">Retake Scan</button>
              </div>
            ) : (
              <div className="bg-slate-800 p-8 rounded-[3rem] border border-slate-700 overflow-hidden relative shadow-3xl">
                <div className="flex justify-between items-center mb-6 px-4">
                  <h2 className="text-[11px] font-black uppercase tracking-[0.3em] text-indigo-400">{activeAction} Scanning</h2>
                  <button onClick={() => { setActiveAction(null); setStatus({ type: 'idle', message: '' }); }} className="text-slate-500 hover:text-white p-2"><svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
                </div>
                {!showOverride && (
                   <Camera 
                    key={cameraRetryKey} 
                    onCapture={activeAction === 'REGISTER' ? onRegisterCapture : handleAttendanceScan} 
                    isRegistering={activeAction === 'REGISTER'} 
                  />
                )}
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
        <span>VisionCheck AI • High Security Terminal</span>
        <span className="text-[8px] text-slate-500 tracking-[0.2em]">Edge Biometrics • Approval Required</span>
      </footer>
    </div>
  );
};

export default EmployeeTerminal;
