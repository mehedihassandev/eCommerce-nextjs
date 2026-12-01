export const ORDER_STATUS_VALUES = [
  'pending',
  'order_received',
  'placed',
  'processing',
  'shipped',
  'completed',
  'delivered',
  'cancelled',
  'refunded',
] as const;

export type OrderStatusValue = (typeof ORDER_STATUS_VALUES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatusValue, string> = {
  pending: 'Pending',
  order_received: 'Order Received',
  placed: 'Placed',
  processing: 'Processing',
  shipped: 'Shipped',
  completed: 'Completed',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

export const REFUND_STATUS_VALUES = [
  'none',
  'pending_approval',
  'refunded',
  'rejected',
] as const;

export type RefundStatusValue = (typeof REFUND_STATUS_VALUES)[number];

export const REFUND_STATUS_LABELS: Record<RefundStatusValue, string> = {
  none: 'None',
  pending_approval: 'Refund Pending Approval',
  refunded: 'Refunded',
  rejected: 'Refund Rejected',
};

export const formatRefundStatus = (status?: string | null): string => {
  if (!status || status === 'none') {
    return '';
  }

  const label = REFUND_STATUS_LABELS[status as RefundStatusValue];

  if (label) {
    return label;
  }

  return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ');
};

export const formatOrderStatus = (status?: string | null): string => {
  if (!status) {
    return 'Pending';
  }

  const label = ORDER_STATUS_LABELS[status as OrderStatusValue];

  if (label) {
    return label;
  }

  return status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ');
};

export const getOrderStatusBadgeClass = (status?: string | null): string => {
  switch (status) {
    case 'cancelled':
      return 'bg-red-100 text-red-700';
    case 'refunded':
      return 'bg-emerald-100 text-emerald-800';
    case 'shipped':
    case 'delivered':
    case 'completed':
      return 'bg-primary/15 text-primary';
    default:
      return 'bg-primary/15 text-primary';
  }
};

export const getRefundStatusBadgeClass = (status?: string | null): string => {
  switch (status) {
    case 'rejected':
      return 'bg-red-100 text-red-700';
    case 'refunded':
      return 'bg-emerald-100 text-emerald-800';
    default:
      return 'bg-amber-100 text-amber-800';
  }
};

export const roundCurrency = (amount: number): number =>
  Math.round(amount * 100) / 100;

/**
 * Adds business/working days (Mon-Fri) from a start date, skipping weekends.
 */
export const addWorkingDays = (startDate: Date, workingDays: number): Date => {
  const result = new Date(startDate.getTime());
  let remaining = workingDays;

  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();

    if (day !== 0 && day !== 6) {
      remaining -= 1;
    }
  }

  return result;
};

export const getDeliveryWindow = (placedAt = new Date()) => ({
  placedAt,
  estimatedDeliveryStart: addWorkingDays(placedAt, 3),
  estimatedDeliveryEnd: addWorkingDays(placedAt, 7),
});

export interface OrderPricingSummary {
  itemsTotal: number;
  shippingFee: number;
  tax: number;
  discount: number;
  orderTotal: number;
  currency: string;
  appliedPromoCode: string;
}

const VALID_PROMO_CODES: Record<string, number> = {
  SAVE10: 0.1,
  WELCOME10: 0.1,
};

export const calculateOrderSummary = (
  items: Array<{ unitPrice: number; quantity: number }>,
  promoCode?: string | null,
): OrderPricingSummary => {
  const itemsTotal = roundCurrency(
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  );

  if (itemsTotal <= 0) {
    return {
      itemsTotal: 0,
      shippingFee: 0,
      tax: 0,
      discount: 0,
      orderTotal: 0,
      currency: 'USD',
      appliedPromoCode: '',
    };
  }

  // Free delivery on orders $50+ matching storefront feature highlights.
  const shippingFee = itemsTotal >= 50 ? 0 : 5;
  const tax = roundCurrency(itemsTotal * 0.08);
  const normalizedCode = (promoCode ?? '').trim().toUpperCase();
  const discountRate = VALID_PROMO_CODES[normalizedCode] ?? 0;
  const discount = roundCurrency(itemsTotal * discountRate);

  const orderTotal = roundCurrency(
    Math.max(0, itemsTotal + shippingFee + tax - discount),
  );

  return {
    itemsTotal,
    shippingFee,
    tax,
    discount,
    orderTotal,
    currency: 'USD',
    appliedPromoCode: discountRate > 0 ? normalizedCode : '',
  };
};
