
export const biometricService = {
  isSupported: (): boolean => {
    // WebAuthn requires a secure context (HTTPS or localhost)
    if (typeof window === 'undefined') return false;
    
    if (!window.isSecureContext) {
      console.warn("WebAuthn requires a Secure Context (HTTPS).");
      // Note: In some iframe environments, isSecureContext might be false despite HTTPS.
    }
    
    return !!(window.PublicKeyCredential && window.navigator.credentials);
  },

  // Helper to convert ArrayBuffer to Base64
  bufferToBase64: (buffer: ArrayBuffer): string => {
    return btoa(String.fromCharCode(...new Uint8Array(buffer)));
  },

  // Helper to convert Base64 to Uint8Array
  base64ToBuffer: (base64: string): Uint8Array => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  },

  getRpId: (): string => {
    // rpId must be a valid domain string or localhost. 
    // In sandboxed frames, hostname might be empty or "null".
    const host = window.location.hostname;
    if (!host || host === 'null' || host === '127.0.0.1') {
      return 'localhost';
    }
    return host;
  },

  async register(userName: string): Promise<{ credentialId: string; publicKey: string } | null> {
    if (!this.isSupported()) return null;
    
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userId = crypto.getRandomValues(new Uint8Array(16));
      const rpId = this.getRpId();

      const options: PublicKeyCredentialCreationOptions = {
        challenge,
        rp: { name: "VisionCheck AI", id: rpId },
        user: {
          id: userId,
          name: userName,
          displayName: userName,
        },
        pubKeyCredParams: [
          { alg: -7, type: "public-key" }, // ES256
          { alg: -257, type: "public-key" } // RS256
        ],
        timeout: 60000,
        attestation: "none",
        authenticatorSelection: {
          userVerification: "required",
          residentKey: "required",
          requireResidentKey: true
        }
      };

      const credential = (await navigator.credentials.create({ publicKey: options })) as PublicKeyCredential;
      if (!credential) return null;

      return {
        credentialId: this.bufferToBase64(credential.rawId),
        publicKey: "LOCAL_DEVICE_KEY" 
      };
    } catch (err: any) {
      this.handleError(err, "Registration");
      return null;
    }
  },

  async authenticate(): Promise<string | null> {
    if (!this.isSupported()) return null;

    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const rpId = this.getRpId();
      
      const options: PublicKeyCredentialRequestOptions = {
        challenge,
        rpId: rpId,
        userVerification: "required",
        timeout: 60000,
      };

      const assertion = (await navigator.credentials.get({ publicKey: options })) as PublicKeyCredential;
      if (!assertion) return null;

      return this.bufferToBase64(assertion.rawId);
    } catch (err: any) {
      this.handleError(err, "Authentication");
      return null;
    }
  },

  handleError(err: any, context: string) {
    const isPermissionError = err.name === 'NotAllowedError' && err.message?.toLowerCase().includes('permissions policy');
    const isDismissed = err.name === 'NotAllowedError' && (err.message?.toLowerCase().includes('dismissed') || err.message?.toLowerCase().includes('cancelled') || err.message?.toLowerCase().includes('denied'));
    const isSecurityError = err.name === 'SecurityError';

    if (isPermissionError || isSecurityError) {
      console.error(`WebAuthn ${context} blocked by Permissions Policy or Security restriction.`);
      alert(`Security restriction: Biometrics are blocked in this environment. Please click the "Open in New Tab" or "Share" button at the top right to open the application directly in your browser.`);
    } else if (isDismissed) {
      console.warn(`WebAuthn ${context} was dismissed by the user or browser.`);
      // No alert needed for simple dismissal usually, but we log it.
    } else {
      console.error(`WebAuthn ${context} Error:`, err);
    }
  }
};
