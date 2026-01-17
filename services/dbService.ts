
import { User, AttendanceRecord } from "../types";

const getEnv = (key: string, defaultValue: string = ''): string => {
  // Check primary key, then check for NEXT_PUBLIC_ prefix fallback
  const value = process.env[key] || process.env[`NEXT_PUBLIC_${key}`];
  if (!value || value === 'undefined' || value === 'null') return defaultValue;
  return value;
};

const SUPABASE_URL = getEnv('SUPABASE_URL');
const SUPABASE_ANON_KEY = getEnv('SUPABASE_ANON_KEY');

const request = async (table: string, method: string = 'GET', body?: any, query: string = '') => {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error("Missing Supabase configuration. URL:", !!SUPABASE_URL, "Key:", !!SUPABASE_ANON_KEY);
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
        'Prefer': method === 'POST' ? 'return=representation' : ''
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ message: 'Unknown error' }));
      console.error(`Supabase Error [${table}]:`, err);
      return { error: 'supabase-rejection', details: err };
    }

    // PostgREST returns empty body for some operations if Prefer isn't set, 
    // but we use return=representation for POST.
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  } catch (error) {
    console.error(`Network Failure:`, error);
    return { error: 'network-failure' };
  }
};

export const dbService = {
  async getUsers(): Promise<User[] | { error: string }> {
    const result = await request('users', 'GET');
    if (result?.error) return result;
    return result || [];
  },

  async saveUser(user: User): Promise<boolean> {
    const result = await request('users', 'POST', user);
    return Array.isArray(result) && result.length > 0;
  },

  async getLogs(): Promise<AttendanceRecord[] | { error: string }> {
    // Get latest 100 logs ordered by timestamp
    const result = await request('attendance', 'GET', undefined, '?order=timestamp.desc&limit=100');
    if (result?.error) return result;
    return result || [];
  },

  async saveLog(log: AttendanceRecord): Promise<boolean> {
    const result = await request('attendance', 'POST', log);
    return Array.isArray(result) && result.length > 0;
  }
};
