import { NextResponse } from 'next/server';

import { Types } from 'mongoose';
import { z } from 'zod';

import connect from '@/database/db';
import Order from '@/database/models/order';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
} from '@/lib/api-response';
import { getAuthenticatedUser } from '@/lib/auth';
import {
  getRefundStatusFromMcp,
  sanitizeRefundForClient,
  submitRefundRequestToMcp,
} from '@/lib/mcp-refund';

const refundRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Please provide a brief reason (at least 3 characters).')
    .max(500, 'Refund reason must be 500 characters or fewer.'),
});

type LeanCustomerOrder = {
  _id: unknown;
  orderNumber: string;
  status: string;
  refundStatus?: string;
  activeRefundRequestId?: string | null;
  shippingAddress?: {
    email?: string;
  };
};

const findCustomerOrder = async (orderIdOrNumber: string, userId: string) => {
  const cleaned = orderIdOrNumber.trim();
  const idClauses: Array<Record<string, unknown>> = [{ orderNumber: cleaned }];

  if (Types.ObjectId.isValid(cleaned)) {
    idClauses.unshift({ _id: new Types.ObjectId(cleaned) });
  }

  return Order.findOne({
    userId,
    $or: idClauses,
  })
    .select(
      'orderNumber status refundStatus activeRefundRequestId shippingAddress.email',
    )
    .lean<LeanCustomerOrder>();
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required to view refund status.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { orderId } = await context.params;

  if (!orderId?.trim()) {
    return NextResponse.json(
      { error: 'Order ID is required.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const order = await findCustomerOrder(orderId, user.id);

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const mcpRes = await getRefundStatusFromMcp({ orderId: order.orderNumber });

    return NextResponse.json(
      {
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        refundStatus: order.refundStatus ?? 'none',
        activeRefundRequestId: order.activeRefundRequestId ?? null,
        refundRequests: mcpRes.ok
          ? mcpRes.data.refund_requests
              .map(sanitizeRefundForClient)
              .filter(Boolean)
          : [],
        mcpReachable: mcpRes.ok,
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to load refund status.',
      'Get order refund status',
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required to request a refund.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const { orderId } = await context.params;

  if (!orderId?.trim()) {
    return NextResponse.json(
      { error: 'Order ID is required.' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = refundRequestSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Invalid refund request.',
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    await connect();

    const order = await findCustomerOrder(orderId, user.id);

    if (!order) {
      return NextResponse.json(
        { error: 'Order not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (order.status === 'refunded' || order.refundStatus === 'refunded') {
      return NextResponse.json(
        { error: 'This order has already been refunded.' },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    if (order.status === 'cancelled') {
      return NextResponse.json(
        { error: 'Cancelled orders cannot be refunded.' },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const mcpRes = await submitRefundRequestToMcp({
      orderId: order.orderNumber,
      customerEmail: order.shippingAddress?.email || user.email,
      reason: parsed.data.reason,
      requestedBy: 'nextjs-web',
    });

    if (!mcpRes.ok) {
      return NextResponse.json(
        {
          error: mcpRes.data.error ?? 'Failed to submit refund request.',
        },
        {
          status: mcpRes.statusCode >= 500 ? 502 : mcpRes.statusCode || 400,
          headers: PRIVATE_NO_STORE_HEADERS,
        },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        alreadyPending: Boolean(mcpRes.data.already_pending),
        refundExecuted: false,
        status: mcpRes.data.status ?? 'pending_approval',
        slackNotified: Boolean(mcpRes.data.slack_notified),
        refundRequest: sanitizeRefundForClient(mcpRes.data.refund_request),
        message:
          mcpRes.data.message ?? 'Refund request submitted for team approval.',
      },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(
      error,
      'Failed to submit refund request.',
      'Submit order refund request',
    );
  }
}
