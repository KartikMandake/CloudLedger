import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import {
  connectDatabase,
  disconnectDatabase,
  databaseStatus,
} from '../src/config/database.js';

test('MongoDB connects, supports a write/read, and disconnects cleanly', async () => {
  const database = await MongoMemoryServer.create();
  try {
    await connectDatabase(database.getUri('cloudledger_test'));
    assert.equal(databaseStatus(), 'connected');
    const collection = mongoose.connection.collection('phase_one_smoke');
    await collection.insertOne({ check: 'phase-one' });
    assert.equal(
      (await collection.findOne({ check: 'phase-one' })).check,
      'phase-one',
    );
    await collection.drop();
  } finally {
    await disconnectDatabase();
    await database.stop();
  }
  assert.equal(databaseStatus(), 'disconnected');
});

test('MongoDB failures expose a useful message without leaking the URI', async () => {
  try {
    await assert.rejects(connectDatabase('mongodb://127.0.0.1:1/unreachable'), {
      message:
        'MongoDB connection failed. Check MONGODB_URI, network access, and database availability.',
    });
  } finally {
    await disconnectDatabase();
  }
});
