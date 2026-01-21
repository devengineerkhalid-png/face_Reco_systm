import React, { useState, useEffect } from 'react';
import { User, AttendanceRecord, AttendanceType, AppPolicy } from './types';
import Camera from './components/Camera';
import { recognizeFaceLocal, initModels } from './services/faceRecognitionService';
import { dbService } from './services/dbService';
import { soundService } from './services/soundService';
import { LocationIcon, SecurityIcon, CheckIcon } from './components/Icons';

const MS_PER_HOUR = 60 * 60 * 1000;

// Geo-fencing constants
const OFFICE_LATITUDE = 34.056531224922225;
const OFFICE_LONGITUDE = 71.56669378657806;
const ALLOWED_RADIUS_METERS = 50;

// Geo-fencing utility function
const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
};

// Debug function for testing geo-fencing
const debugGeoFencing = (userLat: number, userLng: number) => {
  const distance = calculateDistance(userLat, userLng, OFFICE_LATITUDE, OFFICE_LONGITUDE);
  const isWithin = distance <= ALLOWED_RADIUS_METERS;

  console.log('=== GEO-FENCING DEBUG ===');
  console.log('Office Location:', OFFICE_LATITUDE, OFFICE_LONGITUDE);
  console.log('User Location:', userLat, userLng);
  console.log('Distance:', distance.toFixed(2), 'meters');
  console.log('Allowed Radius:', ALLOWED_RADIUS_METERS, 'meters');
  console.log('Is Within Fence:', isWithin);
  console.log('========================');

  return { distance, isWithin };
};

// Make debug function available globally for console testing
(window as any).debugGeoFencing = debugGeoFencing;

