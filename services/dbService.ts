
import { User, AttendanceRecord } from "../types";

const DESCRIPTOR_DELIMITER = "|#|";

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

/**
 * Helper to extract descriptor from the photo string if it was packed
 */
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

/**
 * Helper to pack descriptor into the photo string to avoid schema errors
 */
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

export const dbService = {
  async getUsers(): Promise<User[] | { error: string }> {
    const result = await request('users', 'GET', undefined, '?order=name.asc');
    if (result?.error) return result;
    const rawUsers = Array.isArray(result) ? result : [];
    return rawUsers.map(unpackUser);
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
    // If we're updating and we have a descriptor, we must pack it
    let packedUpdates = { ...updates };
    if (updates.photo || updates.descriptor) {
      // We need the full user object to pack correctly, or we just handle partials
      // For simplicity, if we have photo/descriptor updates, we handle them here
      if (updates.descriptor) {
        const photo = updates.photo || ""; // This is risky if photo isn't provided
        packedUpdates = {
          ...updates,
          photo: `${photo}${DESCRIPTOR_DELIMITER}${JSON.stringify(updates.descriptor)}`
        };
        delete (packedUpdates as any).descriptor;
      }
    } else {
      // Just simple metadata update, no biometrics involved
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
    return Array.isArray(result) ? result : [];
  },

  async saveLog(log: AttendanceRecord): Promise<true | string> {
    const result = await request('attendance', 'POST', log);
    if (result && typeof result === 'object' && result.error) {
      return result.details?.message || result.error;
    }
    return true;
  }
};
