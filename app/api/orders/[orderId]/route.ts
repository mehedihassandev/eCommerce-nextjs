import { NextResponse } from 'next/server';

import { Types } from 'mongoose';

import connect from '@/database/db';
import Order from '@/database/models/order';
import { getAuthenticatedUser } from '@/lib/auth';

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required to view order details.' },
      { status: 401 },
    );
  }

  const { orderId } = await context.params;

  if (!orderId || !Types.ObjectId.isValid(orderId)) {
    return NextResponse.json({ error: 'Invalid order ID.' }, { status: 400 });
  }

  try {
    await connect();

    const order = await Order.findOne({
      _id: orderId,
      userId: user.id,
    }).lean();

    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    console.error('Get order error:', error);

    return NextResponse.json(
      { error: 'Failed to load order.' },
      { status: 500 },
    );
  }
}
