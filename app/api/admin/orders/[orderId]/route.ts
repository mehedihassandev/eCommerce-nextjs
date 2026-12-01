import { NextResponse } from 'next/server';

import { Types } from 'mongoose';
import { z } from 'zod';

import connect from '@/database/db';
import Order from '@/database/models/order';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
  sanitizeOrderForClient,
} from '@/lib/api-response';
import { ORDER_STATUS_VALUES } from '@/lib/order-utils';

const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUS_VALUES),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const admin = await getAuthenticatedAdmin();

  if (!admin) {
    return NextResponse.json(
      { error: 'Admin access required.' },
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

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = updateOrderStatusSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? 'Invalid order status value.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const updatedOrder = await Order.findByIdAndUpdate(
      orderId,
      { status: parsed.data.status },
      { new: true, runValidators: true },
    )
      .select('-userId -__v')
      .lean<Record<string, unknown>>();

    if (!updatedOrder) {
      return NextResponse.json(
        { error: 'Order not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { order: sanitizeOrderForClient(updatedOrder) },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to update order status.',
      'Admin update order status',
    );
  }
}
