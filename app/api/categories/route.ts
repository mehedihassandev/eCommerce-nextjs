import { NextResponse } from 'next/server';

import { Types } from 'mongoose';

import connect from '@/database/db';
import Category from '@/database/models/category';
import { handleApiError, parseJsonBody } from '@/lib/api-response';
import { getAuthenticatedUser } from '@/lib/auth';

export const GET = async () => {
  try {
    await connect();

    const categories = await Category.find().select('-__v').lean();

    return NextResponse.json(categories, { status: 200 });
  } catch (error) {
    return handleApiError(
      error,
      'Failed to load categories.',
      'Get categories',
    );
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

    const newCategory = new Category(parsed.data);
    await newCategory.save();

    return NextResponse.json(
      {
        message: 'Category created successfully',
        category: newCategory,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to create category.',
      'Create category',
    );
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
    const { categoryId, ...updateData } = parsed.data as {
      categoryId?: string;
      [key: string]: unknown;
    };

    if (!categoryId || !Types.ObjectId.isValid(categoryId)) {
      return NextResponse.json(
        { error: 'Valid categoryId is required.' },
        { status: 400 },
      );
    }

    await connect();

    const updatedCategory = await Category.findByIdAndUpdate(
      categoryId,
      updateData,
      { new: true, runValidators: true },
    )
      .select('-__v')
      .lean();

    if (!updatedCategory) {
      return NextResponse.json(
        { message: 'Category not found' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        message: 'Category updated successfully',
        category: updatedCategory,
      },
      { status: 200 },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to update category.',
      'Update category',
    );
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
    const categoryId = searchParams.get('categoryId');

    if (!categoryId || !Types.ObjectId.isValid(categoryId)) {
      return NextResponse.json(
        { error: 'Valid categoryId is required.' },
        { status: 400 },
      );
    }

    await connect();

    const deletedCategory = await Category.findByIdAndDelete(categoryId)
      .select('-__v')
      .lean();

    if (!deletedCategory) {
      return NextResponse.json(
        { message: 'Category not found' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        message: 'Category deleted successfully',
        category: deletedCategory,
      },
      { status: 200 },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to delete category.',
      'Delete category',
    );
  }
};
