
import { User, AttendanceRecord, AppPolicy } from "../types";

const DESCRIPTOR_DELIMITER = "|#|";
const POLICY_RECORD_ID = "__SYSTEM_POLICY__";

const getEnv = (key: string, defaultValue: string = ''): string => {
  if (typeof (window as any).process === 'undefined' || !(window as any).process.env) return defaultValue;
  
  const value = 
    (window as any).process.env[key] || 
    (window as any).process.env[`NEXT_PUBLIC_${key}`] ||
    (window as any).process.env[`${key.replace('ANON_KEY', 'PUBLISHABLE_KEY')}`] ||
    (window as any).process.env[`NEXT_PUBLIC_${key.replace('ANON_KEY', 'PUBLISHABLE_KEY')}`];
    
  if (!value || value === 'undefined' || value === 'null') return defaultValue;
  return value;
};

const SUPABASE_URL = getEnv('SUPABASE_URL', 'https://rdxprqbpmqfoiewvizbq.supabase.co');
const SUPABASE_ANON_KEY = getEnv('SUPABASE_ANON_KEY', 'sb_publishable_JktQyKPJ-xJw3rC-qz5szQ_2mhLizSX');

const request = async (table: string, method: string = 'GET', body?: any, query: string = '') => {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return { error: 'missing-config', details: { message: 'Supabase URL or Key is missing' } };
  }

  const baseUrl = SUPABASE_URL.endsWith('/') ? SUPABASE_URL.slice(0, -1) : SUPABASE_URL;
  const endpoint = `${baseUrl}/rest/v1/${table}${query}`;

  try {
    const response = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': (method === 'POST' || method === 'PATCH') ? 'return=representation' : ''
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ message: `HTTP Error ${response.status}` }));
      return { error: 'supabase-error', details: err };
    }

    const text = await response.text();
    return text ? JSON.parse(text) : {};
  } catch (error) {
    return { error: 'network-failure', details: { message: 'Connection to database failed' } };
  }
};

const unpackUser = (user: any): User => {
  if (user.photo && user.photo.includes(DESCRIPTOR_DELIMITER)) {
    const [photo, descriptorStr] = user.photo.split(DESCRIPTOR_DELIMITER);
    try {
      return { ...user, photo, descriptor: JSON.parse(descriptorStr) };
    } catch (e) {
      console.warn("Failed to unpack descriptor for user", user.id);
    }
  }
  return user as User;
};

const packUser = (user: User): any => {
  const { descriptor, ...rest } = user;
  if (descriptor) {
    return {
      ...rest,
      photo: `${user.photo}${DESCRIPTOR_DELIMITER}${JSON.stringify(descriptor)}`
    };
  }
  return rest;
};

const unpackLog = (log: any): AttendanceRecord => {
  if (log.userName && log.userName.includes(DESCRIPTOR_DELIMITER)) {
    const [userName, metaStr] = log.userName.split(DESCRIPTOR_DELIMITER);
    try {
      const meta = JSON.parse(metaStr);
      return { ...log, userName, ...meta };
    } catch (e) {
      return { ...log, userName };
    }
  }
  return log as AttendanceRecord;
};

const packLog = (log: AttendanceRecord): any => {
  const { earlyCheckoutApproved, overrideCodeUsed, ...rest } = log;
  if (earlyCheckoutApproved || overrideCodeUsed) {
    const meta = { earlyCheckoutApproved, overrideCodeUsed };
    return {
      ...rest,
      userName: `${log.userName}${DESCRIPTOR_DELIMITER}${JSON.stringify(meta)}`
    };
  }
  return rest;
};

