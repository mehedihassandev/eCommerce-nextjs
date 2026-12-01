import { NextResponse } from 'next/server';

import crypto from 'crypto';
import { Types } from 'mongoose';
import { z } from 'zod';

import connect from '@/database/db';
import Order from '@/database/models/order';
import Product from '@/database/models/product';
import User from '@/database/models/user';
import {
  handleApiError,
  parseJsonBody,
  PRIVATE_NO_STORE_HEADERS,
  sanitizeOrderForClient,
} from '@/lib/api-response';
import { getAuthenticatedUser } from '@/lib/auth';
import {
  calculateOrderSummary,
  getDeliveryWindow,
  roundCurrency,
} from '@/lib/order-utils';

const ALLOWED_PAYMENT_METHODS = [
  'Credit/Debit Card',
  'bKash',
  'Nagad',
  'Cash On Delivery',
] as const;

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1, 'Cart cannot be empty.'),
  shippingAddress: z.object({
    firstName: z.string().trim().min(1, 'First name is required.'),
    lastName: z.string().trim().min(1, 'Last name is required.'),
    email: z.string().trim().email('Valid email is required.'),
    phone: z.string().trim().min(4, 'Phone number is required.'),
    address: z.string().trim().min(3, 'Address is required.'),
    state: z.string().trim().min(1, 'State/City is required.'),
    zip: z.string().trim().min(2, 'ZIP/Postal code is required.'),
    country: z.string().trim().min(1, 'Country is required.'),
  }),
  paymentMethod: z.enum(ALLOWED_PAYMENT_METHODS),
  promoCode: z.string().trim().max(40).optional(),
});

type LeanOrderProduct = {
  _id: unknown;
  name: string;
  brand: string;
  isSellable?: boolean | null;
  image?: { absUrl?: string };
  specifications?: { color?: string | null };
  price?: {
    totalAmount?: { unit?: string; value?: number };
  };
};

export async function GET() {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'Authentication required to view orders.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  try {
    await connect();

    const orders = await Order.find({ userId: user.id })
      .select('-userId -shippingAddress -__v')
      .sort({ placedAt: -1 })
      .lean();

    return NextResponse.json(
      { orders },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to load orders.', 'Get orders');
  }
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser();

  if (!user) {
    return NextResponse.json(
      { error: 'You must be logged in to place an order.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const parsed = createOrderSchema.safeParse(parsedBody.data);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid order data.' },
        { status: 400 },
      );
    }

    const { items, shippingAddress, paymentMethod, promoCode } = parsed.data;

    for (const item of items) {
      if (!Types.ObjectId.isValid(item.productId)) {
        return NextResponse.json(
          { error: 'One or more cart items are invalid.' },
          { status: 400 },
        );
      }
    }

    await connect();

    const productIds = items.map((item) => new Types.ObjectId(item.productId));

    const dbProducts = await Product.find({
      _id: { $in: productIds },
      lifecycleStatus: 'active',
    }).lean<LeanOrderProduct[]>();

    const productMap = new Map(dbProducts.map((p) => [String(p._id), p]));

    const orderItems = [];

    for (const requested of items) {
      const dbProduct = productMap.get(requested.productId);

      if (!dbProduct || dbProduct.isSellable === false) {
        return NextResponse.json(
          {
            error: `Product ${requested.productId} is unavailable or out of stock.`,
          },
          { status: 400 },
        );
      }

      const unitPrice = dbProduct.price?.totalAmount?.value;

      if (typeof unitPrice !== 'number' || unitPrice < 0) {
        return NextResponse.json(
          { error: `Invalid pricing for ${dbProduct.name}.` },
          { status: 400 },
        );
      }

      orderItems.push({
        productId: dbProduct._id,
        name: dbProduct.name,
        brand: dbProduct.brand,
        imageUrl: dbProduct.image?.absUrl ?? '',
        color: dbProduct.specifications?.color ?? '',
        quantity: requested.quantity,
        unitPrice,
        lineTotal: roundCurrency(unitPrice * requested.quantity),
        currency: dbProduct.price?.totalAmount?.unit ?? 'USD',
      });
    }

    const pricing = calculateOrderSummary(orderItems, promoCode);

    const { placedAt, estimatedDeliveryStart, estimatedDeliveryEnd } =
      getDeliveryWindow(new Date());

    const dateStamp = placedAt.toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const orderNumber = `ORD-${dateStamp}-${suffix}`;

    const createdOrder = await Order.create({
      orderNumber,
      userId: user.id,
      items: orderItems,
      shippingAddress,
      paymentMethod,
      promoCode: pricing.appliedPromoCode,
      pricing: {
        itemsTotal: pricing.itemsTotal,
        shippingFee: pricing.shippingFee,
        tax: pricing.tax,
        discount: pricing.discount,
        orderTotal: pricing.orderTotal,
        currency: pricing.currency,
      },
      status: 'placed',
      placedAt,
      estimatedDeliveryStart,
      estimatedDeliveryEnd,
    });

    // Persist user contact & shipping details onto the user record in MongoDB.
    await User.findByIdAndUpdate(user.id, {
      name:
        user.name || `${shippingAddress.firstName} ${shippingAddress.lastName}`,
      phone: shippingAddress.phone,
      shippingAddress: {
        firstName: shippingAddress.firstName,
        lastName: shippingAddress.lastName,
        address: shippingAddress.address,
        state: shippingAddress.state,
        zip: shippingAddress.zip,
        country: shippingAddress.country,
      },
    });

    return NextResponse.json(
      {
        order: sanitizeOrderForClient(
          createdOrder.toObject() as unknown as Record<string, unknown>,
        ),
      },
      { status: 201, headers: PRIVATE_NO_STORE_HEADERS },
    );
  } catch (error) {
    return handleApiError(error, 'Failed to place order.', 'Create order');
  }
}
