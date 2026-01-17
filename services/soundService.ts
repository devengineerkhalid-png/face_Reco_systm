/**
 * Provides human voice feedback using SpeechSynthesis
 */
class SoundService {
  private voice: SpeechSynthesisVoice | null = null;
  private synth: SpeechSynthesis = window.speechSynthesis;

  constructor() {
    this.initVoice();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this.initVoice();
    }
  }

  private initVoice() {
    const voices = this.synth.getVoices();
    // Prefer a premium sounding female or natural voice if available
    this.voice = voices.find(v => v.name.includes('Google') || v.name.includes('Natural') || v.lang.startsWith('en')) || voices[0];
  }

  private speak(text: string, rate: number = 1.0) {
    // Cancel any ongoing speech to prevent queuing lag
    this.synth.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    if (this.voice) {
      utterance.voice = this.voice;
    }
    utterance.rate = rate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    this.synth.speak(utterance);
  }

  playInstruction(text: string) {
    this.speak(text, 1.1);
  }

  playThumbPrompt() {
    this.speak("Please place your thumb in front of the back camera and align it with the scanner overlay.");
  }

  playThumbScanning() {
    this.speak("Scanning thumb identity. Please hold steady.");
  }

  playThumbVerified() {
    this.speak("Thumb identity verified. Thank you.");
  }

  playSuccess() {
    this.speak("Verified. Thank you.");
  }

  playError() {
    this.speak("Access Denied. Please try again.");
  }

  playWarning() {
    this.speak("Attention required.");
  }

  playAlreadyCheckedIn() {
    this.speak("You are already checked in for today.");
  }

  playShiftIncomplete() {
    this.speak("Shift not completed. Minimum eight hours required. Please contact administration.");
  }

  playAlreadyRegistered() {
    this.speak("This face is already registered in the system.");
  }

  playFinalized(name: string) {
    this.speak(`Thank you, ${name}. Record finalized.`);
  }

  playWelcome() {
    this.speak("Welcome to Vision Check.");
  }

  playEnrollment() {
    this.speak("Identity extraction complete. Please enter your details.");
  }
}

export const soundService = new SoundService();