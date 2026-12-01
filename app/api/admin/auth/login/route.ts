import { NextResponse } from 'next/server';

import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';

import connect from '@/database/db';
import AdminUser from '@/database/models/admin-user';
import {
  createAdminSessionToken,
  generateUniqueAdminUsername,
  isBootstrapAdminConfigured,
  sanitizeAdminUser,
  setAdminSessionCookie,
} from '@/lib/admin-auth';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';

const adminLoginSchema = z.object({
  email: z.string().trim().email('Please enter a valid admin email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const safeStringEqual = (a: string, b: string): boolean => {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();

  return crypto.timingSafeEqual(hashA, hashB);
};

export async function POST(req: Request) {
  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = adminLoginSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? 'Invalid admin credentials.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    await connect();

    const adminCount = await AdminUser.countDocuments();

    let adminDoc = null;

    if (adminCount === 0) {
      if (!isBootstrapAdminConfigured()) {
        return NextResponse.json(
          {
            error:
              'Admin portal setup is pending. Set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD in .env, restart the server, and sign in here.',
          },
          { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      const bootstrapEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL ?? '')
        .trim()
        .toLowerCase();

      const bootstrapPassword = (
        process.env.ADMIN_BOOTSTRAP_PASSWORD ?? ''
      ).trim();

      if (
        !safeStringEqual(email, bootstrapEmail) ||
        !safeStringEqual(password, bootstrapPassword)
      ) {
        return NextResponse.json(
          { error: 'Invalid admin email or password.' },
          { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      const bootstrapName =
        process.env.ADMIN_BOOTSTRAP_NAME?.trim() || 'Store Super Admin';

      const hashedPassword = await bcrypt.hash(password, 12);

      const username = await generateUniqueAdminUsername(
        email.split('@')[0] || 'super_admin',
      );

      adminDoc = await AdminUser.create({
        email,
        username,
        name: bootstrapName,
        password: hashedPassword,
        role: 'super_admin',
        status: 'active',
        invitedByEmail: 'system-bootstrap',
        lastLoginAt: new Date(),
      });
    } else {
      const existing = await AdminUser.findOne({ email }).select('+password');

      if (!existing) {
        return NextResponse.json(
          { error: 'Invalid admin email or password.' },
          { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      if (existing.status === 'suspended') {
        return NextResponse.json(
          {
            error:
              'This admin account has been suspended. Contact a super admin.',
          },
          { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      const isMatch = await bcrypt.compare(password, existing.password);

      if (!isMatch) {
        return NextResponse.json(
          { error: 'Invalid admin email or password.' },
          { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      existing.lastLoginAt = new Date();
      await existing.save();
      adminDoc = existing;
    }

    const token = await createAdminSessionToken({
      adminId: String(adminDoc._id),
      email: adminDoc.email,
      role: adminDoc.role,
    });

    const response = NextResponse.json(
      { admin: sanitizeAdminUser(adminDoc) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );

    setAdminSessionCookie(response, token);

    return response;
  } catch (error) {
    return handleApiError(
      error,
      'Failed to sign in to Admin Portal.',
      'Admin login',
    );
  }
}
