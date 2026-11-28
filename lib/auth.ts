import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import { jwtVerify, SignJWT } from 'jose';

import connect from '@/database/db';
import User from '@/database/models/user';

export const SESSION_COOKIE_NAME = 'ecom_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;
export const USERNAME_ERROR_MESSAGE =
  'Username must be 3-30 characters and contain only letters, numbers, or underscores.';

export const normalizeUsername = (raw: string): string =>
  raw.trim().toLowerCase();

export const isValidUsername = (username: string): boolean =>
  USERNAME_REGEX.test(username);

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isUsernameTaken = async (
  rawUsername: string,
  excludeUserId?: string,
): Promise<boolean> => {
  const normalized = normalizeUsername(rawUsername);

  if (!normalized) {
    return false;
  }

  const query: Record<string, unknown> = {
    username: { $regex: new RegExp(`^${escapeRegExp(normalized)}$`, 'i') },
  };

  if (excludeUserId) {
    query._id = { $ne: excludeUserId };
  }

  const existing = await User.exists(query);

  return Boolean(existing);
};

export const isDuplicateKeyError = (
  error: unknown,
  field?: string,
): boolean => {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const err = error as {
    code?: number;
    keyPattern?: Record<string, unknown>;
    message?: string;
  };

  if (err.code !== 11000) {
    return false;
  }

  if (!field) {
    return true;
  }

  return Boolean(
    err.keyPattern?.[field] || err.message?.includes(`${field}_1`),
  );
};

const getJwtSecret = (): Uint8Array => {
  const secret = process.env.AUTH_SECRET;

  if (!secret) {
    throw new Error('AUTH_SECRET is not configured in .env');
  }

  return new TextEncoder().encode(secret);
};

export interface SessionPayload {
  userId: string;
  email: string;
}

export interface SafeUser {
  id: string;
  email: string;
  username: string;
  name: string;
  avatar: string;
  provider: 'credentials' | 'google';
  phone: string;
  shippingAddress: {
    firstName: string;
    lastName: string;
    address: string;
    state: string;
    zip: string;
    country: string;
  };
  createdAt?: string;
  lastLoginAt?: string | null;
}

export const createSessionToken = async (
  payload: SessionPayload,
): Promise<string> => {
  return new SignJWT({ email: payload.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecret());
};

export const verifySessionToken = async (
  token: string,
): Promise<SessionPayload | null> => {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());

    if (!payload.sub || typeof payload.email !== 'string') {
      return null;
    }

    return {
      userId: payload.sub,
      email: payload.email,
    };
  } catch {
    return null;
  }
};

export const setSessionCookie = (
  response: NextResponse,
  token: string,
): void => {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
};

export const clearSessionCookie = (response: NextResponse): void => {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
};

export const sanitizeUser = (doc: {
  _id: unknown;
  email: string;
  username: string;
  name?: string;
  avatar?: string;
  provider?: 'credentials' | 'google';
  phone?: string;
  shippingAddress?: {
    firstName?: string;
    lastName?: string;
    address?: string;
    state?: string;
    zip?: string;
    country?: string;
  };
  createdAt?: Date | string;
  lastLoginAt?: Date | string | null;
}): SafeUser => ({
  id: String(doc._id),
  email: doc.email,
  username: doc.username,
  name: doc.name ?? '',
  avatar: doc.avatar ?? '',
  provider: doc.provider ?? 'credentials',
  phone: doc.phone ?? '',
  shippingAddress: {
    firstName: doc.shippingAddress?.firstName ?? '',
    lastName: doc.shippingAddress?.lastName ?? '',
    address: doc.shippingAddress?.address ?? '',
    state: doc.shippingAddress?.state ?? '',
    zip: doc.shippingAddress?.zip ?? '',
    country: doc.shippingAddress?.country ?? '',
  },
  createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : undefined,
  lastLoginAt: doc.lastLoginAt ? new Date(doc.lastLoginAt).toISOString() : null,
});

export const getAuthenticatedUser = async (): Promise<SafeUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const session = await verifySessionToken(token);

  if (!session) {
    return null;
  }

  await connect();

  const user = await User.findById(session.userId)
    .select('-password -googleId -firebaseUid')
    .lean<{
      _id: unknown;
      email: string;
      username: string;
      name?: string;
      avatar?: string;
      provider?: 'credentials' | 'google';
      phone?: string;
      shippingAddress?: {
        firstName?: string;
        lastName?: string;
        address?: string;
        state?: string;
        zip?: string;
        country?: string;
      };
      createdAt?: Date;
      lastLoginAt?: Date | null;
    }>();

  if (!user) {
    return null;
  }

  return sanitizeUser(user);
};

export const generateUniqueUsername = async (
  rawBase: string,
): Promise<string> => {
  const sanitized = normalizeUsername(rawBase).replace(/[^a-z0-9_]/g, '');

  const base =
    sanitized.length >= 3
      ? sanitized.slice(0, 20)
      : `${sanitized || 'user'}_acct`.slice(0, 20);

  let candidate = base;
  let attempt = 0;

  while (await isUsernameTaken(candidate)) {
    attempt += 1;
    const suffix = Math.random().toString(36).slice(2, 6);
    const maxPrefixLen = Math.max(3, 30 - suffix.length - 2);
    candidate = `${base.slice(0, maxPrefixLen)}_${suffix}${
      attempt > 1 ? attempt : ''
    }`;
  }

  return candidate;
};
