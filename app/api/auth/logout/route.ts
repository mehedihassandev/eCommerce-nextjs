import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';
import { clearSessionCookie } from '@/lib/auth';

export async function POST() {
  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
  );

  clearSessionCookie(response);

  return response;
}
