import { NextResponse } from 'next/server';

import { clearAdminSessionCookie } from '@/lib/admin-auth';
import { PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';

export async function POST() {
  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
  );

  clearAdminSessionCookie(response);

  return response;
}
