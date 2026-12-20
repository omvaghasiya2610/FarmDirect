import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { seedDatabase } from '../seed/seedData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_DB_DIR = path.resolve(__dirname, '../../.farmdirect-db');

let memoryServer = null;

/**
 * Connect to MongoDB using MONGO_URI.
 * If local mongod is unavailable in development and USE_IN_MEMORY_DB_FALLBACK is enabled,
 * spins up a local MongoDB instance (persisted to .farmdirect-db/ when PERSIST_LOCAL_DB=true)
 * and auto-seeds sample data when empty.
 */
export const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/farmdirect';
  const isMemoryExplicit = mongoUri === 'memory';
  const allowFallback =
    process.env.NODE_ENV !== 'production' &&
    process.env.USE_IN_MEMORY_DB_FALLBACK === 'true';

  if (isMemoryExplicit) {
    return connectLocalMongoDB({ persist: false });
  }

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 3000,
    });
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return conn;
  } catch (err) {
    if (allowFallback) {
      const persist =
        process.env.PERSIST_LOCAL_DB !== 'false' &&
        process.env.NODE_ENV !== 'test';
      console.warn(
        `Local MongoDB unavailable (${err.message}). Starting local embedded MongoDB (${
          persist ? 'persistent disk storage' : 'in-memory'
        })...`
      );
      return connectLocalMongoDB({ persist });
    }
    console.error(`MongoDB connection error: ${err.message}`);
    process.exit(1);
  }
};

const connectLocalMongoDB = async ({ persist = false } = {}) => {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  let activePersist = persist;

  if (activePersist) {
    fs.mkdirSync(LOCAL_DB_DIR, { recursive: true });
    try {
      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: 'farmdirect',
          dbPath: LOCAL_DB_DIR,
          storageEngine: 'wiredTiger',
        },
      });
    } catch (persistErr) {
      activePersist = false;
      console.warn(
        `Could not open persistent local DB at ${LOCAL_DB_DIR} (${persistErr.message}). Falling back to ephemeral memory DB.`
      );
      memoryServer = await MongoMemoryServer.create({
        instance: { dbName: 'farmdirect' },
      });
    }
  } else {
    memoryServer = await MongoMemoryServer.create({
      instance: { dbName: 'farmdirect' },
    });
  }

  const uri = memoryServer.getUri();
  const conn = await mongoose.connect(uri);
  console.log(
    `Embedded MongoDB ready at ${uri}${activePersist ? ` (saved in ${LOCAL_DB_DIR})` : ''}`
  );

  if (process.env.AUTO_SEED_IN_MEMORY !== 'false') {
    const seeded = await seedDatabase({ clearExisting: false });
    if (!seeded.skipped) {
      console.log('Auto-seeded sample FarmDirect dataset:', seeded.counts);
    }
  }

  return conn;
};

export const disconnectDB = async () => {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
};
