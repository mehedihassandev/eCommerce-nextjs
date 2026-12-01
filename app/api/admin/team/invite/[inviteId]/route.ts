import { NextResponse } from 'next/server';

import { Types } from 'mongoose';

import connect from '@/database/db';
import AdminInvite from '@/database/models/admin-invite';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { handleApiError, PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ inviteId: string }> },
) {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { inviteId } = await context.params;

  if (!inviteId || !Types.ObjectId.isValid(inviteId)) {
    return NextResponse.json(
      { error: 'Invalid invitation ID.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const revoked = await AdminInvite.findOneAndUpdate(
      { _id: inviteId, status: 'pending' },
      { status: 'revoked' },
      { new: true },
    )
      .select('-tokenHash')
      .lean();

    if (!revoked) {
      return NextResponse.json(
        { error: 'Pending invitation not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { ok: true },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to revoke invitation.',
      'Admin revoke invite',
    );
  }
}
