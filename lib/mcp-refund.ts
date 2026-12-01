export interface McpRefundRequestRecord {
  refund_request_id: string;
  order_id: string;
  amount: number;
  currency: string;
  reason: string;
  requested_by: string;
  status: 'pending_approval' | 'approved' | 'rejected' | string;
  within_refund_window?: boolean;
  order_age_days?: number | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  reviewer_note?: string;
  created_at?: string;
  updated_at?: string;
}

export interface SubmitMcpRefundResponse {
  success: boolean;
  already_pending?: boolean;
  refund_executed: boolean;
  status?: string;
  slack_notified?: boolean;
  slack_error?: string | null;
  refund_request?: McpRefundRequestRecord;
  message?: string;
  error?: string;
}

export interface GetMcpRefundStatusResponse {
  refund_requests: McpRefundRequestRecord[];
  count: number;
  error?: string | null;
}

const getMcpWebhookConfig = () => {
  const baseUrl = (
    process.env.MCP_WEBHOOK_URL || 'http://127.0.0.1:8081'
  ).replace(/\/+$/, '');
  const apiToken = (process.env.MCP_WEBHOOK_API_TOKEN || '').trim();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (apiToken) {
    headers.Authorization = `Bearer ${apiToken}`;
  }

  return { baseUrl, headers };
};

export const sanitizeRefundForClient = (
  record?: McpRefundRequestRecord | null,
) => {
  if (!record) return null;

  return {
    refundRequestId: record.refund_request_id,
    orderNumber: record.order_id,
    amount: record.amount,
    currency: record.currency,
    reason: record.reason,
    status: record.status,
    withinRefundWindow: record.within_refund_window ?? null,
    orderAgeDays: record.order_age_days ?? null,
    reviewedBy: record.reviewed_by ?? null,
    reviewedAt: record.reviewed_at ?? null,
    reviewerNote: record.reviewer_note ?? '',
    createdAt: record.created_at ?? null,
    updatedAt: record.updated_at ?? null,
  };
};

export async function submitRefundRequestToMcp(params: {
  orderId: string;
  customerEmail?: string;
  reason: string;
  requestedBy: string;
  amount?: number;
}): Promise<{
  ok: boolean;
  statusCode: number;
  data: SubmitMcpRefundResponse;
}> {
  const { baseUrl, headers } = getMcpWebhookConfig();

  try {
    const res = await fetch(`${baseUrl}/api/refund-requests`, {
      method: 'POST',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        order_id: params.orderId,
        customer_email: params.customerEmail ?? '',
        reason: params.reason,
        requested_by: params.requestedBy,
        ...(params.amount !== undefined ? { amount: params.amount } : {}),
      }),
    });

    const data = (await res
      .json()
      .catch(() => ({}))) as Partial<SubmitMcpRefundResponse>;

    return {
      ok: res.ok && Boolean(data.success),
      statusCode: res.status,
      data: {
        success: Boolean(data.success),
        already_pending: Boolean(data.already_pending),
        refund_executed: Boolean(data.refund_executed),
        status: data.status,
        slack_notified: data.slack_notified,
        slack_error: data.slack_error ?? null,
        refund_request: data.refund_request,
        message: data.message,
        error:
          data.error ||
          (!res.ok
            ? `MCP refund service error (HTTP ${res.status}).`
            : undefined),
      },
    };
  } catch (error) {
    console.error('submitRefundRequestToMcp failed:', error);

    return {
      ok: false,
      statusCode: 503,
      data: {
        success: false,
        refund_executed: false,
        error:
          'Refund approval service is currently unreachable. Please try again shortly.',
      },
    };
  }
}

export async function getRefundStatusFromMcp(params: {
  refundRequestId?: string;
  orderId?: string;
}): Promise<{
  ok: boolean;
  statusCode: number;
  data: GetMcpRefundStatusResponse;
}> {
  const { baseUrl, headers } = getMcpWebhookConfig();

  const url = params.refundRequestId?.trim()
    ? `${baseUrl}/api/refund-requests/${encodeURIComponent(
        params.refundRequestId.trim(),
      )}`
    : `${baseUrl}/api/refund-requests?order_id=${encodeURIComponent(
        (params.orderId ?? '').trim(),
      )}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    const data = (await res
      .json()
      .catch(() => ({}))) as Partial<GetMcpRefundStatusResponse>;

    return {
      ok: res.ok,
      statusCode: res.status,
      data: {
        refund_requests: Array.isArray(data.refund_requests)
          ? data.refund_requests
          : [],
        count: typeof data.count === 'number' ? data.count : 0,
        error: data.error ?? null,
      },
    };
  } catch (error) {
    console.error('getRefundStatusFromMcp failed:', error);

    return {
      ok: false,
      statusCode: 503,
      data: {
        refund_requests: [],
        count: 0,
        error:
          'Refund approval service is currently unreachable. Please try again shortly.',
      },
    };
  }
}
