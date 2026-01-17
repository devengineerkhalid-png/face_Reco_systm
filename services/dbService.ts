
import { User, AttendanceRecord } from "../types";

// Helper to check if a value is truly set and not the string "undefined"
const getEnv = (key: string, defaultValue: string = ''): string => {
  const value = process.env[key];
  if (!value || value === 'undefined' || value === 'null') return defaultValue;
  return value;
};

const MONGODB_API_KEY = getEnv('MONGODB_API_KEY');
const MONGODB_URL = getEnv('MONGODB_URL');
const DATA_SOURCE = getEnv('MONGODB_DATA_SOURCE', 'atlas-yellow-village');
const DATABASE = getEnv('MONGODB_DATABASE', 'face_data');

const runAction = async (action: string, collection: string, body: any) => {
  if (!MONGODB_URL || !MONGODB_API_KEY) {
    console.error(
      "CRITICAL CONFIG ERROR: MongoDB Atlas credentials are missing.\n" +
      "1. Go to your Atlas Dashboard.\n" +
      "2. Click 'Data API' in the left sidebar.\n" +
      "3. Enable the Data API for your cluster.\n" +
      "4. Copy the 'URL Endpoint' and create an 'API Key'.\n" +
      "5. Ensure these are set as MONGODB_URL and MONGODB_API_KEY in your environment."
    );
    return null;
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

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Atlas Data API Error (${response.status}):`, errorText);
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error(`Database Network Error:`, error);
    return null;
  }
};

export const dbService = {
  async getUsers(): Promise<User[]> {
    const result = await runAction('find', 'users', { filter: {} });
    return result?.documents || [];
  },

  async saveUser(user: User): Promise<boolean> {
    const result = await runAction('insertOne', 'users', { document: user });
    return !!result?.insertedId;
  },

  async getLogs(): Promise<AttendanceRecord[]> {
    // Matches your screenshot spelling: 'attendence'
    const result = await runAction('find', 'attendence', {
      sort: { timestamp: -1 },
      limit: 100
    });
    return result?.documents || [];
  },

  async saveLog(log: AttendanceRecord): Promise<boolean> {
    // Matches your screenshot spelling: 'attendence'
    const result = await runAction('insertOne', 'attendence', { document: log });
    return !!result?.insertedId;
  }
};
