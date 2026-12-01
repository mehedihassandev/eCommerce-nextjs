import { NextResponse } from 'next/server';

import connect from '@/database/db';
import Category from '@/database/models/category';
import Product from '@/database/models/product';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { handleApiError, PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function GET(req: Request) {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q')?.trim() ?? '';

    await connect();

    const filter: Record<string, unknown> = {};

    if (q) {
      const safe = escapeRegex(q);
      filter.$or = [
        { name: { $regex: safe, $options: 'i' } },
        { brand: { $regex: safe, $options: 'i' } },
        { version: { $regex: safe, $options: 'i' } },
      ];
    }

    const products = await Product.find(filter)
      .select(
        'name brand version lifecycleStatus isSellable image price.totalAmount categories createdAt updatedAt',
      )
      .populate({ path: 'categories', model: Category, select: 'name' })
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();

    return NextResponse.json(
      { products },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to load products.',
      'Admin get products',
    );
  }
}
