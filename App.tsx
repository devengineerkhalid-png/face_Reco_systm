
import React, { useState, useEffect } from 'react';
import EmployeeTerminal from './EmployeeTerminal';
import AdminDashboard from './AdminDashboard';
import { AppView } from './types';
import { LocationIcon, SecurityIcon, TimeIcon, FaceIcon, CheckIcon } from './components/Icons';

// The hidden path to access the admin dashboard.
const SECRET_ADMIN_PATH = '/gatekeeper';

const LandingPage: React.FC<{ onEnterTerminal: () => void }> = ({ onEnterTerminal }) => {
  return (
    <div className="min-h-screen bg-[#020617] text-white overflow-hidden">
      {/* Background Effects */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-indigo-600/20 blur-[120px] rounded-full animate-pulse-slow" />
        <div className="absolute bottom-0 left-0 w-[600px] h-[600px] bg-emerald-600/20 blur-[120px] rounded-full animate-pulse-slow" />
        <div className="absolute top-1/2 left-1/2 w-[400px] h-[400px] bg-cyan-600/10 blur-[100px] rounded-full" />
      </div>

      {/* Navigation Header */}
      <nav className="relative z-20 flex items-center justify-between px-8 py-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-cyan-400 rounded-xl flex items-center justify-center">
            <FaceIcon size="md" className="text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-black italic tracking-tighter">Vision<span className="text-cyan-400">Check</span></h1>
            <p className="text-[8px] font-black uppercase tracking-[0.3em] text-slate-500">Enterprise Suite</p>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <a href="#features" className="text-sm font-bold text-slate-400 hover:text-white transition-colors">Features</a>
          <a href="#security" className="text-sm font-bold text-slate-400 hover:text-white transition-colors">Security</a>
          <a href="#about" className="text-sm font-bold text-slate-400 hover:text-white transition-colors">About</a>
        </div>
      </nav>

      {/* Hero Section */}
      <div className="relative z-10 max-w-7xl mx-auto px-8 py-20 space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          {/* Left Content */}
          <div className="space-y-8">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 bg-white/[0.05] backdrop-blur-xl px-4 py-2 rounded-full border border-white/10">
                <div className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </div>
                <span className="text-[9px] font-black uppercase tracking-[0.3em] text-emerald-400">System Online</span>
              </div>
              
              <div className="space-y-2">
                <h2 className="text-6xl lg:text-8xl font-black italic leading-[1] tracking-tighter text-white drop-shadow-lg">
                  Next-Gen
                </h2>
                <div className="relative">
                  <div className="absolute inset-0 bg-gradient-to-r from-indigo-600 via-cyan-400 to-emerald-400 blur-2xl opacity-50 animate-pulse rounded-lg" />
                  <h2 className="relative text-6xl lg:text-8xl font-black italic leading-[1] tracking-tighter bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                    Biometric Intelligence
                  </h2>
                </div>
              </div>
              
              <p className="text-lg text-slate-300 font-medium leading-relaxed max-w-xl">
                Enterprise-grade facial recognition and attendance management powered by advanced neural networks. Secure, accurate, and scalable.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <button onClick={onEnterTerminal} className="group relative px-8 py-5 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-2xl font-black text-sm uppercase tracking-widest overflow-hidden shadow-2xl shadow-indigo-600/50 hover:shadow-indigo-600/80 transition-all hover:scale-[1.02] active:scale-[0.98]">
                <div className="absolute inset-0 bg-gradient-to-r from-white/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="relative flex items-center gap-2">
                  <span>Enter Terminal</span>
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" /></svg>
                </div>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-6 pt-8 border-t border-white/10">
              <div>
                <p className="text-3xl font-black text-white">99.8%</p>
                <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold mt-1">Accuracy Rate</p>
              </div>
              <div>
                <p className="text-3xl font-black text-white">50K+</p>
                <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold mt-1">Active Users</p>
              </div>
              <div>
                <p className="text-3xl font-black text-white">24/7</p>
                <p className="text-[9px] text-slate-400 uppercase tracking-widest font-bold mt-1">Support</p>
              </div>
            </div>
          </div>

          {/* Right Illustration */}
          <div className="relative h-[500px] hidden lg:flex items-center justify-center">
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/20 via-transparent to-emerald-500/20 rounded-3xl blur-2xl" />
            <div className="relative space-y-8 w-full max-w-sm">
              {/* Floating Cards */}
              <div className="glass p-6 rounded-2xl border border-white/10 backdrop-blur-xl space-y-4 animate-float">
                <div className="flex items-center gap-3">
                  <FaceIcon size="lg" className="text-cyan-400" />
                  <div>
                    <p className="font-black text-white text-sm">Neural Recognition</p>
                    <p className="text-[9px] text-slate-400">128-D Vector</p>
                  </div>
                </div>
              </div>

              <div className="ml-12 glass p-6 rounded-2xl border border-white/10 backdrop-blur-xl space-y-4 animate-float" style={{ animationDelay: '0.5s' }}>
                <div className="flex items-center gap-3">
                  <LocationIcon size="lg" className="text-emerald-400" />
                  <div>
                    <p className="font-black text-white text-sm">Geolocation</p>
                    <p className="text-[9px] text-slate-400">GPS Verified</p>
                  </div>
                </div>
              </div>

              <div className="glass p-6 rounded-2xl border border-white/10 backdrop-blur-xl space-y-4 animate-float" style={{ animationDelay: '1s' }}>
                <div className="flex items-center gap-3">
                  <TimeIcon size="lg" className="text-amber-400" />
                  <div>
                    <p className="font-black text-white text-sm">Shift Tracking</p>
                    <p className="text-[9px] text-slate-400">Real-time</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Features Section */}
      <div id="features" className="relative z-10 max-w-7xl mx-auto px-8 py-24 space-y-16">
        <div className="text-center space-y-4">
          <p className="text-[10px] font-black uppercase tracking-[0.4em] text-emerald-400">Core Capabilities</p>
          <h3 className="text-4xl lg:text-5xl font-black italic tracking-tighter">Enterprise Features</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            { icon: FaceIcon, title: 'Advanced Biometrics', desc: 'State-of-the-art facial recognition with liveness detection' },
            { icon: SecurityIcon, title: 'PIN Security', desc: 'Auto-rotating PIN codes for shift overrides and access control' },
            { icon: LocationIcon, title: 'Geofencing', desc: 'GPS-based location verification for office security' },
            { icon: TimeIcon, title: 'Shift Enforcement', desc: 'Configurable shift duration tracking (4-12 hours)' },
            { icon: CheckIcon, title: 'Audit Trail', desc: 'Complete attendance logs with confidence metrics' },
            { icon: SecurityIcon, title: '2FA Authentication', desc: 'Two-factor admin authentication every 5 minutes' }
          ].map((feature, i) => (
            <div key={i} className="group p-8 bg-white/[0.03] border border-white/10 rounded-2xl hover:border-indigo-500/50 transition-all hover:bg-white/[0.06] backdrop-blur-xl">
              <div className="mb-4">
                <feature.icon size="lg" className="text-indigo-400 group-hover:text-cyan-400 transition-colors" />
              </div>
              <h4 className="font-black text-white text-lg mb-2">{feature.title}</h4>
              <p className="text-[9px] text-slate-400 leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Security Section */}
      <div id="security" className="relative z-10 max-w-7xl mx-auto px-8 py-24">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <div className="space-y-8">
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-[0.4em] text-rose-400">Enterprise Security</p>
              <h3 className="text-4xl font-black italic tracking-tighter">Bank-Grade Protection</h3>
              <p className="text-slate-300 leading-relaxed">Multi-layered security architecture protecting sensitive biometric and attendance data with encryption and audit trails.</p>
            </div>

            <div className="space-y-4">
              {[
                'End-to-end encryption for biometric data',
                'Real-time threat detection and logging',
                'Compliance with international standards',
                'Automatic session management',
                'Role-based access control'
              ].map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <CheckIcon size="md" className="text-emerald-400 flex-shrink-0" />
                  <span className="text-slate-300 font-medium">{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {[
              { title: 'Biometric', value: 'Encrypted', color: 'from-indigo-500 to-blue-500' },
              { title: 'Network', value: 'Secured', color: 'from-cyan-500 to-blue-500' },
              { title: 'Access', value: 'Verified', color: 'from-emerald-500 to-cyan-500' },
              { title: 'Audit', value: 'Complete', color: 'from-amber-500 to-orange-500' }
            ].map((item, i) => (
              <div key={i} className={`p-6 bg-gradient-to-br ${item.color} rounded-2xl space-y-2`}>
                <p className="text-white/80 text-[10px] font-bold uppercase tracking-widest">{item.title}</p>
                <p className="text-white text-2xl font-black">{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div id="about" className="relative z-10 max-w-7xl mx-auto px-8 py-16 border-t border-white/10 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
          <div className="space-y-4">
            <h4 className="font-black text-white text-lg">VisionCheck</h4>
            <p className="text-[9px] text-slate-400 leading-relaxed">Enterprise-grade biometric intelligence platform for modern workforces.</p>
          </div>
          <div className="space-y-3">
            <p className="font-black text-white text-sm">Product</p>
            <ul className="space-y-2 text-[9px] text-slate-400">
              <li><a href="#" className="hover:text-white transition-colors">Features</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Security</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Pricing</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Documentation</a></li>
            </ul>
          </div>
          <div className="space-y-3">
            <p className="font-black text-white text-sm">Company</p>
            <ul className="space-y-2 text-[9px] text-slate-400">
              <li><a href="#" className="hover:text-white transition-colors">About Us</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Contact</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Privacy</a></li>
              <li><a href="#" className="hover:text-white transition-colors">Terms</a></li>
            </ul>
          </div>
        </div>
        
        <div className="pt-8 border-t border-white/10 flex items-center justify-between">
          <p className="text-[9px] text-slate-500">© 2026 VisionCheck. All rights reserved.</p>
          <p className="text-[9px] text-slate-500">Enterprise Suite v2.0</p>
        </div>
      </div>
    </div>
  );
};

const App: React.FC = () => {
  const [view, setView] = useState<AppView>(AppView.TERMINAL);
  const [showLanding, setShowLanding] = useState(true);

  useEffect(() => {
    const handleRoute = () => {
      const path = window.location.pathname;
      if (path === SECRET_ADMIN_PATH) {
        setView(AppView.ADMIN_PORTAL);
        setShowLanding(false);
      } else if (path === '/') {
        setShowLanding(true);
      } else {
        setView(AppView.TERMINAL);
        setShowLanding(false);
      }
    };

    // Listen for manual URL changes
    const originalPushState = window.history.pushState;
    window.history.pushState = function(...args) {
      originalPushState.apply(window.history, args);
      handleRoute();
    };

    // Secret Keyboard Shortcut: Ctrl + Shift + A to go to Admin
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'A') {
        const nextPath = window.location.pathname === SECRET_ADMIN_PATH ? '/' : SECRET_ADMIN_PATH;
        window.history.pushState({}, '', nextPath);
      }
    };

    handleRoute();
    window.addEventListener('popstate', handleRoute);
    window.addEventListener('keydown', handleKeyDown);
    
    return () => {
      window.removeEventListener('popstate', handleRoute);
      window.removeEventListener('keydown', handleKeyDown);
      window.history.pushState = originalPushState;
    };
  }, []);

  const navigateToTerminal = () => {
    window.history.pushState({}, '', '/');
    setShowLanding(true);
  };

  const enterTerminal = () => {
    window.history.pushState({}, '', '/terminal');
    setShowLanding(false);
    setView(AppView.TERMINAL);
  };

  return (
    <div className="min-h-screen selection:bg-indigo-500/30">
      {showLanding ? (
        <LandingPage onEnterTerminal={enterTerminal} />
      ) : view === AppView.TERMINAL ? (
        <EmployeeTerminal />
      ) : (
        <AdminDashboard />
      )}
      
      {(view === AppView.ADMIN_PORTAL || (!showLanding && view === AppView.TERMINAL)) && (
        <button 
          onClick={navigateToTerminal}
          className="fixed bottom-6 right-6 px-6 py-3 bg-slate-900 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-2xl border border-white/10 z-50 flex items-center gap-2"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
          Home
        </button>
      )}
    </div>
  );
};

export default App;
