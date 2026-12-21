import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      unique: true,
    },
    passwordHash: { type: String, required: true, select: false },
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, value) => {
        delete value.passwordHash;
        delete value.__v;
        return value;
      },
    },
  },
);

export const User = mongoose.model('User', userSchema);
