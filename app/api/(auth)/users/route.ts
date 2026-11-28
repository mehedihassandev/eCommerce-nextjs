import { NextResponse } from 'next/server';

import connect from '@/database/db';
import User from '@/database/models/user';
import {
  getAuthenticatedUser,
  isDuplicateKeyError,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
  sanitizeUser,
  USERNAME_ERROR_MESSAGE,
} from '@/lib/auth';

export const GET = async () => {
  const currentUser = await getAuthenticatedUser();

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    );
  }

  return NextResponse.json({ user: currentUser }, { status: 200 });
};

export const POST = async () => {
  return NextResponse.json(
    { error: 'Use /api/auth/register to create an account.' },
    { status: 405 },
  );
};

export const PATCH = async (request: Request) => {
  const currentUser = await getAuthenticatedUser();

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const { newUsername, name, phone, shippingAddress } = body ?? {};

    await connect();

    const updates: Record<string, unknown> = {};

    if (typeof newUsername === 'string' && newUsername.trim()) {
      const normalizedUsername = normalizeUsername(newUsername);

      if (!isValidUsername(normalizedUsername)) {
        return NextResponse.json(
          { error: USERNAME_ERROR_MESSAGE },
          { status: 400 },
        );
      }

      if (await isUsernameTaken(normalizedUsername, currentUser.id)) {
        return NextResponse.json(
          { error: 'This username is already taken. Please choose another.' },
          { status: 409 },
        );
      }

      updates.username = normalizedUsername;
    }
    if (typeof name === 'string') {
      updates.name = name.trim();
    }
    if (typeof phone === 'string') {
      updates.phone = phone.trim();
    }
    if (shippingAddress && typeof shippingAddress === 'object') {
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
      return NextResponse.json({ error: 'User not found!' }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: 'User updated successfully',
        user: sanitizeUser(updatedUser as never),
      },
      { status: 200 },
    );
  } catch (error) {
    if (isDuplicateKeyError(error, 'username')) {
      return NextResponse.json(
        { error: 'This username is already taken. Please choose another.' },
        { status: 409 },
      );
    }

    console.error('Update user error:', error);

    return NextResponse.json(
      { error: 'Failed to update user.' },
      { status: 500 },
    );
  }
};

export const DELETE = async () => {
  const currentUser = await getAuthenticatedUser();

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    );
  }

  try {
    await connect();

    const deletedUser = await User.findByIdAndDelete(currentUser.id)
      .select('-password -googleId -firebaseUid')
      .lean();

    if (!deletedUser) {
      return NextResponse.json({ error: 'User not found!' }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: 'User deleted successfully',
        user: sanitizeUser(deletedUser as never),
      },
      { status: 200 },
    );
  } catch (error) {
    console.error('Delete user error:', error);

    return NextResponse.json(
      { error: 'Failed to delete user.' },
      { status: 500 },
    );
  }
};