export const dbService = {
  // Shared logic to calculate Daily Override PIN strictly in PKT Time
  calculateDailyPIN(secret: string): string {
    // Force date string to Asia/Karachi to ensure Terminal and Admin match regardless of device local time
    const dateStr = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi' });
    let hash = 0;
    const combined = dateStr + secret;
    for (let i = 0; i < combined.length; i++) {
      hash = (hash << 5) - hash + combined.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash % 10000).toString().padStart(4, '0');
  },

  async getPolicy(): Promise<AppPolicy> {
    const result = await request('users', 'GET', undefined, `?id=eq.${POLICY_RECORD_ID}`);
    const defaultPolicy: AppPolicy = { 
      enforceShiftDuration: true, 
      requiredHours: 8, 
      dailyBypassSecret: '1234',
      admin2FASecret: 'MASTER-SECRET-VISION-CHECK'
    };
    
    if (Array.isArray(result) && result.length > 0) {
      try {
        const parts = result[0].photo.split(DESCRIPTOR_DELIMITER);
        if (parts.length > 1) {
          return JSON.parse(parts[1]) as AppPolicy;
        }
      } catch (e) {
        console.error("Policy parse failed", e);
      }
    }
    return defaultPolicy;
  },

  async savePolicy(policy: AppPolicy): Promise<boolean> {
    const packedPolicyRecord = {
      id: POLICY_RECORD_ID,
      name: "SYSTEM_POLICY",
      employeeId: "SYSTEM",
      role: "CONFIG",
      photo: `POLICY_DATA${DESCRIPTOR_DELIMITER}${JSON.stringify(policy)}`,
      registeredAt: Date.now()
    };
    
    const check = await request('users', 'GET', undefined, `?id=eq.${POLICY_RECORD_ID}`);
    const exists = Array.isArray(check) && check.length > 0;
    
    const method = exists ? 'PATCH' : 'POST';
    const query = exists ? `?id=eq.${POLICY_RECORD_ID}` : '';
    
    const result = await request('users', method, packedPolicyRecord, query);
    return !(result && typeof result === 'object' && result.error);
  },

  async getUsers(): Promise<User[] | { error: string }> {
    const result = await request('users', 'GET', undefined, '?order=name.asc');
    if (result?.error) return result;
    const rawUsers = Array.isArray(result) ? result : [];
    return rawUsers.filter(u => u.id !== POLICY_RECORD_ID).map(unpackUser);
  },

  async saveUser(user: User): Promise<true | string> {
    const packed = packUser(user);
    const result = await request('users', 'POST', packed);
    if (result && typeof result === 'object' && result.error) {
      return result.details?.message || result.error;
    }
    return true;
  },

  async updateUser(userId: string, updates: Partial<User>): Promise<true | string> {
    let packedUpdates = { ...updates };
    if (updates.photo || updates.descriptor) {
      if (updates.descriptor) {
        const photo = updates.photo || "";
        packedUpdates = {
          ...updates,
          photo: `${photo}${DESCRIPTOR_DELIMITER}${JSON.stringify(updates.descriptor)}`
        };
        delete (packedUpdates as any).descriptor;
      }
    } else {
      delete (packedUpdates as any).descriptor;
    }

    const result = await request('users', 'PATCH', packedUpdates, `?id=eq.${userId}`);
    if (result && typeof result === 'object' && result.error) {
      return result.details?.message || result.error;
    }
    return true;
  },

  async deleteUser(userId: string): Promise<true | string> {
    const result = await request('users', 'DELETE', undefined, `?id=eq.${userId}`);
    if (result && typeof result === 'object' && result.error) {
      return result.details?.message || result.error;
    }
    return true;
  },

  async getLogs(): Promise<AttendanceRecord[] | { error: string }> {
    const result = await request('attendance', 'GET', undefined, '?order=timestamp.desc&limit=200');
    if (result?.error) return result;
    const rawLogs = Array.isArray(result) ? result : [];
    return rawLogs.map(unpackLog);
  },

  async saveLog(log: AttendanceRecord): Promise<true | string> {
    const packed = packLog(log);
    const result = await request('attendance', 'POST', packed);
    if (result && typeof result === 'object' && result.error) {
      return result.details?.message || result.error;
    }
    return true;
  }
};
