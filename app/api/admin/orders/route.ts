import { NextResponse } from 'next/server';

import connect from '@/database/db';
import Order from '@/database/models/order';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import {
  handleApiError,
  PRIVATE_NO_STORE_HEADERS,
  sanitizeOrderForClient,
} from '@/lib/api-response';
import { ORDER_STATUS_VALUES, OrderStatusValue } from '@/lib/order-utils';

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
    const statusParam = searchParams.get('status')?.trim() ?? '';
    const queryParam = searchParams.get('q')?.trim() ?? '';

    await connect();

    const filter: Record<string, unknown> = {};

    if (
      statusParam &&
      statusParam !== 'all' &&
      (ORDER_STATUS_VALUES as readonly string[]).includes(statusParam)
    ) {
      filter.status = statusParam as OrderStatusValue;
    }

    if (queryParam) {
      const safe = escapeRegex(queryParam);
      filter.$or = [
        { orderNumber: { $regex: safe, $options: 'i' } },
        { 'items.name': { $regex: safe, $options: 'i' } },
        { 'shippingAddress.firstName': { $regex: safe, $options: 'i' } },
        { 'shippingAddress.lastName': { $regex: safe, $options: 'i' } },
      ];
    }

    const [orders, statusCountsRaw, totalRevenueAgg] = await Promise.all([
      Order.find(filter)
        .select('-userId -__v')
        .sort({ placedAt: -1 })
        .limit(100)
        .lean<Array<Record<string, unknown>>>(),
      Order.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Order.aggregate<{ totalRevenue: number }>([
        { $match: { status: { $nin: ['cancelled', 'refunded'] } } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$pricing.orderTotal' },
          },
        },
      ]),
    ]);

    const statusCounts: Record<string, number> = {};
    let totalOrders = 0;

    for (const row of statusCountsRaw) {
      statusCounts[row._id] = row.count;
      totalOrders += row.count;
    }

    return NextResponse.json(
      {
        orders: orders.map((order) => sanitizeOrderForClient(order)),
        stats: {
          totalOrders,
          statusCounts,
          totalRevenue: Number(
            (totalRevenueAgg[0]?.totalRevenue ?? 0).toFixed(2),
          ),
        },
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to load orders.', 'Admin get orders');
  }
}
