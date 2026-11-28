import { NextResponse } from 'next/server';

import bcrypt from 'bcryptjs';
import { z } from 'zod';

import connect from '@/database/db';
import User from '@/database/models/user';
import { createSessionToken, sanitizeUser, setSessionCookie } from '@/lib/auth';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid credentials.' },
        { status: 400 },
      );
    }

    const email = parsed.data.email.toLowerCase();

    await connect();

    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 },
      );
    }

    if (!user.password) {
      return NextResponse.json(
        {
          error:
            'This account uses Google sign-in. Please continue with Google.',
        },
        { status: 401 },
      );
    }

    const isMatch = await bcrypt.compare(parsed.data.password, user.password);

    if (!isMatch) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 },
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
      { status: 200 },
    );

    setSessionCookie(response, token);

    return response;
  } catch (error) {
    console.error('Login error:', error);

    return NextResponse.json({ error: 'Failed to sign in.' }, { status: 500 });
  }
}
