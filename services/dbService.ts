
import { User, AttendanceRecord } from "../types";

// Replace these with your actual Atlas Data API credentials or environment variables
const MONGODB_API_KEY = process.env.MONGODB_API_KEY || '';
const MONGODB_URL = process.env.MONGODB_URL || ''; // Base URL from Data API settings
const DATA_SOURCE = process.env.MONGODB_DATA_SOURCE || 'Cluster0';
const DATABASE = process.env.MONGODB_DATABASE || 'attendance_system';

const headers = {
  'Content-Type': 'application/json',
  'Access-Control-Request-Headers': '*',
  'api-key': MONGODB_API_KEY,
};

const runAction = async (action: string, collection: string, body: any) => {
  if (!MONGODB_URL || !MONGODB_API_KEY) {
    console.warn("MongoDB credentials missing. Check environment variables.");
    return null;
  }

  try {
    const response = await fetch(`${MONGODB_URL}/action/${action}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dataSource: DATA_SOURCE,
        database: DATABASE,
        collection,
        ...body,
      }),
    });
    return await response.json();
  } catch (error) {
    console.error(`MongoDB Action Failed: ${action}`, error);
    return null;
  }
};

export const dbService = {
  async getUsers(): Promise<User[]> {
    const result = await runAction('find', 'users', {});
    return result?.documents || [];
  },

  async saveUser(user: User): Promise<boolean> {
    const result = await runAction('insertOne', 'users', { document: user });
    return !!result?.insertedId;
  },

  async getLogs(): Promise<AttendanceRecord[]> {
    const result = await runAction('find', 'attendance', {
      sort: { timestamp: -1 } // Most recent first
    });
    return result?.documents || [];
  },

  async saveLog(log: AttendanceRecord): Promise<boolean> {
    const result = await runAction('insertOne', 'attendance', { document: log });
    return !!result?.insertedId;
  }
};
