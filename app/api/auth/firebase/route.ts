import { NextResponse } from 'next/server';

import { createRemoteJWKSet, jwtVerify } from 'jose';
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
  sanitizeUser,
  setSessionCookie,
} from '@/lib/auth';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
  ),
);

const firebaseLoginSchema = z.object({
  idToken: z.string().min(10, 'Firebase ID token is required.'),
});

interface FirebaseTokenClaims {
  sub?: string;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  firebase?: {
    sign_in_provider?: string;
  };
}

const verifyFirebaseIdToken = async (
  idToken: string,
  projectId: string,
): Promise<FirebaseTokenClaims> => {
  const { payload } = await jwtVerify(idToken, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  const claims = payload as FirebaseTokenClaims;
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (
    !claims.sub ||
    typeof claims.sub !== 'string' ||
    claims.sub.length > 128
  ) {
    throw new Error('Invalid Firebase token subject.');
  }

  if (
    typeof claims.auth_time !== 'number' ||
    claims.auth_time > nowSeconds + 60
  ) {
    throw new Error('Invalid Firebase authentication time.');
  }

  if (claims.firebase?.sign_in_provider !== 'google.com') {
    throw new Error('Only Google sign-in via Firebase is supported.');
  }

  if (!claims.email || claims.email_verified === false) {
    throw new Error('A verified Google email address is required.');
  }

  return claims;
};

export async function POST(req: Request) {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();

  if (!projectId) {
    return NextResponse.json(
      {
        error:
          'Firebase Authentication is not configured yet. Add NEXT_PUBLIC_FIREBASE_* values to .env.',
      },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = firebaseLoginSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            'Invalid authentication payload.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    let claims: FirebaseTokenClaims;

    try {
      claims = await verifyFirebaseIdToken(parsed.data.idToken, projectId);
    } catch {
      return NextResponse.json(
        { error: 'Unable to verify Google sign-in token. Please try again.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const uid = claims.sub as string;
    const email = (claims.email as string).toLowerCase();

    await connect();

    let user = await User.findOne({
      $or: [{ firebaseUid: uid }, { googleId: uid }, { email }],
    });

    if (user) {
      user.firebaseUid = uid;
      user.googleId = uid;

      if (!user.username) {
        user.username = await generateUniqueUsername(
          email.split('@')[0] || claims.name || 'user',
        );
      }

      if (!user.name && claims.name) {
        user.name = claims.name;
      }

      if (claims.picture) {
        user.avatar = claims.picture;
      }

      user.lastLoginAt = new Date();
      await user.save();
    } else {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const username = await generateUniqueUsername(
          email.split('@')[0] || claims.name || 'user',
        );

        try {
          user = await User.create({
            email,
            username,
            name: claims.name ?? '',
            avatar: claims.picture ?? '',
            provider: 'google',
            googleId: uid,
            firebaseUid: uid,
            lastLoginAt: new Date(),
          });
          break;
        } catch (createError) {
          if (isDuplicateKeyError(createError, 'username') && attempt < 2) {
            continue;
          }

          if (isDuplicateKeyError(createError, 'email')) {
            user = await User.findOne({ email });
            if (user) {
              user.firebaseUid = uid;
              user.googleId = uid;
              user.lastLoginAt = new Date();
              await user.save();
              break;
            }
          }

          throw createError;
        }
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Unable to complete Firebase Google sign-in.' },
        { status: 500 },
      );
    }

    const sessionToken = await createSessionToken({
      userId: String(user._id),
      email: user.email,
    });

    const response = NextResponse.json(
      { user: sanitizeUser(user) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );

    setSessionCookie(response, sessionToken);

    return response;
  } catch (error) {
    return handleApiError(
      error,
      'Failed to authenticate with Firebase.',
      'Firebase auth',
    );
  }
}
