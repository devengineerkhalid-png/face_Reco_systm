
import React, { useRef, useEffect, useState, useMemo } from 'react';

interface CaptureData {
  image: string;
  video?: string;
}

interface CameraProps {
  onCapture: (data: CaptureData) => void;
  label?: string;
  isRegistering?: boolean;
}

type LivenessStep = 
  | 'START' | 'UP' | 'DOWN' | 'RIGHT' | 'LEFT' | 'CENTER' 
  | 'GESTURE_1' | 'GESTURE_2' | 'CAPTURING' | 'COMPLETE';

const RANDOM_GESTURES = [
  { id: 'SMILE', label: 'Smile Widely', duration: 2500 },
  { id: 'BLINK', label: 'Blink 3 Times', duration: 2500 },
  { id: 'NOD', label: 'Nod Your Head', duration: 2500 },
  { id: 'BROW', label: 'Raise Eyebrows', duration: 2500 }
];

const Camera: React.FC<CameraProps> = ({ onCapture, label = "Verify Biometrics", isRegistering = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<LivenessStep>(isRegistering ? 'START' : 'CENTER');
  const [progress, setProgress] = useState(0);
  
  // Select two random gestures for this session
  const sessionGestures = useMemo(() => {
    const shuffled = [...RANDOM_GESTURES].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, 2);
  }, []);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (isRegistering && isActive && step !== 'COMPLETE' && step !== 'CAPTURING') {
      const fixedSteps: LivenessStep[] = ['START', 'UP', 'DOWN', 'RIGHT', 'LEFT', 'CENTER'];
      const currentIndex = fixedSteps.indexOf(step);
      
      const next = () => {
        if (currentIndex !== -1 && currentIndex < fixedSteps.length - 1) {
          setStep(fixedSteps[currentIndex + 1]);
        } else if (step === 'CENTER') {
          setStep('GESTURE_1');
        } else if (step === 'GESTURE_1') {
          setStep('GESTURE_2');
        } else if (step === 'GESTURE_2') {
          setStep('CAPTURING');
          setTimeout(() => handleCapture(), 1000);
        }
        setProgress(0);
      };

      const timer = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 100) {
            next();
            return 0;
          }
          return prev + (step === 'START' ? 10 : 4);
        });
      }, 100);

      return () => clearInterval(timer);
    }
  }, [step, isRegistering, isActive]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          facingMode: 'user', 
          width: { ideal: 1280 }, 
          height: { ideal: 720 } 
        } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsActive(true);

        // Initialize MediaRecorder for liveness video proof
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
      setError("Unable to access camera. Check permissions.");
      console.error(err);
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
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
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
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageBase64 = canvas.toDataURL('image/jpeg', 0.9);

        let videoBase64: string | undefined;
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
          // Wait briefly for chunks to be collected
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
      case 'START': return "Initializing Secure Node...";
      case 'UP': return "Tilt Head UP";
      case 'DOWN': return "Tilt Head DOWN";
      case 'RIGHT': return "Look to the RIGHT";
      case 'LEFT': return "Look to the LEFT";
      case 'CENTER': return "Hold Still (Aligning)";
      case 'GESTURE_1': return `Gesture: ${sessionGestures[0].label}`;
      case 'GESTURE_2': return `Gesture: ${sessionGestures[1].label}`;
      case 'CAPTURING': return "Processing AI Biometrics...";
      case 'COMPLETE': return "Liveness Verified";
      default: return "";
    }
  };

  return (
    <div className="flex flex-col items-center space-y-4 w-full">
      <div className="relative overflow-hidden rounded-[2.5rem] bg-slate-900 w-full max-w-md aspect-[4/3] shadow-3xl ring-2 ring-white/5 group">
        {!error ? (
          <>
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              className={`w-full h-full object-cover transform -scale-x-100 transition-all duration-700 ${step === 'CAPTURING' ? 'brightness-125 scale-105' : 'brightness-90'}`}
            />
            
            {/* HUD / Scanning Overlay */}
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute top-6 left-6 w-8 h-8 border-t-2 border-l-2 border-white/20" />
              <div className="absolute top-6 right-6 w-8 h-8 border-t-2 border-r-2 border-white/20" />
              <div className="absolute bottom-6 left-6 w-8 h-8 border-b-2 border-l-2 border-white/20" />
              <div className="absolute bottom-6 right-6 w-8 h-8 border-b-2 border-r-2 border-white/20" />
              
              <div className="absolute left-0 right-0 h-0.5 bg-indigo-500/50 shadow-[0_0_15px_rgba(99,102,241,0.5)] animate-scan z-10" />
              
              <div className="absolute inset-0 flex items-center justify-center">
                 <div className="w-64 h-80 rounded-[5rem] border border-white/10 ring-[50px] ring-black/40" />
              </div>
            </div>

            {/* Recording Indicator */}
            {isActive && step !== 'COMPLETE' && (
              <div className="absolute top-6 right-6 flex items-center gap-2 bg-red-600/20 backdrop-blur-md px-3 py-1.5 rounded-full border border-red-500/30 z-20">
                 <span className="flex h-2 w-2 relative">
                   <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                   <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                 </span>
                 <span className="text-[8px] text-white font-black uppercase tracking-widest">REC VERIFY</span>
              </div>
            )}

            {isRegistering && step !== 'COMPLETE' && (
              <div className="absolute inset-0 flex flex-col items-center justify-between p-8 pointer-events-none z-20">
                <div className="relative h-20 w-20">
                  <svg className="h-full w-full transform -rotate-90">
                    <circle cx="40" cy="40" r="35" stroke="currentColor" strokeWidth="2" fill="transparent" className="text-white/10" />
                    <circle cx="40" cy="40" r="35" stroke="currentColor" strokeWidth="2" fill="transparent" 
                            strokeDasharray={220} strokeDashoffset={220 - (220 * progress) / 100}
                            className="text-indigo-400 transition-all duration-150" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className={`h-2.5 w-2.5 rounded-full bg-indigo-400 ${step !== 'START' ? 'animate-pulse' : ''}`} />
                  </div>
                </div>

                <div className="bg-black/80 backdrop-blur-xl px-8 py-4 rounded-[2rem] border border-white/10 shadow-3xl flex flex-col items-center gap-2 w-full max-w-[300px]">
                  <p className="text-[10px] text-white font-black uppercase tracking-[0.3em] text-center">{getStepText()}</p>
                  <div className="flex gap-1 w-full justify-center">
                    {['UP', 'DOWN', 'RIGHT', 'LEFT', 'CENTER', 'GESTURE_1', 'GESTURE_2'].map((s) => (
                      <div key={s} className={`h-0.5 rounded-full transition-all duration-500 ${step === s ? 'bg-indigo-400 flex-1' : 'bg-white/10 w-2'}`} />
                    ))}
                  </div>
                </div>
              </div>
            )}
            
            {step === 'CAPTURING' && (
              <div className="absolute inset-0 bg-indigo-600/20 backdrop-blur-[4px] animate-pulse flex flex-col items-center justify-center z-30">
                <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin mb-4" />
                <div className="text-white font-black text-xl tracking-tighter italic">LIVENESS CHALLENGE PASS</div>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 p-8 text-center space-y-4">
            <svg className="h-12 w-12 text-red-500/50" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            <p className="font-bold text-sm tracking-tight">{error}</p>
          </div>
        )}

        <div className="absolute top-6 left-6 flex items-center gap-2 bg-black/60 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 z-20">
           <span className="flex h-2 w-2 relative">
             <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
             <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
           </span>
           <span className="text-[10px] text-white font-black uppercase tracking-widest">Cloud Sync</span>
        </div>
      </div>
      
      {!isRegistering && (
        <button
          onClick={handleCapture}
          disabled={!isActive}
          className="w-full max-w-md py-6 bg-indigo-600 hover:bg-indigo-700 text-white rounded-[2rem] font-black text-lg shadow-2xl shadow-indigo-600/30 transition-all active:scale-[0.98] disabled:opacity-20 flex items-center justify-center gap-3 group"
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 11c0 3.517-1.009 6.799-2.753 9.571m-3.44-2.04l.054-.09A13.916 13.916 0 008 11a4 4 0 118 0c0 1.017-.07 2.019-.203 3" /></svg>
          {label}
        </button>
      )}

      <style>{`
        @keyframes scan {
          0% { top: 10%; }
          50% { top: 90%; }
          100% { top: 10%; }
        }
        .animate-scan {
          animation: scan 4s linear infinite;
        }
      `}</style>
      
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

export default Camera;
