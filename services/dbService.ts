
import { User, AttendanceRecord } from "../types";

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
    return { error: 'missing-config' };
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
      const err = await response.json().catch(() => ({ message: 'API Rejection' }));
      return { error: 'supabase-error', details: err };
    }

    const text = await response.text();
    return text ? JSON.parse(text) : {};
  } catch (error) {
    return { error: 'network-failure' };
  }
};

export const dbService = {
  async getUsers(): Promise<User[] | { error: string }> {
    const result = await request('users', 'GET', undefined, '?order=name.asc');
    if (result?.error) return result;
    return Array.isArray(result) ? result : [];
  },

  async saveUser(user: User): Promise<true | string> {
    const result = await request('users', 'POST', user);
    if (result?.error) {
      return result.details?.message || result.error;
    }
    return Array.isArray(result) && result.length > 0 ? true : "Failed to insert user.";
  },

  async updateUser(userId: string, updates: Partial<User>): Promise<true | string> {
    const result = await request('users', 'PATCH', updates, `?id=eq.${userId}`);
    if (result?.error) {
      return result.details?.message || result.error;
    }
    return true;
  },

  async deleteUser(userId: string): Promise<true | string> {
    const result = await request('users', 'DELETE', undefined, `?id=eq.${userId}`);
    if (result?.error) {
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
    if (result?.error) {
      return result.details?.message || result.error;
    }
    return Array.isArray(result) && result.length > 0 ? true : "Failed to insert log.";
  }
};
