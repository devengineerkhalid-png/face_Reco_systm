
import { User, AttendanceRecord } from "../types";

const getEnv = (key: string, defaultValue: string = ''): string => {
  const value = process.env[key];
  if (!value || value === 'undefined' || value === 'null') return defaultValue;
  return value;
};

const MONGODB_API_KEY = getEnv('MONGODB_API_KEY');
const MONGODB_URL = getEnv('MONGODB_URL');
// Using 'face_api' as requested by the user for the Data Source (Cluster Name)
const DATA_SOURCE = getEnv('MONGODB_DATA_SOURCE', 'face_api');
const DATABASE = getEnv('MONGODB_DATABASE', 'face_data');

const runAction = async (action: string, collection: string, body: any) => {
  if (!MONGODB_URL || MONGODB_URL === '' || MONGODB_URL.startsWith('mongodb')) {
    return { error: 'invalid-url' };
  }

  if (!MONGODB_API_KEY) {
    return { error: 'missing-key' };
  }

  const baseUrl = MONGODB_URL.endsWith('/') ? MONGODB_URL.slice(0, -1) : MONGODB_URL;
  const endpoint = `${baseUrl}/action/${action}`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': MONGODB_API_KEY,
      },
      body: JSON.stringify({
        dataSource: DATA_SOURCE,
        database: DATABASE,
        collection,
        ...body,
      }),
    });

    const result = await response.json();
    if (!response.ok) {
      console.error(`Atlas Data API Rejection:`, result);
      return { error: 'api-rejected', details: result };
    }
    return result;
  } catch (error) {
    console.error(`Database Network Failure:`, error);
    return { error: 'network-failure' };
  }
};

export const dbService = {
  async getUsers(): Promise<User[] | { error: string }> {
    const result = await runAction('find', 'users', { filter: {} });
    if (result?.error) return result;
    return result?.documents || [];
  },

  async saveUser(user: User): Promise<boolean> {
    const result = await runAction('insertOne', 'users', { document: user });
    return !!result?.insertedId;
  },

  async getLogs(): Promise<AttendanceRecord[] | { error: string }> {
    const result = await runAction('find', 'attendence', {
      sort: { timestamp: -1 },
      limit: 100
    });
    if (result?.error) return result;
    return result?.documents || [];
  },

  async saveLog(log: AttendanceRecord): Promise<boolean> {
    const result = await runAction('insertOne', 'attendence', { document: log });
    return !!result?.insertedId;
  }
};
