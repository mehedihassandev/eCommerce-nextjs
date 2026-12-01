import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

import crypto from 'crypto';
import { jwtVerify, SignJWT } from 'jose';

import connect from '@/database/db';
import AdminUser from '@/database/models/admin-user';
import { normalizeUsername } from '@/lib/auth';

export const ADMIN_SESSION_COOKIE_NAME = 'ecom_admin_session';
const ADMIN_SESSION_AUDIENCE = 'ecom-admin';
const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

export interface AdminSessionPayload {
  adminId: string;
  email: string;
  role: 'super_admin' | 'admin';
}

export interface SafeAdminUser {
  id: string;
  email: string;
  username: string;
  name: string;
  role: 'super_admin' | 'admin';
  status: 'active' | 'suspended';
  invitedByEmail: string;
  createdAt?: string;
  lastLoginAt?: string | null;
}

const getAdminJwtSecret = (): Uint8Array => {
  const secret = process.env.ADMIN_AUTH_SECRET || process.env.AUTH_SECRET;

  if (!secret) {
    throw new Error('AUTH_SECRET is not configured in .env');
  }

  return new TextEncoder().encode(secret);
};

export const createAdminSessionToken = async (
  payload: AdminSessionPayload,
): Promise<string> => {
  return new SignJWT({ email: payload.email, role: payload.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.adminId)
    .setAudience(ADMIN_SESSION_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_SESSION_MAX_AGE_SECONDS}s`)
    .sign(getAdminJwtSecret());
};

export const verifyAdminSessionToken = async (
  token: string,
): Promise<AdminSessionPayload | null> => {
  try {
    const { payload } = await jwtVerify(token, getAdminJwtSecret(), {
      audience: ADMIN_SESSION_AUDIENCE,
    });

    if (
      !payload.sub ||
      typeof payload.email !== 'string' ||
      (payload.role !== 'super_admin' && payload.role !== 'admin')
    ) {
      return null;
    }

    return {
      adminId: payload.sub,
      email: payload.email,
      role: payload.role,
    };
  } catch {
    return null;
  }
};

export const setAdminSessionCookie = (
  response: NextResponse,
  token: string,
): void => {
  response.cookies.set(ADMIN_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  });
};

export const clearAdminSessionCookie = (response: NextResponse): void => {
  response.cookies.set(ADMIN_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
};

export const sanitizeAdminUser = (doc: {
  _id: unknown;
  email: string;
  username: string;
  name?: string;
  role?: 'super_admin' | 'admin';
  status?: 'active' | 'suspended';
  invitedByEmail?: string;
  createdAt?: Date | string;
  lastLoginAt?: Date | string | null;
}): SafeAdminUser => ({
  id: String(doc._id),
  email: doc.email,
  username: doc.username,
  name: doc.name ?? '',
  role: doc.role ?? 'admin',
  status: doc.status ?? 'active',
  invitedByEmail: doc.invitedByEmail ?? '',
  createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : undefined,
  lastLoginAt: doc.lastLoginAt ? new Date(doc.lastLoginAt).toISOString() : null,
});

export const getAuthenticatedAdmin =
  async (): Promise<SafeAdminUser | null> => {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;

    if (!token) {
      return null;
    }

    const session = await verifyAdminSessionToken(token);

    if (!session) {
      return null;
    }

    await connect();

    const admin = await AdminUser.findById(session.adminId)
      .select('-password')
      .lean<{
        _id: unknown;
        email: string;
        username: string;
        name?: string;
        role?: 'super_admin' | 'admin';
        status?: 'active' | 'suspended';
        invitedByEmail?: string;
        createdAt?: Date;
        lastLoginAt?: Date | null;
      }>();

    if (!admin || admin.status === 'suspended') {
      return null;
    }

    return sanitizeAdminUser(admin);
  };

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isAdminUsernameTaken = async (
  rawUsername: string,
  excludeAdminId?: string,
): Promise<boolean> => {
  const normalized = normalizeUsername(rawUsername);

  if (!normalized) {
    return false;
  }

  const query: Record<string, unknown> = {
    username: { $regex: new RegExp(`^${escapeRegExp(normalized)}$`, 'i') },
  };

  if (excludeAdminId) {
    query._id = { $ne: excludeAdminId };
  }

  const existing = await AdminUser.exists(query);

  return Boolean(existing);
};

export const generateUniqueAdminUsername = async (
  rawBase: string,
): Promise<string> => {
  const sanitized = normalizeUsername(rawBase).replace(/[^a-z0-9_]/g, '');

  const base =
    sanitized.length >= 3
      ? sanitized.slice(0, 20)
      : `${sanitized || 'admin'}_adm`.slice(0, 20);

  let candidate = base;
  let attempt = 0;

  while (await isAdminUsernameTaken(candidate)) {
    attempt += 1;
    const suffix = Math.random().toString(36).slice(2, 6);
    const maxPrefixLen = Math.max(3, 30 - suffix.length - 2);
    candidate = `${base.slice(0, maxPrefixLen)}_${suffix}${
      attempt > 1 ? attempt : ''
    }`;
  }

  return candidate;
};

export const hashInviteToken = (rawToken: string): string =>
  crypto.createHash('sha256').update(rawToken).digest('hex');

export const isBootstrapAdminConfigured = (): boolean =>
  Boolean(
    process.env.ADMIN_BOOTSTRAP_EMAIL?.trim() &&
      process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim(),
  );
