import { NextResponse } from 'next/server';

import connect from '@/database/db';
import AdminUser from '@/database/models/admin-user';
import {
  getAuthenticatedAdmin,
  isBootstrapAdminConfigured,
} from '@/lib/admin-auth';
import { PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();

    if (!admin) {
      await connect();
      const adminCount = await AdminUser.countDocuments();
      const setupRequired = adminCount === 0 && !isBootstrapAdminConfigured();

      return NextResponse.json(
        { error: 'Admin authentication required.', setupRequired },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { admin },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('Admin session check error:', error);

    return NextResponse.json(
      { error: 'Unable to verify admin session.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }
}
