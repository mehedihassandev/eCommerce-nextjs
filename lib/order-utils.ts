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
