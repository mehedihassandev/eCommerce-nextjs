import { NextResponse } from 'next/server';

import { Types } from 'mongoose';

import connect from '@/database/db';
import Category from '@/database/models/category';
import Product from '@/database/models/product';
import { handleApiError } from '@/lib/api-response';

export const GET = async (
  _request: Request,
  context: { params: Promise<{ product: string }> },
) => {
  const { product: productId } = await context.params;

  try {
    if (!productId || !Types.ObjectId.isValid(productId)) {
      return NextResponse.json(
        { message: 'Invalid product ID.' },
        { status: 400 },
      );
    }

    await connect();

    const product = await Product.findById(productId)
      .select('-review.reviewerEmail -__v')
      .populate({
        path: 'categories',
        model: Category,
        select: 'name lifecycleStatus',
      })
      .lean();

    if (!product) {
      return NextResponse.json(
        { message: 'Product not found.' },
        { status: 404 },
      );
    }

    return NextResponse.json(product, { status: 200 });
  } catch (error) {
    return handleApiError(error, 'Failed to load product.', 'Get product');
  }
};
