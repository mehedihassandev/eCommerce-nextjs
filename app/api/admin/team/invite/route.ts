import { NextResponse } from 'next/server';

import crypto from 'crypto';
import { z } from 'zod';

import connect from '@/database/db';
import AdminInvite from '@/database/models/admin-invite';
import AdminUser from '@/database/models/admin-user';
import { getAuthenticatedAdmin, hashInviteToken } from '@/lib/admin-auth';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';

const createInviteSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  name: z.string().trim().max(100).optional(),
  role: z.enum(['admin', 'super_admin']).optional(),
});

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = createInviteSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Invalid invite request.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const requestedRole = parsed.data.role ?? 'admin';

    if (requestedRole === 'super_admin' && admin.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'Only super admins can invite another super admin.' },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const existingAdmin = await AdminUser.exists({ email });

    if (existingAdmin) {
      return NextResponse.json(
        { error: 'An admin user with this email already exists.' },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    // Revoke any earlier pending invite for the same email before creating a fresh token.
    await AdminInvite.updateMany(
      { email, status: 'pending' },
      { status: 'revoked' },
    );

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    const createdInvite = await AdminInvite.create({
      email,
      name: parsed.data.name ?? '',
      role: requestedRole,
      tokenHash,
      invitedBy: admin.id,
      invitedByEmail: admin.email,
      status: 'pending',
      expiresAt,
    });

    return NextResponse.json(
      {
        invite: {
          id: String(createdInvite._id),
          email: createdInvite.email,
          name: createdInvite.name,
          role: createdInvite.role,
          invitedByEmail: createdInvite.invitedByEmail,
          status: createdInvite.status,
          expiresAt: createdInvite.expiresAt,
        },
        invitePath: `/admin/invite?token=${rawToken}`,
      },
      { status: 201, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to create admin invitation.',
      'Admin create invite',
    );
  }
}
