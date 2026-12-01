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
import { createSessionToken, sanitizeUser, setSessionCookie } from '@/lib/auth';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export async function POST(req: Request) {
  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = loginSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid credentials.' },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const email = parsed.data.email.toLowerCase();

    await connect();

    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (!user.password) {
      return NextResponse.json(
        {
          error:
            'This account uses Google sign-in. Please continue with Google.',
        },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const isMatch = await bcrypt.compare(parsed.data.password, user.password);

    if (!isMatch) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = await createSessionToken({
      userId: String(user._id),
      email: user.email,
    });

    const response = NextResponse.json(
      { user: sanitizeUser(user) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );

    setSessionCookie(response, token);

    return response;
  } catch (error) {
    return handleApiError(error, 'Failed to sign in.', 'Login');
  }
}
