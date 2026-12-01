import { NextResponse } from 'next/server';

import bcrypt from 'bcryptjs';
import { z } from 'zod';

import connect from '@/database/db';
import User from '@/database/models/user';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';
import {
  createSessionToken,
  generateUniqueUsername,
  isDuplicateKeyError,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
  sanitizeUser,
  setSessionCookie,
  USERNAME_ERROR_MESSAGE,
} from '@/lib/auth';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters.'),
  username: z.string().trim().optional().or(z.literal('')),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
});

export async function POST(req: Request) {
  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = registerSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? 'Invalid registration data.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const name = parsed.data.name;

    const requestedUsername = parsed.data.username
      ? normalizeUsername(parsed.data.username)
      : '';

    if (requestedUsername && !isValidUsername(requestedUsername)) {
      return NextResponse.json(
        { error: USERNAME_ERROR_MESSAGE },
        { status: 400 },
      );
    }

    await connect();

    const existingEmail = await User.exists({ email });

    if (existingEmail) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 },
      );
    }

    if (requestedUsername && (await isUsernameTaken(requestedUsername))) {
      return NextResponse.json(
        { error: 'This username is already taken. Please choose another.' },
        { status: 409 },
      );
    }

    const hashedPassword = await bcrypt.hash(parsed.data.password, 12);
    const maxAttempts = requestedUsername ? 1 : 3;

    let newUser = null;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const username =
        requestedUsername ||
        (await generateUniqueUsername(email.split('@')[0] || name));

      try {
        newUser = await User.create({
          email,
          username,
          name,
          password: hashedPassword,
          provider: 'credentials',
          lastLoginAt: new Date(),
        });
        break;
      } catch (createError) {
        if (isDuplicateKeyError(createError, 'email')) {
          return NextResponse.json(
            { error: 'An account with this email already exists.' },
            { status: 409 },
          );
        }

        if (isDuplicateKeyError(createError, 'username')) {
          if (requestedUsername || attempt === maxAttempts - 1) {
            return NextResponse.json(
              {
                error: 'This username is already taken. Please choose another.',
              },
              { status: 409 },
            );
          }

          continue;
        }

        throw createError;
      }
    }

    if (!newUser) {
      return NextResponse.json(
        { error: 'Failed to create account.' },
        { status: 500 },
      );
    }

    const token = await createSessionToken({
      userId: String(newUser._id),
      email: newUser.email,
    });

    const response = NextResponse.json(
      { user: sanitizeUser(newUser) },
      { status: 201, headers: PRIVATE_NO_STORE_HEADERS },
    );

    setSessionCookie(response, token);

    return response;
  } catch (error) {
    return handleApiError(error, 'Failed to create account.', 'Register');
  }
}
