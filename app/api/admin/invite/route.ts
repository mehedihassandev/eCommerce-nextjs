import { NextResponse } from 'next/server';

import bcrypt from 'bcryptjs';
import { z } from 'zod';

import connect from '@/database/db';
import AdminInvite from '@/database/models/admin-invite';
import AdminUser from '@/database/models/admin-user';
import {
  createAdminSessionToken,
  hashInviteToken,
  isAdminUsernameTaken,
  sanitizeAdminUser,
  setAdminSessionCookie,
} from '@/lib/admin-auth';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';
import {
  isDuplicateKeyError,
  isValidUsername,
  normalizeUsername,
  USERNAME_ERROR_MESSAGE,
} from '@/lib/auth';

const acceptInviteSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invite token.'),
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.'),
  username: z.string().trim().min(3, USERNAME_ERROR_MESSAGE),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawToken = searchParams.get('token')?.trim() ?? '';

    if (!rawToken) {
      return NextResponse.json(
        { error: 'Invitation token is required.' },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const invite = await AdminInvite.findOne({
      tokenHash: hashInviteToken(rawToken),
    }).lean<{
      email: string;
      name: string;
      role: 'super_admin' | 'admin';
      invitedByEmail: string;
      status: 'pending' | 'accepted' | 'revoked';
      expiresAt: Date;
    }>();

    if (!invite) {
      return NextResponse.json(
        { error: 'This admin invitation link is invalid.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (invite.status !== 'pending') {
      return NextResponse.json(
        {
          error:
            invite.status === 'accepted'
              ? 'This invitation has already been accepted. Please sign in.'
              : 'This invitation has been revoked.',
        },
        { status: 410, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (new Date(invite.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'This invitation link has expired. Request a new invite.' },
        { status: 410, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        invite: {
          email: invite.email,
          name: invite.name,
          role: invite.role,
          invitedByEmail: invite.invitedByEmail,
          expiresAt: invite.expiresAt,
        },
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to verify invitation.',
      'Verify invite',
    );
  }
}

export async function POST(req: Request) {
  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = acceptInviteSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Invalid activation data.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const normalizedUsername = normalizeUsername(parsed.data.username);

    if (!isValidUsername(normalizedUsername)) {
      return NextResponse.json(
        { error: USERNAME_ERROR_MESSAGE },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const invite = await AdminInvite.findOne({
      tokenHash: hashInviteToken(parsed.data.token),
    });

    if (!invite) {
      return NextResponse.json(
        { error: 'Invalid invitation link.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (invite.status !== 'pending') {
      return NextResponse.json(
        { error: 'This invitation is no longer active.' },
        { status: 410, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (new Date(invite.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        {
          error: 'This invitation has expired. Ask an admin to re-invite you.',
        },
        { status: 410, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const existingEmail = await AdminUser.exists({ email: invite.email });

    if (existingEmail) {
      return NextResponse.json(
        { error: 'An admin account with this email already exists.' },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (await isAdminUsernameTaken(normalizedUsername)) {
      return NextResponse.json(
        { error: 'This username is already taken. Choose another.' },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const hashedPassword = await bcrypt.hash(parsed.data.password, 12);

    let newAdmin;

    try {
      newAdmin = await AdminUser.create({
        email: invite.email,
        username: normalizedUsername,
        name: parsed.data.name,
        password: hashedPassword,
        role: invite.role,
        status: 'active',
        invitedByEmail: invite.invitedByEmail,
        lastLoginAt: new Date(),
      });
    } catch (createError) {
      if (isDuplicateKeyError(createError, 'username')) {
        return NextResponse.json(
          { error: 'This username is already taken. Choose another.' },
          { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      if (isDuplicateKeyError(createError, 'email')) {
        return NextResponse.json(
          { error: 'An admin account with this email already exists.' },
          { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      throw createError;
    }

    invite.status = 'accepted';
    invite.acceptedAt = new Date();
    await invite.save();

    const sessionToken = await createAdminSessionToken({
      adminId: String(newAdmin._id),
      email: newAdmin.email,
      role: newAdmin.role,
    });

    const response = NextResponse.json(
      { admin: sanitizeAdminUser(newAdmin) },
      { status: 201, headers: PRIVATE_NO_STORE_HEADERS },
    );

    setAdminSessionCookie(response, sessionToken);

    return response;
  } catch (error) {
    return handleApiError(
      error,
      'Failed to activate admin account.',
      'Accept invite',
    );
  }
}
