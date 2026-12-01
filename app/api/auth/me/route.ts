import { NextResponse } from 'next/server';

import { z } from 'zod';

import connect from '@/database/db';
import User from '@/database/models/user';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';
import {
  getAuthenticatedUser,
  isDuplicateKeyError,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
  sanitizeUser,
  USERNAME_ERROR_MESSAGE,
} from '@/lib/auth';

const updateProfileSchema = z.object({
  username: z.string().trim().optional(),
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  shippingAddress: z
    .object({
      firstName: z.string().trim().max(60).optional(),
      lastName: z.string().trim().max(60).optional(),
      address: z.string().trim().max(200).optional(),
      state: z.string().trim().max(80).optional(),
      zip: z.string().trim().max(30).optional(),
      country: z.string().trim().max(80).optional(),
    })
    .optional(),
});

export async function GET() {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { user },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
  );
}

export async function PATCH(req: Request) {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = updateProfileSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Invalid profile payload.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const updates: Record<string, unknown> = {};

    if (parsed.data.username !== undefined) {
      const normalizedUsername = normalizeUsername(parsed.data.username);

      if (!isValidUsername(normalizedUsername)) {
        return NextResponse.json(
          { error: USERNAME_ERROR_MESSAGE },
          { status: 400 },
        );
      }

      if (await isUsernameTaken(normalizedUsername, user.id)) {
        return NextResponse.json(
          { error: 'This username is already taken. Please choose another.' },
          { status: 409 },
        );
      }

      updates.username = normalizedUsername;
    }

    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
    if (parsed.data.shippingAddress !== undefined) {
      updates.shippingAddress = {
        ...user.shippingAddress,
        ...parsed.data.shippingAddress,
      };
    }

    const updated = await User.findByIdAndUpdate(user.id, updates, {
      new: true,
    })
      .select('-password -googleId -firebaseUid')
      .lean();

    if (!updated) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    return NextResponse.json(
      { user: sanitizeUser(updated as never) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    if (isDuplicateKeyError(error, 'username')) {
      return NextResponse.json(
        { error: 'This username is already taken. Please choose another.' },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return handleApiError(error, 'Failed to update profile.', 'Update profile');
  }
}
