
export interface User {
  id: string;
  employeeId: string;
  name: string;
  role: string;
  photo: string; // Base64 string
  registeredAt: number;
}

export type AttendanceType = 'CHECK_IN' | 'CHECK_OUT';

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
}

export interface RecognitionResult {
  recognized: boolean;
  name: string;
  confidence: number;
  wearingMask: boolean;
  message?: string;
}

export enum AppView {
  TERMINAL = 'TERMINAL',
  ADMIN_PORTAL = 'ADMIN_PORTAL'
}
