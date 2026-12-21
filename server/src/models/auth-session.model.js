import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const authSessionSchema = new mongoose.Schema(
  {
    _id: { type: String, default: randomUUID },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

export const AuthSession = mongoose.model('AuthSession', authSessionSchema);
