import { NextResponse } from 'next/server';

import connect from '@/database/db';
import AdminInvite from '@/database/models/admin-invite';
import AdminUser from '@/database/models/admin-user';
import { getAuthenticatedAdmin, sanitizeAdminUser } from '@/lib/admin-auth';
import { handleApiError, PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';

export async function GET() {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const [adminDocs, inviteDocs] = await Promise.all([
      AdminUser.find()
        .select('-password')
        .sort({ createdAt: 1 })
        .lean<Array<Parameters<typeof sanitizeAdminUser>[0]>>(),
      AdminInvite.find()
        .select('-tokenHash')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean<
          Array<{
            _id: unknown;
            email: string;
            name: string;
            role: 'super_admin' | 'admin';
            invitedByEmail: string;
            status: 'pending' | 'accepted' | 'revoked';
            expiresAt: Date;
            acceptedAt?: Date | null;
            createdAt?: Date;
          }>
        >(),
    ]);

    const now = Date.now();

    return NextResponse.json(
      {
        inviteOnly: true,
        admins: adminDocs.map(sanitizeAdminUser),
        invites: inviteDocs.map((inv) => ({
          id: String(inv._id),
          email: inv.email,
          name: inv.name,
          role: inv.role,
          invitedByEmail: inv.invitedByEmail,
          status:
            inv.status === 'pending' && new Date(inv.expiresAt).getTime() <= now
              ? 'expired'
              : inv.status,
          expiresAt: inv.expiresAt,
          acceptedAt: inv.acceptedAt ?? null,
          createdAt: inv.createdAt,
        })),
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to load admin team.',
      'Admin get team',
    );
  }
}
