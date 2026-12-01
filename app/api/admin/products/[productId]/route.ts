import { NextResponse } from 'next/server';

import { Types } from 'mongoose';
import { z } from 'zod';

import connect from '@/database/db';
import Category from '@/database/models/category';
import Product from '@/database/models/product';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';

const updateProductStatusSchema = z
  .object({
    lifecycleStatus: z.enum(['active', 'inactive', 'archived']).optional(),
    isSellable: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.lifecycleStatus !== undefined || data.isSellable !== undefined,
    { message: 'Provide lifecycleStatus or isSellable to update.' },
  );

export async function PATCH(
  req: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { productId } = await context.params;

  if (!productId || !Types.ObjectId.isValid(productId)) {
    return NextResponse.json(
      { error: 'Invalid product ID.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = updateProductStatusSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? 'Invalid product status data.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const updates: Record<string, unknown> = {};

    if (parsed.data.lifecycleStatus !== undefined) {
      updates.lifecycleStatus = parsed.data.lifecycleStatus;
    }

    if (parsed.data.isSellable !== undefined) {
      updates.isSellable = parsed.data.isSellable;
    }

    await connect();

    const updatedProduct = await Product.findByIdAndUpdate(productId, updates, {
      new: true,
    })
      .select(
        'name brand version lifecycleStatus isSellable image price.totalAmount categories createdAt updatedAt',
      )
      .populate({ path: 'categories', model: Category, select: 'name' })
      .lean();

    if (!updatedProduct) {
      return NextResponse.json(
        { error: 'Product not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { product: updatedProduct },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to update product status.',
      'Admin update product status',
    );
  }
}
