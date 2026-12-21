import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User } from '../models/user.model.js';
import { AuthSession } from '../models/auth-session.model.js';
import { AppError } from '../utils/app-error.js';

export function authenticate(settings) {
  return async (req, _res, next) => {
    const token = req.cookies[settings.names.auth];
    let payload;
    try {
      payload = jwt.verify(token, settings.jwtSecret, {
        algorithms: ['HS256'],
        issuer: 'cloudledger',
        audience: 'cloudledger-web',
      });
      if (
        !mongoose.isObjectIdOrHexString(payload.sub) ||
        typeof payload.jti !== 'string'
      )
        throw new Error('Invalid claims');
    } catch {
      throw new AppError('Please sign in to continue.', 401, 'UNAUTHENTICATED');
    }
    const session = await AuthSession.findOne({
      _id: payload.jti,
      userId: payload.sub,
      expiresAt: { $gt: new Date() },
    });
    const user = session ? await User.findById(payload.sub) : null;
    if (!user)
      throw new AppError('Please sign in to continue.', 401, 'UNAUTHENTICATED');
    req.user = user;
    req.authSession = session;
    next();
  };
}
