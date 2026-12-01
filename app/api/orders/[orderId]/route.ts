import { NextResponse } from 'next/server';

import { Types } from 'mongoose';

import connect from '@/database/db';
import Order from '@/database/models/order';
import {
  handleApiError,
  PRIVATE_NO_STORE_HEADERS,
  sanitizeOrderForClient,
} from '@/lib/api-response';
import { getAuthenticatedUser } from '@/lib/auth';

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required to view order details.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { orderId } = await context.params;

  if (!orderId || !Types.ObjectId.isValid(orderId)) {
    return NextResponse.json(
      { error: 'Invalid order ID.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const order = await Order.findOne({
      _id: orderId,
      userId: user.id,
    })
      .select('-userId -__v')
      .lean<Record<string, unknown>>();

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { order: sanitizeOrderForClient(order) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to load order.', 'Get order');
  }
}
