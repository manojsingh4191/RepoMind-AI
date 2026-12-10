import mongoose from 'mongoose';
import { env } from './env.js';

let isConnected = false;

/**
 * Connect to MongoDB
 * @returns {Promise<mongoose.Connection>}
 */
export async function connectDB() {
  if (isConnected) {
    console.log('📦 MongoDB already connected');
    return mongoose.connection;
  }

  try {
    const conn = await mongoose.connect(env.MONGO_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4, // Use IPv4, skip trying IPv6
    });

    isConnected = true;
    console.log(`📦 MongoDB Connected: ${conn.connection.host}`);
    return conn.connection;
  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
    throw error;
  }
}

/**
 * Disconnect from MongoDB
 * @returns {Promise<void>}
 */
export async function disconnectDB() {
  if (!isConnected) {
    console.log('📦 MongoDB already disconnected');
    return;
  }

  try {
    await mongoose.disconnect();
    isConnected = false;
    console.log('📦 MongoDB Disconnected');
  } catch (error) {
    console.error('❌ MongoDB disconnection error:', error.message);
    throw error;
  }
}

// Connection event listeners
mongoose.connection.on('connected', () => {
  console.log('📦 Mongoose connected to DB');
});

mongoose.connection.on('error', (err) => {
  console.error('❌ Mongoose connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.log('📦 Mongoose disconnected');
  isConnected = false;
});

mongoose.connection.on('reconnected', () => {
  console.log('📦 Mongoose reconnected');
  isConnected = true;
});

// Handle Node process termination
process.on('SIGINT', async () => {
  await disconnectDB();
  process.exit(0);
});

export default { connectDB, disconnectDB };