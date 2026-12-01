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

const userUpdateSchema = z.object({
  newUsername: z.string().trim().optional(),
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

export const GET = async () => {
  const currentUser = await getAuthenticatedUser();

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { user: currentUser },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
  );
};

export const POST = async () => {
  return NextResponse.json(
    { error: 'Use /api/auth/register to create an account.' },
    { status: 405, headers: PRIVATE_NO_STORE_HEADERS },
  );
};

export const PATCH = async (request: Request) => {
  const currentUser = await getAuthenticatedUser();

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(request);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = userUpdateSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const { newUsername, name, phone, shippingAddress } = parsed.data;

    await connect();

    const updates: Record<string, unknown> = {};

    if (newUsername) {
      const normalizedUsername = normalizeUsername(newUsername);

      if (!isValidUsername(normalizedUsername)) {
        return NextResponse.json(
          { error: USERNAME_ERROR_MESSAGE },
          { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      if (await isUsernameTaken(normalizedUsername, currentUser.id)) {
        return NextResponse.json(
          { error: 'This username is already taken. Please choose another.' },
          { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
        );
      }

      updates.username = normalizedUsername;
    }

    if (name !== undefined) {
      updates.name = name;
    }

    if (phone !== undefined) {
      updates.phone = phone;
    }

    if (shippingAddress !== undefined) {
      updates.shippingAddress = {
        ...currentUser.shippingAddress,
        ...shippingAddress,
      };
    }

    const updatedUser = await User.findByIdAndUpdate(currentUser.id, updates, {
      new: true,
    })
      .select('-password -googleId -firebaseUid')
      .lean();

    if (!updatedUser) {
      return NextResponse.json(
        { error: 'User not found!' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        message: 'User updated successfully',
        user: sanitizeUser(updatedUser as never),
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    if (isDuplicateKeyError(error, 'username')) {
      return NextResponse.json(
        { error: 'This username is already taken. Please choose another.' },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return handleApiError(error, 'Failed to update user.', 'Update user');
  }
};

export const DELETE = async () => {
  const currentUser = await getAuthenticatedUser();

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const deletedUser = await User.findByIdAndDelete(currentUser.id)
      .select('-password -googleId -firebaseUid')
      .lean();

    if (!deletedUser) {
      return NextResponse.json(
        { error: 'User not found!' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        message: 'User deleted successfully',
        user: sanitizeUser(deletedUser as never),
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to delete user.', 'Delete user');
  }
};
