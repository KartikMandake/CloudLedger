import mongoose from 'mongoose';

export async function connectDatabase(uri) {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.info('MongoDB connected.');
  } catch {
    // Driver errors may contain credentials or hostnames. Do not log the URI or cause.
    throw new Error(
      'MongoDB connection failed. Check MONGODB_URI, network access, and database availability.',
    );
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

export function databaseStatus() {
  return (
    ['disconnected', 'connected', 'connecting', 'disconnecting'][
      mongoose.connection.readyState
    ] || 'unknown'
  );
}