const isWithinGeoFence = (latitude: number, longitude: number): boolean => {
  const distance = calculateDistance(latitude, longitude, OFFICE_LATITUDE, OFFICE_LONGITUDE);
  return distance <= ALLOWED_RADIUS_METERS;
};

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
  const [registrationStep, setRegistrationStep] = useState<'FACE' | 'DETAILS'>('FACE');
  
  const [tempDescriptor, setTempDescriptor] = useState<number[] | null>(null);

  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string }>({ type: 'idle', message: '' });
  const [showOverride, setShowOverride] = useState(false);
  const [overrideInput, setOverrideInput] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [pendingCheckoutData, setPendingCheckoutData] = useState<{ userId: string, userName: string, confidence: number } | null>(null);
  const [locationPermission, setLocationPermission] = useState<'UNKNOWN' | 'GRANTED' | 'DENIED'>('UNKNOWN');
  const [showLocationPrompt, setShowLocationPrompt] = useState(false);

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

  const requestLocationPermission = async () => {
    return new Promise<{ latitude: number, longitude: number } | undefined>((resolve) => {
      if (!navigator.geolocation) {
        setStatus({ type: 'error', message: 'Geolocation not supported on this device.' });
        setLocationPermission('DENIED');
        resolve(undefined);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocationPermission('GRANTED');
          setStatus({ type: 'success', message: 'Location Access Granted' });
          resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        },
        (error) => {
          setLocationPermission('DENIED');
          setStatus({ type: 'error', message: 'Location Access Denied - Required for Security' });
          soundService.playError();
          resolve(undefined);
        },
        { timeout: 5000, enableHighAccuracy: true }
      );
    });
  };

  const handleAttendanceStart = async () => {
    if (!activeAction || activeAction === 'REGISTER') return;
    if (locationPermission === 'UNKNOWN') {
      setShowLocationPrompt(true);
    } else if (locationPermission === 'GRANTED') {
      setShowLocationPrompt(false);
    } else {
      setStatus({ type: 'error', message: 'Location permission required for attendance.' });
    }
  };

  const handleAttendanceScan = async (data: {image: string, video?: string}) => {
    if (!activeAction || activeAction === 'REGISTER' || activeAction === 'BIO_SCAN' || showOverride) return;
    if (locationPermission !== 'GRANTED') {
      setStatus({ type: 'error', message: 'Location permission required. Request permission first.' });
      return;
    }

    // Get current location for geo-fencing check
    const currentLocation = await new Promise<{ latitude: number, longitude: number } | undefined>((res) => {
      navigator.geolocation.getCurrentPosition(
        (p) => res({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
        () => res(undefined),
        { timeout: 3000, enableHighAccuracy: true }
      );
    });

    if (!currentLocation) {
      setStatus({ type: 'error', message: 'Unable to get current location. Please check GPS.' });
      soundService.playError();
      return;
    }

    // Check if within geo-fence
    const distance = calculateDistance(currentLocation.latitude, currentLocation.longitude, OFFICE_LATITUDE, OFFICE_LONGITUDE);
    console.log('Geo-fencing debug:', {
      userLocation: { lat: currentLocation.latitude, lng: currentLocation.longitude },
      officeLocation: { lat: OFFICE_LATITUDE, lng: OFFICE_LONGITUDE },
      distance: distance,
      allowedRadius: ALLOWED_RADIUS_METERS,
      isWithinFence: distance <= ALLOWED_RADIUS_METERS
    });

    if (!isWithinGeoFence(currentLocation.latitude, currentLocation.longitude)) {
      setStatus({ type: 'error', message: `Outside of geo-fencing area. Distance: ${distance.toFixed(2)}m. Check-in/out blocked.` });
      soundService.playError();
      setTimeout(() => {
        setActiveAction(null);
        setStatus({ type: 'idle', message: '' });
      }, 3000);
      return;
    }

    setStatus({ type: 'loading', message: 'Matching Neural Profile...' });
    try {
      const result = await recognizeFaceLocal(data.image, users);
      if (result.recognized) {
        const user = users.find(u => u.name === result.name);
        if (user) {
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

    // Check system date and time - restrict future and past dates
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (now < today || now >= tomorrow) {
      setStatus({ type: 'error', message: 'System date and time is incorrect. Please correct your system clock.' });
      soundService.playError();
      setTimeout(() => {
        setActiveAction(null);
        setStatus({ type: 'idle', message: '' });
      }, 3000);
      return;
    }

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
    }
  };

  const handleRegister = async () => {
    if (!regName.trim() || !regEmployeeId.trim() || !regRole.trim() || !capturedData) {
      setStatus({ type: 'warning', message: 'Details missing.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Finalizing Identity...' });
    const newUser: User = {
      id: crypto.randomUUID(),
      employeeId: regEmployeeId,
      name: regName,
      role: regRole,
      photo: capturedData.image,
      descriptor: tempDescriptor,
      registeredAt: Date.now(),
      isApproved: true,
      registrationStatus: 'APPROVED'
    };
    const response = await dbService.saveUser(newUser);
    if (response === true) {
      setUsers(prev => [...prev, newUser]);
      setActiveAction(null);
      setRegistrationStep('FACE');
      setCapturedData(null);
      setRegName('');
      setRegEmployeeId('');
      setRegRole('');
      setStatus({ type: 'success', message: 'Enrollment Complete. Ready for check-in/out.' });
      soundService.playFinalized("Enrollment successful. Welcome to the system");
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
                    const newSecret = Math.random().toString(36).slice(2, 8);
                    dbService.savePolicy({ ...policy, dailyBypassSecret: newSecret });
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

      {showLocationPrompt && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-2xl z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
           <div className="glass neon-border-emerald p-8 rounded-3xl w-full max-w-xs text-center space-y-6 shadow-2xl">
              <div className="space-y-3 flex flex-col items-center">
                <LocationIcon size="xl" className="text-emerald-400" />
                <h3 className="text-xl font-black italic tracking-tight">Location Verification</h3>
                <p className="text-slate-400 text-[9px] font-black uppercase tracking-[0.4em]">GEOLOCATION SECURITY REQUIRED</p>
              </div>
              <p className="text-slate-300 text-xs leading-relaxed">This system requires your office location to verify check-in/out authenticity. You must be within 50 meters of the designated office area. Your GPS coordinates will be recorded for security purposes.</p>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => { setActiveAction(null); setShowLocationPrompt(false); }} className="py-3 bg-white/5 text-slate-400 rounded-xl font-black text-[8px] uppercase tracking-widest hover:bg-white/10 transition-all">Cancel</button>
                <button onClick={async () => {
                  await requestLocationPermission();
                  setShowLocationPrompt(false);
                }} className="py-3 bg-emerald-600 text-white rounded-xl font-black text-[8px] uppercase tracking-widest shadow-lg shadow-emerald-600/20 hover:bg-emerald-500 transition-all">Grant Access</button>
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
              <button onClick={() => { setActiveAction('CHECK_IN'); handleAttendanceStart(); }} className="group relative aspect-square bg-[#4f46e5] rounded-[2.5rem] transition-all flex flex-col items-center justify-center gap-4 border border-white/10 shadow-lg hover:scale-[1.03] active:scale-[0.98] overflow-hidden">
                 <div className="w-12 h-12 bg-white/10 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-white/20">
                   <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
                 </div>
                 <p className="font-black uppercase tracking-[0.15em] text-white text-[10px] md:text-xs leading-tight">Shift<br/>In</p>
              </button>

              <button onClick={() => { setActiveAction('CHECK_OUT'); handleAttendanceStart(); }} className="group relative aspect-square bg-[#e11d48] rounded-[2.5rem] transition-all flex flex-col items-center justify-center gap-4 border border-white/10 shadow-lg hover:scale-[1.03] active:scale-[0.98] overflow-hidden">
                 <div className="w-12 h-12 bg-white/10 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-white/20">
                   <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                 </div>
                 <p className="font-black uppercase tracking-[0.15em] text-white text-[10px] md:text-xs leading-tight">Shift<br/>Out</p>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button onClick={() => { setActiveAction('REGISTER'); setRegistrationStep('FACE'); }} className="glass py-3 px-4 rounded-2xl flex items-center justify-center gap-3 group transition-all hover:bg-white/5 border border-white/5 col-span-2">
                <div className="w-8 h-8 bg-white/[0.02] rounded-xl flex items-center justify-center border border-white/10 group-hover:bg-white transition-all text-slate-500 group-hover:text-black"><svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg></div>
                <span className="font-black uppercase tracking-[0.1em] text-[9px] text-slate-400 group-hover:text-white">Enroll New Personnel</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center space-y-6 animate-in fade-in zoom-in-95 duration-700">
            {activeAction === 'REGISTER' && registrationStep === 'DETAILS' ? (
              <div className="w-full glass p-6 rounded-3xl space-y-6 shadow-2xl relative overflow-hidden border border-white/10 max-w-[340px]">
                 <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-500" />
                 <div className="flex items-center gap-4">
                    <img src={capturedData?.image} className="w-20 h-20 rounded-2xl object-cover ring-2 ring-indigo-500/20" />
                    <h3 className="font-black text-lg italic tracking-tight text-white leading-tight">Neural Identity<br/>Ready</h3>
                 </div>
                 <div className="space-y-3">
                   <input autoFocus value={regName} onChange={e => setRegName(e.target.value)} placeholder="Full Name" className="w-full bg-black/40 border border-white/10 px-4 py-3 rounded-xl font-bold text-xs text-white outline-none focus:border-indigo-500/50" />
                   <div className="grid grid-cols-2 gap-3">
                     <input value={regEmployeeId} onChange={e => setRegEmployeeId(e.target.value)} placeholder="Employee ID" className="w-full bg-black/40 border border-white/10 px-4 py-3 rounded-xl font-mono font-bold text-xs text-white outline-none focus:border-indigo-500/50" />
                     <input value={regRole} onChange={e => setRegRole(e.target.value)} placeholder="Role/Dept" className="w-full bg-black/40 border border-white/10 px-4 py-3 rounded-xl font-bold text-xs text-white outline-none focus:border-indigo-500/50" />
                   </div>
                 </div>
                 <div className="flex flex-col gap-2 pt-2">
                   <button onClick={handleRegister} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-black text-[9px] uppercase tracking-[0.3em] shadow-md active:scale-[0.98] transition-all hover:bg-indigo-500">Complete Enrollment</button>
                   <button onClick={() => { setActiveAction(null); setRegistrationStep('FACE'); setCapturedData(null); setRegName(''); setRegEmployeeId(''); setRegRole(''); setStatus({ type: 'idle', message: '' }); }} className="text-slate-600 text-[8px] font-black uppercase tracking-[0.4em] hover:text-white transition-all text-center">Cancel & Restart</button>
                 </div>
              </div>
            ) : locationPermission !== 'GRANTED' && (activeAction === 'CHECK_IN' || activeAction === 'CHECK_OUT') ? (
              <div className="text-center space-y-6 animate-in fade-in duration-500 flex flex-col items-center">
                <LocationIcon size="xl" className="text-emerald-400" />
                <h3 className="text-xl font-black italic tracking-tight text-white">Awaiting Location Access</h3>
                <p className="text-slate-400 text-xs">Please grant location permission to proceed with face scanning</p>
                <button onClick={() => handleAttendanceStart()} className="px-8 py-4 bg-emerald-600 text-white rounded-xl font-black text-[9px] uppercase tracking-[0.3em] shadow-lg hover:bg-emerald-500 transition-all">
                  Grant Location Now
                </button>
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
                    onCapture={activeAction === 'REGISTER' ? onRegisterCapture : handleAttendanceScan} 
                    isRegistering={activeAction === 'REGISTER'} 
                    compact={true}
                    status={status}
                    mode='FACE'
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