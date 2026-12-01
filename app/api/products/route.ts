import { NextResponse } from 'next/server';

import { Types } from 'mongoose';

import connect from '@/database/db';
import Category from '@/database/models/category';
import Product from '@/database/models/product';
import { handleApiError, parseJsonBody } from '@/lib/api-response';
import { getAuthenticatedUser } from '@/lib/auth';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const GET = async (request: Request) => {
  try {
    await connect();

    const { searchParams } = new URL(request.url);
    const categoryId = searchParams.get('categoryId');
    const categoryName = searchParams.get('categoryName');
    const limit = searchParams.get('limit');
    const offset = searchParams.get('offset');
    const name = searchParams.get('name');
    const brand = searchParams.get('brand');
    const minPrice = searchParams.get('minPrice');
    const maxPrice = searchParams.get('maxPrice');
    const isLatestFirst = searchParams.get('isLatestFirst') === 'true';
    const sort = searchParams.get('sort');

    if (!limit || !offset) {
      return NextResponse.json(
        { message: 'limit and offset are required query parameters' },
        { status: 400 },
      );
    }

    const parsedLimit = Number.parseInt(limit, 10);
    const parsedOffset = Number.parseInt(offset, 10);

    if (
      Number.isNaN(parsedLimit) ||
      Number.isNaN(parsedOffset) ||
      parsedLimit < 1 ||
      parsedOffset < 0
    ) {
      return NextResponse.json(
        { message: 'Invalid limit or offset query parameter' },
        { status: 400 },
      );
    }

    const limitValue = Math.min(parsedLimit, 100);
    const offsetValue = parsedOffset;

    const query: Record<string, unknown> = {};

    if (categoryId || categoryName) {
      const categoryQuery: Array<Record<string, unknown>> = [];

      if (categoryId) {
        if (!Types.ObjectId.isValid(categoryId)) {
          return NextResponse.json(
            { message: 'Invalid category ID' },
            { status: 400 },
          );
        }

        categoryQuery.push({ _id: new Types.ObjectId(categoryId) });
      }

      if (categoryName) {
        categoryQuery.push({ name: categoryName.trim() });
      }

      const categories = await Category.find({ $or: categoryQuery }).select(
        '_id',
      );

      const categoryIds = categories.map((category) => category._id);

      query.categories = { $in: categoryIds };
    }

    if (name && name.trim()) {
      query.name = { $regex: escapeRegex(name.trim()), $options: 'i' };
    }

    if (minPrice || maxPrice) {
      const priceFilter: Record<string, number> = {};
      const parsedMin = minPrice ? Number.parseFloat(minPrice) : Number.NaN;
      const parsedMax = maxPrice ? Number.parseFloat(maxPrice) : Number.NaN;

      if (!Number.isNaN(parsedMin) && parsedMin >= 0) {
        priceFilter.$gte = parsedMin;
      }

      if (!Number.isNaN(parsedMax) && parsedMax >= 0) {
        priceFilter.$lte = parsedMax;
      }

      if (Object.keys(priceFilter).length > 0) {
        query['price.totalAmount.value'] = priceFilter;
      }
    }

    if (brand && brand.trim()) {
      query.brand = { $regex: escapeRegex(brand.trim()), $options: 'i' };
    }

    const totalCount = await Product.countDocuments(query);

    let productsQuery = Product.find(query)
      .select('-review.reviewerEmail -__v')
      .populate({
        path: 'categories',
        model: Category,
        select: 'name lifecycleStatus',
      })
      .skip(offsetValue)
      .limit(limitValue);

    if (isLatestFirst) {
      productsQuery = productsQuery.sort({ createdAt: -1 });
    } else if (sort === 'priceAsc') {
      productsQuery = productsQuery.sort({ 'price.totalAmount.value': 1 });
    } else if (sort === 'priceDesc') {
      productsQuery = productsQuery.sort({ 'price.totalAmount.value': -1 });
    } else {
      productsQuery = productsQuery.sort({ createdAt: 1 });
    }

    const products = await productsQuery.lean();

    return NextResponse.json(
      { products, totalCount, limit: limitValue, offset: offsetValue },
      { status: 200 },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to load products.', 'Get products');
  }
};

export const POST = async (request: Request) => {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    );
  }

  const parsed = await parseJsonBody(request);

  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    await connect();

    const newProduct = new Product(parsed.data);
    await newProduct.save();

    const safeProduct = await Product.findById(newProduct._id)
      .select('-review.reviewerEmail -__v')
      .lean();

    return NextResponse.json(
      {
        message: 'Product created successfully',
        product: safeProduct,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to create product.', 'Create product');
  }
};

export const PATCH = async (request: Request) => {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    );
  }

  const parsed = await parseJsonBody(request);

  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const { productId, ...updateData } = parsed.data as {
      productId?: string;
      [key: string]: unknown;
    };

    if (!productId || !Types.ObjectId.isValid(productId)) {
      return NextResponse.json(
        { error: 'Valid productId is required.' },
        { status: 400 },
      );
    }

    await connect();

    const updatedProduct = await Product.findByIdAndUpdate(
      productId,
      updateData,
      { new: true, runValidators: true },
    )
      .select('-review.reviewerEmail -__v')
      .lean();

    if (!updatedProduct) {
      return NextResponse.json(
        { message: 'Product not found' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        message: 'Product updated successfully',
        product: updatedProduct,
      },
      { status: 200 },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to update product.', 'Update product');
  }
};

export const DELETE = async (request: Request) => {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get('productId');

    if (!productId || !Types.ObjectId.isValid(productId)) {
      return NextResponse.json(
        { error: 'Valid productId is required.' },
        { status: 400 },
      );
    }

    await connect();

    const deletedProduct = await Product.findByIdAndDelete(productId)
      .select('-review.reviewerEmail -__v')
      .lean();

    if (!deletedProduct) {
      return NextResponse.json(
        { message: 'Product not found' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        message: 'Product deleted successfully',
        product: deletedProduct,
      },
      { status: 200 },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to delete product.', 'Delete product');
  }
};
