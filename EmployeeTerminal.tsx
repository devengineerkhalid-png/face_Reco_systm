import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType, AppPolicy } from './types';
import Camera from './components/Camera';
import { recognizeFaceLocal, initModels } from './services/faceRecognitionService';
import { dbService } from './services/dbService';
import { biometricService } from './services/biometricService';
import { soundService } from './services/soundService';
import { GoogleGenAI } from "@google/genai";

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
  const [activeAction, setActiveAction] = useState<AttendanceType | 'REGISTER' | 'BIO_SCAN' | null>(null);
  const [dbState, setDbState] = useState<'CONNECTING' | 'CONNECTED' | 'ERROR_CONFIG'>('CONNECTING');
  const [aiLoaded, setAiLoaded] = useState(false);
  const [cameraRetryKey, setCameraRetryKey] = useState(0); 
  
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regRole, setRegRole] = useState('');
  const [capturedData, setCapturedData] = useState<{image: string, video?: string} | null>(null);
  const [capturedThumb, setCapturedThumb] = useState<string | null>(null);
  const [registrationStep, setRegistrationStep] = useState<'FACE' | 'THUMB' | 'DETAILS'>('FACE');
  
  const [tempDescriptor, setTempDescriptor] = useState<number[] | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });
  const [showOverride, setShowOverride] = useState(false);
  const [overrideInput, setOverrideInput] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [pendingCheckoutData, setPendingCheckoutData] = useState<{ userId: string, userName: string, confidence: number } | null>(null);

  // Status-driven human voice triggers
  useEffect(() => {
    if (status.type === 'error' && !status.message.includes('Shift Not Completed') && !status.message.includes('Face already registered')) {
      soundService.playError();
    } else if (status.type === 'warning' && !status.message.includes('Already Checked in')) {
      soundService.playWarning();
    }
  }, [status]);

  useEffect(() => {
    loadData();
    initializeAI();
    soundService.playWelcome();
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

  // AI-Based Thumb Verification using Gemini
  const verifyThumbWithAI = async (currentThumb: string, usersWithThumbs: User[]): Promise<User | null> => {
    if (!usersWithThumbs.length) return null;
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const currentThumbPart = {
        inlineData: {
          mimeType: 'image/jpeg',
          data: currentThumb.split(',')[1],
        },
      };

      // We'll perform a multimodal check. For brevity, we'll ask Gemini to identify which user's thumb this matches
      // in a real app, we'd do a 1:N or 1:1 check.
      const prompt = `Identify if this thumb pattern matches any of the enrolled personnel identities. Returns JSON: { "matchFound": boolean, "matchedUserId": string, "confidence": number }. Personnel records are provided as indexed images. If no clear match, matchFound is false.`;
      
      const contents = { 
        parts: [
          currentThumbPart, 
          { text: prompt }
        ] 
      };

      // Adding the enrollment photos as reference parts
      usersWithThumbs.slice(0, 10).forEach((u, i) => {
        if (u.thumbPhoto) {
          contents.parts.push({ text: `Index ${i}: User ID ${u.id}` });
          contents.parts.push({
            inlineData: {
              mimeType: 'image/jpeg',
              data: u.thumbPhoto.split(',')[1],
            }
          });
        }
      });

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents,
        config: { 
          responseMimeType: "application/json",
          thinkingConfig: { thinkingBudget: 0 }
        }
      });

      const result = JSON.parse(response.text);
      if (result.matchFound && result.confidence > 0.8) {
        return usersWithThumbs.find(u => u.id === result.matchedUserId) || null;
      }
    } catch (e) {
      console.error("AI Thumb Recognition Error:", e);
    }
    return null;
  };

  const handleThumbVerification = async (data: {image: string}) => {
    setStatus({ type: 'loading', message: 'Analyzing Thumb Bio-Matrix...' });
    
    const usersWithThumbs = users.filter(u => !!u.thumbPhoto);
    const matchedUser = await verifyThumbWithAI(data.image, usersWithThumbs);
    
    if (matchedUser) {
      if (!matchedUser.isApproved) {
        setStatus({ type: 'error', message: 'Profile restricted: Access Denied.' });
        return;
      }
      soundService.playThumbVerified();
      // For Bio-Scan we default to Check-In if no active session
      finalizeAttendance(matchedUser.id, 1.0, 'CHECK_IN');
    } else {
      setStatus({ type: 'error', message: 'Thumb pattern not recognized.' });
      setTimeout(() => setCameraRetryKey(k => k + 1), 2000);
    }
  };

  const handleAttendanceScan = async (data: {image: string, video?: string}) => {
    if (!activeAction || activeAction === 'REGISTER' || activeAction === 'BIO_SCAN' || showOverride) return;
    setStatus({ type: 'loading', message: 'Matching Neural Profile...' });
    try {
      const result = await recognizeFaceLocal(data.image, users);
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
          if (!user.isApproved) {
            setStatus({ type: 'error', message: 'Profile restricted: Access Denied.' });
            setTimeout(() => setCameraRetryKey(prev => prev + 1), 2000);
            return;
          }
          const todayRecords = attendance.filter(r => r.userId === user.id && isToday(r.timestamp));
          const alreadyCheckedIn = todayRecords.some(r => r.type === 'CHECK_IN');
          const alreadyCheckedOut = todayRecords.some(r => r.type === 'CHECK_OUT');

          if (activeAction === 'CHECK_IN' && alreadyCheckedIn) {
            setStatus({ type: 'warning', message: 'Already Checked in' });
            soundService.playAlreadyCheckedIn();
            return;
          }
          if (activeAction === 'CHECK_OUT') {
            if (!alreadyCheckedIn) {
              setStatus({ type: 'error', message: 'No active session found.' });
              return;
            }
            if (alreadyCheckedOut) {
              setStatus({ type: 'warning', message: 'Shift already finalized.' });
              return;
            }
            const checkInRecord = todayRecords.find(r => r.type === 'CHECK_IN')!;
            const elapsedHours = (Date.now() - checkInRecord.timestamp) / MS_PER_HOUR;
            if (policy.enforceShiftDuration && elapsedHours < policy.requiredHours) {
              setStatus({ type: 'error', message: 'Shift Not Completed 8 hours contact administration' });
              soundService.playShiftIncomplete();
              setPendingCheckoutData({ userId: user.id, userName: user.name, confidence: result.confidence });
              setShowOverride(true);
              return;
            }
          }
          
          soundService.playSuccess();
          finalizeAttendance(user.id, result.confidence, activeAction as AttendanceType);
        }
      } else {
        setStatus({ type: 'error', message: 'Identity not verified.' });
        setTimeout(() => setCameraRetryKey(prev => prev + 1), 1500);
      }
    } catch (err: any) {
      setStatus({ type: 'error', message: 'AI Processing Timeout.' });
      setTimeout(() => setCameraRetryKey(prev => prev + 1), 1500);
    }
  };

  const finalizeAttendance = async (userId: string, confidence: number, type: AttendanceType, overrideCode?: string) => {
    const user = users.find(u => u.id === userId);
    if (!user) return;
    setStatus({ type: 'loading', message: 'Securing Records...' });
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
    const response = await dbService.saveLog(newRecord);
    if (response === true) {
      setAttendance([newRecord, ...attendance]);
      setStatus({ type: 'success', message: `${type === 'CHECK_IN' ? 'SHIFT STARTED' : 'SHIFT ENDED'}: ${user.name}` });
      soundService.playFinalized(user.name);
      setPendingCheckoutData(null);
      setShowOverride(false);
      setTimeout(() => {
        setActiveAction(null);
        setStatus({ type: 'idle', message: '' });
      }, 3000);
    } else {
      setStatus({ type: 'error', message: 'Persistence Synchronisation Error.' });
    }
  };

  const onRegisterCapture = async (data: {image: string, video?: string}) => {
    if (registrationStep === 'FACE') {
      setStatus({ type: 'loading', message: 'Scanning Face Bio-Matrix...' });
      try {
        const result = await recognizeFaceLocal(data.image, users);
        if (result.recognized) {
          setStatus({ type: 'error', message: 'Face already registered' });
          soundService.playAlreadyRegistered();
          return;
        }
        if (result.descriptor) {
          setCapturedData(data);
          setTempDescriptor(result.descriptor);
          setRegistrationStep('DETAILS');
          setStatus({ type: 'success', message: 'Neural Vector Extracted. Please provide your details.' });
          soundService.playInstruction("Face verified. Now please enter your full name, employee ID, and department.");
        }
      } catch (e) { setStatus({ type: 'error', message: 'Neural Engine Error.' }); }
    } else if (registrationStep === 'THUMB') {
      setCapturedThumb(data.image);
      setStatus({ type: 'success', message: 'Thumb Pattern Captured. Finalizing enrollment...' });
      soundService.playEnrollment();
    }
  };

  const handleRegister = async () => {
    if (!regName.trim() || !regEmployeeId.trim() || !regRole.trim() || !capturedData) {
      setStatus({ type: 'warning', message: 'Details missing.' });
      return;
    }
    if (!capturedThumb) {
      setRegistrationStep('THUMB');
      setStatus({ type: 'success', message: 'Details saved. Now please scan your thumb.' });
      soundService.playInstruction("Now let's capture your thumbprint for biometric verification.");
      return;
    }
    setStatus({ type: 'loading', message: 'Finalizing Identity...' });
    const newUser: User = {
      id: crypto.randomUUID(),
      employeeId: regEmployeeId,
      name: regName,
      role: regRole,
      photo: capturedData.image,
      thumbPhoto: capturedThumb,
      descriptor: tempDescriptor,
      registeredAt: Date.now(),
      isApproved: false,
      registrationStatus: 'PENDING'
    };
    const response = await dbService.saveUser(newUser);
    if (response === true) {
      setUsers(prev => [...prev, newUser]);
      setActiveAction(null);
      setRegistrationStep('FACE');
      setCapturedData(null);
      setCapturedThumb(null);
      setRegName('');
      setRegEmployeeId('');
      setRegRole('');
      setStatus({ type: 'success', message: 'Enrollment Staged. Awaiting admin approval.' });
      soundService.playFinalized("Enrollment successful");
      setTimeout(() => setStatus({ type: 'idle', message: '' }), 3000);
    } else {
      setStatus({ type: 'error', message: 'Identity Persistence Failure.' });
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-white flex flex-col items-center justify-center px-4 py-6 relative overflow-hidden font-sans">
      {/* HUD Backgrounds */}
      <div className="absolute top-[-5%] right-[-5%] w-[50%] h-[50%] bg-indigo-600/10 blur-[120px] rounded-full animate-pulse-slow pointer-events-none" />
      <div className="absolute bottom-[-5%] left-[-5%] w-[50%] h-[50%] bg-emerald-600/10 blur-[120px] rounded-full animate-pulse-slow pointer-events-none" />

      {showOverride && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-2xl z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
           <div className="glass neon-border-indigo p-6 rounded-3xl w-full max-w-xs text-center space-y-4 shadow-2xl">
              <div className="space-y-1">
                <h3 className="text-lg font-black italic tracking-tight">Security Bypass</h3>
                <p className="text-slate-400 text-[6px] font-black uppercase tracking-[0.4em]">ADMIN PIN REQUIRED</p>
              </div>
              <input type="password" maxLength={4} value={overrideInput} onChange={e => setOverrideInput(e.target.value)} className="w-full bg-black/60 border border-white/10 px-4 py-4 rounded-xl font-mono text-3xl text-center text-white outline-none focus:border-rose-500/50" placeholder="••••" />
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setShowOverride(false)} className="py-3 bg-white/5 text-slate-400 rounded-xl font-black text-[8px] uppercase tracking-widest">Abort</button>
                <button onClick={() => {
                  const dailyPin = dbService.calculateDailyPIN(policy.dailyBypassSecret);
                  if (overrideInput === dailyPin && pendingCheckoutData) {
                    finalizeAttendance(pendingCheckoutData.userId, pendingCheckoutData.confidence, 'CHECK_OUT', overrideInput);
                  } else {
                    setOverrideError("DENIED");
                    soundService.playError();
                    setTimeout(() => setOverrideError(null), 2000);
                  }
                }} className="py-3 bg-rose-600 text-white rounded-xl font-black text-[8px] uppercase tracking-widest shadow-lg shadow-rose-600/20">Verify</button>
              </div>
           </div>
        </div>
      )}

      <div className="w-full max-w-md flex flex-col items-center justify-center flex-1 space-y-8 relative z-10">
        <header className="text-center space-y-3 flex flex-col items-center animate-in fade-in duration-1000">
          <div className="inline-flex items-center gap-2 bg-white/[0.04] backdrop-blur-2xl px-3 py-1 rounded-full border border-white/10 shadow-sm">
             <div className="relative flex h-1.5 w-1.5">
               <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
               <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
             </div>
             <span className="text-[8px] font-black uppercase tracking-[0.3em] text-emerald-400/90">Node Active</span>
          </div>
          
          <div className="relative group">
            <h1 className="text-5xl md:text-6xl lg:text-7xl font-black tracking-tighter italic leading-[0.8] flex flex-col items-center select-none">
              <span className="text-white drop-shadow-lg">Vision</span>
              <span className="bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">Check</span>
            </h1>
          </div>
          
          <div className="flex items-center justify-center gap-4 w-full px-8">
            <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-white/10" />
            <p className="text-slate-500 font-bold uppercase text-[7px] md:text-[8px] tracking-[0.4em] whitespace-nowrap opacity-50">Personnel Neural Gateway</p>
            <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-white/10" />
          </div>
        </header>

        {!activeAction ? (
          <div className="w-full flex flex-col items-center gap-6 animate-in slide-in-from-bottom-8 duration-700">
            <div className="grid grid-cols-2 gap-4 w-full">
              <button onClick={() => setActiveAction('CHECK_IN')} className="group relative aspect-square bg-[#4f46e5] rounded-[2.5rem] transition-all flex flex-col items-center justify-center gap-4 border border-white/10 shadow-lg hover:scale-[1.03] active:scale-[0.98] overflow-hidden">
                 <div className="w-12 h-12 bg-white/10 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-white/20">
                   <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
                 </div>
                 <p className="font-black uppercase tracking-[0.15em] text-white text-[10px] md:text-xs leading-tight">Shift<br/>In</p>
              </button>

              <button onClick={() => setActiveAction('CHECK_OUT')} className="group relative aspect-square bg-[#e11d48] rounded-[2.5rem] transition-all flex flex-col items-center justify-center gap-4 border border-white/10 shadow-lg hover:scale-[1.03] active:scale-[0.98] overflow-hidden">
                 <div className="w-12 h-12 bg-white/10 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-white/20">
                   <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                 </div>
                 <p className="font-black uppercase tracking-[0.15em] text-white text-[10px] md:text-xs leading-tight">Shift<br/>Out</p>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button onClick={() => setActiveAction('BIO_SCAN')} className="glass py-3 px-4 rounded-2xl flex items-center justify-center gap-3 group transition-all hover:bg-emerald-500/10 border border-white/5">
                <div className="w-8 h-8 bg-black/40 rounded-xl flex items-center justify-center border border-emerald-500/20 group-hover:bg-emerald-500 transition-all text-emerald-500 group-hover:text-white"><svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg></div>
                <span className="font-black uppercase tracking-[0.1em] text-[9px] text-slate-400 group-hover:text-white">Thumb-Auth</span>
              </button>
              
              <button onClick={() => { setActiveAction('REGISTER'); setRegistrationStep('FACE'); }} className="glass py-3 px-4 rounded-2xl flex items-center justify-center gap-3 group transition-all hover:bg-white/5 border border-white/5">
                <div className="w-8 h-8 bg-white/[0.02] rounded-xl flex items-center justify-center border border-white/10 group-hover:bg-white transition-all text-slate-500 group-hover:text-black"><svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg></div>
                <span className="font-black uppercase tracking-[0.1em] text-[9px] text-slate-400 group-hover:text-white">Enroll</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center space-y-6 animate-in fade-in zoom-in-95 duration-700">
            {activeAction === 'REGISTER' && registrationStep === 'DETAILS' ? (
              <div className="w-full glass p-6 rounded-3xl space-y-6 shadow-2xl relative overflow-hidden border border-white/10 max-w-[340px]">
                 <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-500" />
                 <div className="flex items-center gap-4">
                    <img src={capturedData?.image} className="w-16 h-16 rounded-2xl object-cover ring-2 ring-indigo-500/10" />
                    <img src={capturedThumb!} className="w-16 h-16 rounded-2xl object-cover ring-2 ring-emerald-500/10" />
                    <h3 className="font-black text-lg italic tracking-tight text-white leading-tight">Neural Identity<br/>Staged</h3>
                 </div>
                 <div className="space-y-3">
                   <input autoFocus value={regName} onChange={e => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-black/40 border border-white/10 px-4 py-3 rounded-xl font-bold text-xs text-white outline-none focus:border-indigo-500/50" />
                   <div className="grid grid-cols-2 gap-3">
                     <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="Employee ID" className="w-full bg-black/40 border border-white/10 px-4 py-3 rounded-xl font-mono font-bold text-xs text-white outline-none focus:border-indigo-500/50" />
                     <input value={regRole} onChange={e => setRegRole(e.target.value)} placeholder="Role/Dept" className="w-full bg-black/40 border border-white/10 px-4 py-3 rounded-xl font-bold text-xs text-white outline-none focus:border-indigo-500/50" />
                   </div>
                 </div>
                 <div className="flex flex-col gap-2 pt-2">
                   <button onClick={handleRegister} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-black text-[9px] uppercase tracking-[0.3em] shadow-md active:scale-[0.98] transition-all hover:bg-indigo-500">{capturedThumb ? 'Complete Enrollment' : 'Next: Thumb Scan'}</button>
                   <button onClick={() => { setActiveAction(null); setRegistrationStep('FACE'); setCapturedData(null); setCapturedThumb(null); setRegName(''); setRegEmployeeId(''); setRegRole(''); setStatus({ type: 'idle', message: '' }); }} className="text-slate-600 text-[8px] font-black uppercase tracking-[0.4em] hover:text-white transition-all text-center">Cancel & Restart</button>
                 </div>
              </div>
            ) : (
              <div className="w-full flex flex-col items-center">
                <div className="w-full flex justify-between items-center mb-4 px-2">
                  <div className="flex items-center gap-2">
                    <div className={`w-1.5 h-1.5 rounded-full animate-pulse ${activeAction === 'BIO_SCAN' ? 'bg-emerald-400' : (activeAction === 'CHECK_IN' ? 'bg-indigo-400' : 'bg-rose-400')}`} />
                    <h2 className={`text-[9px] font-black uppercase tracking-[0.4em] ${activeAction === 'BIO_SCAN' ? 'text-emerald-400' : (activeAction === 'CHECK_IN' ? 'text-indigo-400' : 'text-rose-400')}`}>
                      {activeAction === 'REGISTER' ? `ENROLLING ${registrationStep}` : `${activeAction} MODE`}
                    </h2>
                  </div>
                  <button onClick={() => { setActiveAction(null); setStatus({ type: 'idle', message: '' }); }} className="text-slate-500 hover:text-white transition-all bg-white/[0.05] p-1.5 rounded-xl">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                </div>
                <div className="w-full flex justify-center">
                  <Camera 
                    key={cameraRetryKey} 
                    onCapture={activeAction === 'REGISTER' ? onRegisterCapture : (activeAction === 'BIO_SCAN' ? handleThumbVerification : handleAttendanceScan)} 
                    isRegistering={activeAction === 'REGISTER' && registrationStep !== 'DETAILS'} 
                    compact={true}
                    status={status}
                    mode={(activeAction === 'BIO_SCAN' || registrationStep === 'THUMB') ? 'THUMB' : 'FACE'}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="mt-8 text-center pointer-events-none opacity-40">
         <p className="text-[7px] font-black uppercase tracking-[1em] text-slate-600 select-none">PKR SECURE LINK</p>
      </footer>
    </div>
  );
};

export default EmployeeTerminal;