
import React, { useRef, useEffect, useState } from 'react';

interface CameraProps {
  onCapture: (image: string) => void;
  label?: string;
  isRegistering?: boolean;
}

type LivenessStep = 'START' | 'UP' | 'DOWN' | 'RIGHT' | 'LEFT' | 'CENTER' | 'CAPTURING' | 'COMPLETE';

const Camera: React.FC<CameraProps> = ({ onCapture, label = "Capture", isRegistering = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<LivenessStep>(isRegistering ? 'START' : 'CENTER');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (isRegistering && isActive && step !== 'COMPLETE' && step !== 'CAPTURING') {
      const steps: LivenessStep[] = ['START', 'UP', 'DOWN', 'RIGHT', 'LEFT', 'CENTER'];
      const currentIndex = steps.indexOf(step);
      
      if (currentIndex < steps.length - 1) {
        const timer = setInterval(() => {
          setProgress((prev) => {
            if (prev >= 100) {
              setStep(steps[currentIndex + 1]);
              return 0;
            }
            return prev + 5; // Controls speed of sequence
          });
        }, 100);
        return () => clearInterval(timer);
      } else if (step === 'CENTER') {
        setStep('CAPTURING');
        setTimeout(() => handleCapture(), 1000);
      }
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
      }
    } catch (err) {
      setError("Unable to access camera. Please check permissions.");
      console.error(err);
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(track => track.stop());
    }
    setIsActive(false);
  };

  const handleCapture = () => {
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        onCapture(dataUrl);
        setStep('COMPLETE');
      }
    }
  };

  const getStepText = () => {
    switch(step) {
      case 'START': return "Initializing Liveness Check...";
      case 'UP': return "Tilt Head UP";
      case 'DOWN': return "Tilt Head DOWN";
      case 'RIGHT': return "Look to the RIGHT";
      case 'LEFT': return "Look to the LEFT";
      case 'CENTER': return "Look CENTER (Ready)";
      case 'CAPTURING': return "Biometric Capturing...";
      case 'COMPLETE': return "Data Acquired";
      default: return "";
    }
  };

  return (
    <div className="flex flex-col items-center space-y-4 w-full">
      <div 
        ref={containerRef}
        className="relative overflow-hidden rounded-[2rem] bg-slate-900 w-full max-w-md aspect-video shadow-2xl ring-4 ring-slate-100 group"
      >
        {!error ? (
          <>
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              className={`w-full h-full object-cover transform -scale-x-100 transition-all duration-700 ${step === 'CAPTURING' ? 'brightness-125 scale-105' : ''}`}
            />
            
            {isRegistering && step !== 'COMPLETE' && (
              <div className="absolute inset-0 flex flex-col items-center justify-between p-6 pointer-events-none">
                {/* Progress Ring */}
                <div className="mt-4 relative h-16 w-16">
                  <svg className="h-full w-full transform -rotate-90">
                    <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="4" fill="transparent" className="text-white/10" />
                    <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="4" fill="transparent" 
                            strokeDasharray={175} strokeDashoffset={175 - (175 * progress) / 100}
                            className="text-indigo-400 transition-all duration-100" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className={`h-2 w-2 rounded-full bg-indigo-400 ${step !== 'START' ? 'animate-ping' : ''}`} />
                  </div>
                </div>

                {/* Instructions */}
                <div className="mb-4 bg-black/60 backdrop-blur-xl px-6 py-3 rounded-2xl border border-white/10 shadow-2xl flex flex-col items-center gap-1">
                  <p className="text-[10px] text-indigo-300 font-black uppercase tracking-[0.2em]">{getStepText()}</p>
                  <div className="flex gap-1">
                    {['UP', 'DOWN', 'RIGHT', 'LEFT', 'CENTER'].map((s) => (
                      <div key={s} className={`h-1 w-4 rounded-full transition-all duration-500 ${step === s ? 'bg-indigo-400 w-8' : 'bg-white/20'}`} />
                    ))}
                  </div>
                </div>

                {/* Pose Indicators */}
                {step === 'UP' && <div className="absolute top-10 animate-bounce text-indigo-400"><svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 15l7-7 7 7" /></svg></div>}
                {step === 'DOWN' && <div className="absolute bottom-10 animate-bounce text-indigo-400"><svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" /></svg></div>}
                {step === 'RIGHT' && <div className="absolute right-10 animate-bounce text-indigo-400"><svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" /></svg></div>}
                {step === 'LEFT' && <div className="absolute left-10 animate-bounce text-indigo-400"><svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M15 19l-7-7 7-7" /></svg></div>}
              </div>
            )}
            
            {step === 'CAPTURING' && (
              <div className="absolute inset-0 bg-white/20 backdrop-blur-[2px] animate-pulse flex items-center justify-center">
                <div className="text-white font-black text-2xl tracking-tighter italic">PROCESSING BIOMETRICS</div>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 p-8 text-center space-y-4">
            <p className="font-bold">{error}</p>
          </div>
        )}

        <div className="absolute top-4 left-4 flex items-center gap-2 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10">
           <span className="flex h-2 w-2 relative">
             <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
             <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
           </span>
           <span className="text-[9px] text-white font-black uppercase tracking-widest">Active Link</span>
        </div>
      </div>
      
      {!isRegistering && (
        <button
          onClick={handleCapture}
          disabled={!isActive}
          className="w-full max-w-md py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-black text-lg shadow-xl shadow-indigo-100 transition-all active:scale-[0.98] disabled:opacity-20 flex items-center justify-center gap-3 group"
        >
          {label}
        </button>
      )}

      <style>{`
        @keyframes scan {
          0% { top: 0%; }
          50% { top: 100%; }
          100% { top: 0%; }
        }
      `}</style>
      
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

export default Camera;
