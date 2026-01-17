export interface User {
  id: string;
  employeeId: string;
  name: string;
  role: string;
  photo: string; // Base64 string
  thumbPhoto?: string; // Base64 thumb enrollment
  descriptor?: number[]; // 128-float vector for local matching
  registeredAt: number;
  isApproved: boolean; // For admin approval workflow
  registrationStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  biometricCredentialId?: string; // WebAuthn Credential ID
  biometricPublicKey?: string;   // WebAuthn Public Key
}

export type AttendanceType = 'CHECK_IN' | 'CHECK_OUT';

export interface AppPolicy {
  enforceShiftDuration: boolean;
  requiredHours: number;
  dailyBypassSecret: string;
  admin2FASecret: string;
}

export interface AttendanceRecord {
  id: string;
  userId: string;
  userName: string;
  timestamp: number;
  confidence: number;
  type: AttendanceType;
  location?: {
    latitude: number;
    longitude: number;
  };
  earlyCheckoutApproved?: boolean;
  overrideCodeUsed?: string;
}

export interface RecognitionResult {
  recognized: boolean;
  name: string;
  confidence: number;
  wearingMask: boolean;
  message?: string;
  descriptor?: number[];
}

export enum AppView {
  TERMINAL = 'TERMINAL',
  ADMIN_PORTAL = 'ADMIN_PORTAL'
}