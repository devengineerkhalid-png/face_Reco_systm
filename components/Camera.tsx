import React, { useRef, useEffect, useState, useMemo } from 'react';
import { soundService } from '../services/soundService';

interface CaptureData {
  image: string;
  video?: string;
}

interface CameraProps {
  onCapture: (data: CaptureData) => void;
  label?: string;
  isRegistering?: boolean;
  compact?: boolean;
  status?: { type: 'idle' | 'loading' | 'success' | 'error' | 'warning', message: string };
  mode?: 'FACE' | 'THUMB';
}

type LivenessStep = 
  | 'START' | 'CENTER' | 'HEAD_LEFT' | 'HEAD_RIGHT' | 'GESTURE_1' | 'CAPTURING' | 'COMPLETE'
  | 'THUMB_ALIGN' | 'THUMB_SCANNING';

const RANDOM_GESTURES = [
  { id: 'SMILE', label: 'Smile Widely', duration: 2000 },
  { id: 'BLINK', label: 'Blink Your Eyes', duration: 2000 },
  { id: 'NOD', label: 'Nod Gently', duration: 2000 },
  { id: 'BROW', label: 'Raise Eyebrows', duration: 2000 }
];

const Camera: React.FC<CameraProps> = ({ 
  onCapture, 
  label = "Verify Identity", 
  isRegistering = false, 
  compact = false, 
  status,
  mode = 'FACE'
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<LivenessStep>(
    mode === 'THUMB' ? 'THUMB_ALIGN' : (isRegistering ? 'START' : 'CENTER')
  );
  const [progress, setProgress] = useState(0);
  
  const sessionGestures = useMemo(() => {
    const shuffled = [...RANDOM_GESTURES].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, 1);
  }, []);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [mode]);

  // Voice instructions
  useEffect(() => {
    if (!isActive) return;
    
    if (mode === 'THUMB') {
      if (step === 'THUMB_ALIGN') {
        soundService.playThumbPrompt();
      } else if (step === 'THUMB_SCANNING') {
        soundService.playThumbScanning();
      }
    } else if (isRegistering) {
      switch (step) {
        case 'CENTER':
          soundService.playInstruction("Align your face to the center.");
          break;
        case 'HEAD_LEFT':
          soundService.playInstruction("Rotate your head slowly to the left.");
          break;
        case 'HEAD_RIGHT':
          soundService.playInstruction("Rotate your head slowly to the right.");
          break;
        case 'GESTURE_1':
          soundService.playInstruction(`Please ${sessionGestures[0].label}.`);
          break;
        case 'CAPTURING':
          soundService.playInstruction("Capturing. Please hold still.");
          break;
      }
    } else {
      if (step === 'CENTER') {
        soundService.playInstruction("Align your face for verification.");
      }
    }
  }, [step, isRegistering, isActive, sessionGestures, mode]);

  // Liveness Logic
  useEffect(() => {
    if (isActive && step !== 'COMPLETE' && step !== 'CAPTURING') {
      if (mode === 'FACE' && isRegistering) {
        const registrationSteps: LivenessStep[] = ['START', 'CENTER', 'HEAD_LEFT', 'HEAD_RIGHT', 'GESTURE_1'];
        const currentIndex = registrationSteps.indexOf(step);
        
        const next = () => {
          if (currentIndex !== -1 && currentIndex < registrationSteps.length - 1) {
            setStep(registrationSteps[currentIndex + 1]);
          } else if (step === 'GESTURE_1') {
            setStep('CAPTURING');
            setTimeout(() => handleCapture(), 1200);
          }
          setProgress(0);
        };

        const timer = setInterval(() => {
          setProgress((prev) => {
            if (prev >= 100) {
              next();
              return 0;
            }
            const increment = step === 'START' ? 25 : 8;
            return prev + increment;
          });
        }, 100);

        return () => clearInterval(timer);
      } else if (mode === 'THUMB') {
        const thumbSteps: LivenessStep[] = ['THUMB_ALIGN', 'THUMB_SCANNING'];
        const currentIdx = thumbSteps.indexOf(step);
        
        if (currentIdx !== -1) {
          const timer = setInterval(() => {
            setProgress(prev => {
              if (prev >= 100) {
                if (step === 'THUMB_ALIGN') setStep('THUMB_SCANNING');
                else if (step === 'THUMB_SCANNING') {
                  setStep('CAPTURING');
                  setTimeout(() => handleCapture(), 500);
                }
                return 0;
              }
              return prev + (step === 'THUMB_ALIGN' ? 4 : 10);
            });
          }, 100);
          return () => clearInterval(timer);
        }
      }
    }
  }, [step, isRegistering, isActive, mode]);

  const startCamera = async () => {
    try {
      const constraints = {
        video: {
          facingMode: mode === 'THUMB' ? 'environment' : 'user',
          width: { ideal: 1080 },
          height: { ideal: 1080 }
        }
      };
      
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsActive(true);

        const options = { mimeType: 'video/webm;codecs=vp8' };
        if (MediaRecorder.isTypeSupported(options.mimeType)) {
          mediaRecorderRef.current = new MediaRecorder(stream, options);
          mediaRecorderRef.current.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
          };
          mediaRecorderRef.current.start();
        }
      }
    } catch (err) {
      setError("Optic Sensor Offline");
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsActive(false);
  };

  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
  };

  const handleCapture = async () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Face mode is mirrored, Thumb mode (back camera) is not
        if (mode === 'FACE') {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageBase64 = canvas.toDataURL('image/jpeg', 0.95);

        let videoBase64: string | undefined;
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
          await new Promise(resolve => setTimeout(resolve, 300));
          const videoBlob = new Blob(chunksRef.current, { type: 'video/webm' });
          videoBase64 = await blobToBase64(videoBlob);
        }

        onCapture({ image: imageBase64, video: videoBase64 });
        setStep('COMPLETE');
      }
    }
  };

  const getStepText = () => {
    switch(step) {
      case 'START': return "Validating...";
      case 'CENTER': return "Align Face to Center";
      case 'HEAD_LEFT': return "Rotate Slowly Left";
      case 'HEAD_RIGHT': return "Rotate Slowly Right";
      case 'GESTURE_1': return `Perform: ${sessionGestures[0].label}`;
      case 'THUMB_ALIGN': return "Align Thumb with Scanner";
      case 'THUMB_SCANNING': return "Scanning Thumb Pattern";
      case 'CAPTURING': return "Securing Vector";
      case 'COMPLETE': return "Verified";
      default: return "";
    }
  };

  return (
    <div className={`flex flex-col items-center space-y-6 md:space-y-8 w-full ${compact ? 'max-w-[280px] md:max-w-[340px]' : 'max-w-md'}`}>
      <div className={`relative overflow-hidden bg-black w-full aspect-square shadow-[0_0_60px_rgba(99,102,241,0.15)] ring-1 ring-white/10 group rounded-[2.5rem] md:rounded-[3.5rem]`}>
        {!error ? (
          <>
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              className={`w-full h-full object-cover transition-all duration-1000 ${mode === 'FACE' ? 'transform -scale-x-100' : ''} ${step === 'CAPTURING' ? 'brightness-110 saturate-125 scale-105' : 'brightness-75 saturate-110 opacity-70'}`}
            />
            
            {/* HUD OVERLAYS */}
            <div className="absolute inset-0 pointer-events-none p-4 md:p-8 flex flex-col justify-between z-10">
              <div className="flex justify-between items-start opacity-40">
                <div className="space-y-0.5">
                  <p className="text-[6px] font-black uppercase tracking-[0.3em] text-cyan-400">NET.IO</p>
                  <p className="text-[8px] font-mono font-bold text-white">SECURE</p>
                </div>
                <div className="text-right">
                  <p className="text-[6px] font-black uppercase tracking-[0.3em] text-indigo-400">{mode === 'THUMB' ? 'MACRO' : 'FPS'}</p>
                  <p className="text-[8px] font-mono font-bold text-white">60.0</p>
                </div>
              </div>

              <div className="absolute inset-0 flex items-center justify-center">
                 {mode === 'THUMB' ? (
                   <div className="relative w-40 h-40 md:w-48 md:h-48 flex items-center justify-center">
                      <div className="absolute inset-0 border-4 border-dashed border-indigo-500/30 rounded-full animate-spin-slow" />
                      <div className="relative w-32 h-32 md:w-36 md:h-36 opacity-60">
                         <svg viewBox="0 0 24 24" fill="none" className="w-full h-full text-cyan-400 drop-shadow-[0_0_10px_rgba(34,211,238,0.5)]">
                           <path d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3m-4.584 4.013a11.5 11.5 0 005.183-4.113m2.203-1.803a11.517 11.517 0 00.999-5.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                         </svg>
                         <div className="absolute inset-0 bg-gradient-to-b from-transparent via-cyan-400/30 to-transparent h-1 w-full animate-scan-y" />
                      </div>
                   </div>
                 ) : (
                   <div className="relative w-40 h-48 md:w-56 md:h-72">
                      <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-cyan-500/80 rounded-tl-2xl shadow-[-6px_-6px_20px_rgba(34,211,238,0.15)]" />
                      <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-indigo-500/80 rounded-tr-2xl shadow-[6px_-6px_20px_rgba(99,102,241,0.15)]" />
                      <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-indigo-500/80 rounded-bl-2xl shadow-[-6px_6px_20px_rgba(99,102,241,0.15)]" />
                      <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-cyan-500/80 rounded-br-2xl shadow-[6px_6px_20px_rgba(34,211,238,0.15)]" />
                      <div className="absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_15px_#22d3ee] animate-scan-y z-20 opacity-70" />
                   </div>
                 )}
              </div>
            </div>

            {/* INTEGRATED NOTIFICATION OVERLAY */}
            {status && status.type !== 'idle' && (
              <div className="absolute inset-0 z-50 flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300">
                <div className={`glass w-full max-w-[220px] p-5 rounded-3xl border-2 flex flex-col items-center gap-3 shadow-2xl transition-all ${
                  status.type === 'success' ? 'border-emerald-500/40 bg-emerald-500/10' : 
                  status.type === 'error' ? 'border-rose-500/40 bg-rose-500/10' : 
                  status.type === 'warning' ? 'border-amber-500/40 bg-amber-500/10' : 
                  'border-indigo-500/40 bg-indigo-500/10'
                }`}>
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    status.type === 'success' ? 'bg-emerald-500' : 
                    status.type === 'error' ? 'bg-rose-500' : 
                    status.type === 'warning' ? 'bg-amber-500' : 
                    'bg-indigo-500 animate-pulse'
                  }`}>
                    {status.type === 'loading' ? (
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : status.type === 'success' ? (
                      <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                    ) : (
                      <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                    )}
                  </div>
                  <div className="text-center space-y-1">
                    <p className={`font-black text-[7px] uppercase tracking-[0.4em] ${
                      status.type === 'success' ? 'text-emerald-400' : 
                      status.type === 'error' ? 'text-rose-400' : 
                      status.type === 'warning' ? 'text-amber-400' : 
                      'text-indigo-400'
                    }`}>
                      {status.type === 'loading' ? 'PROCESSING' : status.type.toUpperCase()}
                    </p>
                    <p className="text-white font-black text-[11px] leading-tight italic tracking-tight uppercase drop-shadow-md">
                      {status.message}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* PROGRESS OVERLAY */}
            {(isRegistering || mode === 'THUMB') && step !== 'COMPLETE' && !status?.message && (
              <div className="absolute inset-x-0 bottom-4 md:bottom-8 flex justify-center px-4 pointer-events-none z-40">
                <div className="glass w-full px-4 py-3 rounded-2xl border border-white/10 shadow-xl flex flex-col items-center gap-2 animate-in slide-in-from-bottom-8 duration-700">
                  <div className="relative h-8 w-8 flex items-center justify-center">
                    <svg className="h-full w-full transform -rotate-90">
                      <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2.5" fill="transparent" className="text-white/[0.05]" />
                      <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2.5" fill="transparent" 
                              strokeDasharray={88} strokeDashoffset={88 - (88 * progress) / 100}
                              className="text-cyan-400 transition-all duration-300 ease-out" strokeLinecap="round" />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                       <div className="w-1 h-1 bg-cyan-400 rounded-full animate-ping shadow-[0_0_8px_#22d3ee]" />
                    </div>
                  </div>
                  <div className="text-center">
                    <p className="text-xs text-white font-black tracking-tight italic uppercase drop-shadow-md leading-tight">{getStepText()}</p>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-rose-500 p-8 text-center space-y-4">
            <div className="w-12 h-12 bg-rose-500/15 rounded-full flex items-center justify-center mb-1 border border-rose-500/20 shadow-md">
              <svg className="h-6 w-6 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <p className="font-black uppercase tracking-[0.2em] text-[10px] italic">{error}</p>
          </div>
        )}
      </div>
      
      {!isRegistering && mode !== 'THUMB' && (
        <button
          onClick={handleCapture}
          disabled={!isActive || step === 'COMPLETE' || (status?.type === 'loading')}
          className="w-full py-5 bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white rounded-full font-black text-[9px] md:text-[10px] uppercase tracking-[0.4em] shadow-lg transition-all active:scale-[0.96] disabled:opacity-20 flex items-center justify-center gap-4 group border border-white/10 relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-white/10 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 pointer-events-none" />
          {status?.type === 'loading' ? 'SCANNING...' : step === 'COMPLETE' ? (
            <>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              MARK COMPLETE
            </>
          ) : (
            <>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
              {label}
            </>
          )}
        </button>
      )}

      <style>{`
        @keyframes scan-y {
          0% { top: 10%; opacity: 0; }
          15% { opacity: 0.8; }
          85% { opacity: 0.8; }
          100% { top: 90%; opacity: 0; }
        }
        .animate-scan-y {
          animation: scan-y 3s ease-in-out infinite;
        }
      `}</style>
      
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

export default Camera;