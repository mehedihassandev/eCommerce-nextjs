import { NextResponse } from 'next/server';

import mongoose from 'mongoose';

import connect from '@/database/db';
import Order from '@/database/models/order';
import { handleApiError, PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';
import { getAuthenticatedUser } from '@/lib/auth';

type LeanRefundOrder = {
  _id: unknown;
  orderNumber: string;
  status: string;
  refundStatus?: string;
  activeRefundRequestId?: string | null;
  refundAmount?: number | null;
  refundReason?: string;
  refundRejectionNote?: string;
  refundedAt?: Date | null;
  updatedAt?: Date | null;
  pricing?: {
    orderTotal?: number;
    currency?: string;
  };
};

type RawRefundDoc = {
  refund_request_id?: string;
  order_id?: string;
  status?: string;
  amount?: number;
  currency?: string;
  reason?: string;
  reviewer_note?: string;
  reviewed_at?: Date | string | null;
  updated_at?: Date | string | null;
};

export async function GET() {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { authenticated: false, updates: [] },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const orders = await Order.find({
      userId: user.id,
      $or: [
        { status: 'refunded' },
        { refundStatus: { $in: ['pending_approval', 'refunded', 'rejected'] } },
      ],
    })
      .select(
        'orderNumber status refundStatus activeRefundRequestId refundAmount refundReason refundRejectionNote refundedAt updatedAt pricing.orderTotal pricing.currency',
      )
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean<LeanRefundOrder[]>();

    if (orders.length === 0) {
      return NextResponse.json(
        { authenticated: true, updates: [] },
        { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const orderNumbers = orders.map((o) => o.orderNumber);
    const latestRequestByOrder = new Map<string, RawRefundDoc>();

    const db = mongoose.connection.db;

    if (db) {
      const refundsCollectionName =
        process.env.MONGODB_REFUNDS_COLLECTION?.trim() || 'refund_requests';

      const refundDocs = await db
        .collection<RawRefundDoc>(refundsCollectionName)
        .find({ order_id: { $in: orderNumbers } })
        .sort({ updated_at: -1, created_at: -1 })
        .limit(50)
        .toArray();

      for (const doc of refundDocs) {
        if (doc.order_id && !latestRequestByOrder.has(doc.order_id)) {
          latestRequestByOrder.set(doc.order_id, doc);
        }
      }
    }

    const updates = orders.map((order) => {
      const latestReq = latestRequestByOrder.get(order.orderNumber);

      const effectiveRefundStatus =
        order.status === 'refunded' ? 'refunded' : order.refundStatus ?? 'none';

      return {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        refundStatus: effectiveRefundStatus,
        refundRequestId:
          order.activeRefundRequestId ?? latestReq?.refund_request_id ?? null,
        amount:
          order.refundAmount ??
          latestReq?.amount ??
          order.pricing?.orderTotal ??
          0,
        currency: latestReq?.currency ?? order.pricing?.currency ?? 'USD',
        reason: order.refundReason || latestReq?.reason || '',
        rejectionNote:
          order.refundRejectionNote || latestReq?.reviewer_note || '',
        refundedAt: order.refundedAt
          ? new Date(order.refundedAt).toISOString()
          : null,
        updatedAt: order.updatedAt
          ? new Date(order.updatedAt).toISOString()
          : latestReq?.updated_at
          ? new Date(latestReq.updated_at).toISOString()
          : null,
      };
    });

    return NextResponse.json(
      { authenticated: true, updates },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to check refund updates.',
      'Get refund updates',
    );
  }
}
