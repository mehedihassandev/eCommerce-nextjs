import { NextResponse } from 'next/server';

import { Types } from 'mongoose';
import { z } from 'zod';

import connect from '@/database/db';
import AdminUser from '@/database/models/admin-user';
import { getAuthenticatedAdmin, sanitizeAdminUser } from '@/lib/admin-auth';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';

const updateAdminMemberSchema = z
  .object({
    status: z.enum(['active', 'suspended']).optional(),
    role: z.enum(['admin', 'super_admin']).optional(),
  })
  .refine((data) => data.status !== undefined || data.role !== undefined, {
    message: 'Provide status or role to update.',
  });

export async function PATCH(
  req: Request,
  context: { params: Promise<{ adminId: string }> },
) {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (admin.role !== 'super_admin') {
    return NextResponse.json(
      { error: 'Only super admins can modify admin accounts.' },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { adminId } = await context.params;

  if (!adminId || !Types.ObjectId.isValid(adminId)) {
    return NextResponse.json(
      { error: 'Invalid admin ID.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (adminId === admin.id) {
    return NextResponse.json(
      { error: 'You cannot modify or suspend your own admin account.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = updateAdminMemberSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? 'Invalid admin update payload.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const updated = await AdminUser.findByIdAndUpdate(adminId, parsed.data, {
      new: true,
    })
      .select('-password')
      .lean<Parameters<typeof sanitizeAdminUser>[0]>();

    if (!updated) {
      return NextResponse.json(
        { error: 'Admin account not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { admin: sanitizeAdminUser(updated) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to update admin account.',
      'Admin update member',
    );
  }
}
