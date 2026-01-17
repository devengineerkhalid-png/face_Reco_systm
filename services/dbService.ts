
import { User, AttendanceRecord } from "../types";

// These now match your screenshot defaults exactly
const MONGODB_API_KEY = process.env.MONGODB_API_KEY || '';
const MONGODB_URL = process.env.MONGODB_URL || '';
const DATA_SOURCE = process.env.MONGODB_DATA_SOURCE || 'atlas-yellow-village';
const DATABASE = process.env.MONGODB_DATABASE || 'face_data';

const runAction = async (action: string, collection: string, body: any) => {
  if (!MONGODB_URL || !MONGODB_API_KEY) {
    console.error("CRITICAL: MongoDB Atlas credentials (URL/API KEY) are missing in environment variables.");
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
      console.error(`Atlas Error (${response.status}):`, errorText);
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error(`Network Error:`, error);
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
    // Note: using 'attendence' to match your screenshot spelling
    const result = await runAction('find', 'attendence', {
      sort: { timestamp: -1 },
      limit: 100
    });
    return result?.documents || [];
  },

  async saveLog(log: AttendanceRecord): Promise<boolean> {
    // Note: using 'attendence' to match your screenshot spelling
    const result = await runAction('insertOne', 'attendence', { document: log });
    return !!result?.insertedId;
  }
};
