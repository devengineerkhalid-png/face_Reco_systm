
import { User, AttendanceRecord } from "../types";

const MONGODB_API_KEY = process.env.MONGODB_API_KEY || '';
const MONGODB_URL = process.env.MONGODB_URL || '';
const DATA_SOURCE = process.env.MONGODB_DATA_SOURCE || 'Cluster0';
const DATABASE = process.env.MONGODB_DATABASE || 'attendance_system';

const runAction = async (action: string, collection: string, body: any) => {
  if (!MONGODB_URL || !MONGODB_API_KEY) {
    console.error("CRITICAL: MongoDB Atlas credentials are missing in process.env.");
    return null;
  }

  // Ensure URL doesn't have trailing slash before appending path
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
      console.error(`MongoDB Atlas Error (${response.status}):`, errorText);
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error(`Network Error calling MongoDB Atlas:`, error);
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
    const result = await runAction('find', 'attendance', {
      sort: { timestamp: -1 },
      limit: 100
    });
    return result?.documents || [];
  },

  async saveLog(log: AttendanceRecord): Promise<boolean> {
    const result = await runAction('insertOne', 'attendance', { document: log });
    return !!result?.insertedId;
  }
};
