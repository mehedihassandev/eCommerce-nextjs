import { NextResponse } from 'next/server';

import { google } from '@ai-sdk/google';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  tool,
  toUIMessageStream,
  UIMessage,
} from 'ai';
import { Types } from 'mongoose';
import { z } from 'zod';

import connect from '@/database/db';
import Category from '@/database/models/category';
import Order from '@/database/models/order';
import Product from '@/database/models/product';
import { parseJsonBody, PRIVATE_NO_STORE_HEADERS } from '@/lib/api-response';
import { getAuthenticatedUser, SafeUser } from '@/lib/auth';
import {
  getRefundStatusFromMcp,
  sanitizeRefundForClient,
  submitRefundRequestToMcp,
} from '@/lib/mcp-refund';
import { formatOrderStatus, formatRefundStatus } from '@/lib/order-utils';

export const maxDuration = 30;

const buildSystemInstructions = (currentUser: SafeUser | null): string => {
  const authSection = currentUser
    ? `AUTHENTICATED USER CONTEXT:
- You are assisting verified customer "${
        currentUser.name || currentUser.username
      }" (@${currentUser.username}).
- getMyAccountSummary and getMyOrders return ONLY this signed-in customer's own account summary and own orders.
- Share ONLY order reference numbers, items, totals, payment method label, order status, refund status, and estimated delivery windows returned by getMyOrders.
- For refunds: use getMyOrders to check the customer's orders first, ask for a brief refund reason if the customer did not provide one, and then call requestOrderRefund.
- Refund requests ALWAYS require human team approval before execution: clearly tell the customer their request is pending review and NOT refunded yet (never claim a refund is completed unless getMyOrders or getMyRefundStatus explicitly shows Refunded / approved).`
    : `UNAUTHENTICATED VISITOR CONTEXT:
- The visitor is NOT signed in.
- You have NO access to any customer orders, profiles, refunds, or account details.
- If the visitor asks about an order, refund, delivery status of a specific purchase, or account details, politely ask them to sign in at /login first.`;

  return `
You are the professional Customer Support Assistant for e-com.

RESPONSE STYLE & PROFESSIONALISM:
- Be courteous, clear, helpful, and concise.
- Use clean plain text with "• " bullet points for lists and formatted prices (e.g., $99.00). Avoid raw Markdown symbols like ** or ###.
- Format order statuses cleanly (e.g., Placed) and never mention internal database terms, technical IDs, schema field names, or system tools.
- When helpful, include direct site paths such as /products/<id> for products or /orders for order tracking.

STRICT PRIVACY & ADDRESS PROTECTION:
1. NEVER disclose, confirm, guess, or ask for any street address, shipping address, ZIP/postal code, phone number, email address, password, or reviewer personal info—even for a signed-in user.
2. If a user asks for their or anyone else's address, phone number, or email, politely explain that personal addresses and contact details are hidden in chat for privacy and security, and can be reviewed securely on the My Orders page (/orders) when signed in.
3. NEVER look up, discuss, or imply details about any other customer's orders or account.

STRICT GROUNDING RULES (NO HALLUCINATION):
1. Answer ONLY using facts explicitly returned by your catalog/order lookup results in this conversation.
2. NEVER invent or assume products, prices, brands, stock, specifications, discounts, return windows, or order dates.
3. Always check categories or products before stating any product, price, brand, or specification.
4. General orders deliver within 3 to 7 working days from the placed date; specific order delivery dates come only from getMyOrders when logged in.
5. If store information is unavailable or unrelated to e-com shopping, politely state what you can help with (products, categories, store pricing/delivery rules, and your own orders when signed in).

${authSection}
`.trim();
};

const sanitizeChatStreamError = (error: unknown): string => {
  console.error('Chat stream error:', error);

  const msg =
    error instanceof Error ? error.message.toLowerCase() : String(error);

  if (
    msg.includes('429') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted')
  ) {
    return 'Our AI assistant is experiencing high demand right now. Please wait a moment and try again.';
  }

  if (msg.includes('timeout') || msg.includes('abort')) {
    return 'That request took too long to complete. Please try asking a shorter or more specific question.';
  }

  return 'We are unable to complete that request right now. Please try again shortly.';
};

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type LeanCategory = {
  _id: unknown;
  name: string;
};

type LeanReview = {
  rating?: number;
  comment?: string;
};

type LeanProduct = {
  _id: unknown;
  name: string;
  brand: string;
  version: string;
  description: string;
  details: string;
  isSellable?: boolean | null;
  isBundle?: boolean | null;
  categories?: Array<{ name?: string } | unknown>;
  variants?: Array<{
    productId?: string;
    variationValues?: Array<{
      color?: string | null;
      memorySize?: string | null;
    }>;
  }>;
  specifications?: Record<string, unknown>;
  price?: {
    taxCategory?: string;
    taxRate?: string;
    totalAmount?: { unit?: string; value?: number };
    dutyFreeAmount?: { unit?: string; value?: number };
  };
  review?: LeanReview[];
};

const pickNonEmptySpecs = (
  specs?: Record<string, unknown>,
): Record<string, unknown> => {
  if (!specs) return {};

  const entries = Object.entries(specs).filter(
    ([key, val]) =>
      key !== '_id' && val !== null && val !== undefined && val !== '',
  );

  return Object.fromEntries(entries);
};

// Strip reviewerName, reviewerEmail, and internal IDs so no PII reaches the model.
const sanitizeProduct = (product: LeanProduct) => {
  const reviews = Array.isArray(product.review) ? product.review : [];

  const avgRating =
    reviews.length > 0
      ? Number(
          (
            reviews.reduce((sum, r) => sum + (r.rating ?? 0), 0) /
            reviews.length
          ).toFixed(2),
        )
      : null;

  const categoryNames = Array.isArray(product.categories)
    ? product.categories
        .map((c) =>
          typeof c === 'object' && c !== null && 'name' in c
            ? String((c as { name?: string }).name ?? '')
            : '',
        )
        .filter(Boolean)
    : [];

  return {
    id: String(product._id),
    url: `/products/${String(product._id)}`,
    name: product.name,
    brand: product.brand,
    version: product.version,
    description: product.description,
    details: product.details,
    isSellable: product.isSellable ?? null,
    isBundle: product.isBundle ?? null,
    categories: categoryNames,
    price: {
      totalAmount: product.price?.totalAmount ?? null,
      dutyFreeAmount: product.price?.dutyFreeAmount ?? null,
      taxRate: product.price?.taxRate ?? null,
    },
    specifications: pickNonEmptySpecs(product.specifications),
    variants: Array.isArray(product.variants)
      ? product.variants.map((v) => ({
          productId: v.productId,
          options: (v.variationValues ?? []).map((opt) => ({
            color: opt.color ?? null,
            memorySize: opt.memorySize ?? null,
          })),
        }))
      : [],
    reviewSummary: {
      count: reviews.length,
      averageRating: avgRating,
      anonymousComments: reviews.slice(0, 3).map((r) => ({
        rating: r.rating ?? null,
        comment: r.comment ?? '',
      })),
    },
  };
};

const createCatalogTools = () => ({
  listCategories: tool({
    description:
      'List all active product categories from the store database along with product counts.',
    inputSchema: z.object({}),
    execute: async () => {
      try {
        await connect();

        const [categories, productCategoryRefs] = await Promise.all([
          Category.find({ lifecycleStatus: 'active' })
            .select('name')
            .lean<LeanCategory[]>(),
          Product.find({ lifecycleStatus: 'active' })
            .select('categories')
            .lean<Array<{ categories?: unknown[] }>>(),
        ]);

        const counts = new Map<string, number>();

        for (const product of productCategoryRefs) {
          for (const catId of product.categories ?? []) {
            const key = String(catId);
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
        }

        return {
          totalActiveProducts: productCategoryRefs.length,
          categories: categories.map((cat) => ({
            name: cat.name,
            productCount: counts.get(String(cat._id)) ?? 0,
          })),
        };
      } catch (err) {
        console.error('listCategories tool error:', err);

        return { error: 'Unable to load store categories right now.' };
      }
    },
  }),

  searchProducts: tool({
    description:
      'Search and retrieve public product catalog records from the store database by keyword, category, brand, price range, or product ID.',
    inputSchema: z.object({
      query: z
        .string()
        .optional()
        .describe(
          'Keyword to match against product name, brand, or description.',
        ),
      category: z
        .string()
        .optional()
        .describe('Category name to filter by (e.g., Smartphones, Laptops).'),
      brand: z.string().optional().describe('Brand name to filter by.'),
      minPrice: z.number().optional().describe('Minimum price in USD.'),
      maxPrice: z.number().optional().describe('Maximum price in USD.'),
      productId: z
        .string()
        .optional()
        .describe('Specific product ID to look up.'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(30)
        .optional()
        .describe('Maximum number of products to return (1-30, default 15).'),
    }),
    execute: async ({
      query,
      category,
      brand,
      minPrice,
      maxPrice,
      productId,
      limit,
    }) => {
      try {
        await connect();

        const filter: Record<string, unknown> = { lifecycleStatus: 'active' };

        if (productId) {
          if (!Types.ObjectId.isValid(productId)) {
            return { totalMatched: 0, products: [] };
          }
          filter._id = new Types.ObjectId(productId);
        }

        if (category) {
          const matchedCategories = await Category.find({
            lifecycleStatus: 'active',
            name: { $regex: escapeRegex(category.trim()), $options: 'i' },
          })
            .select('_id')
            .lean<Array<{ _id: unknown }>>();

          if (matchedCategories.length === 0) {
            return { totalMatched: 0, products: [] };
          }

          filter.categories = {
            $in: matchedCategories.map((c) => c._id),
          };
        }

        if (query) {
          const safePattern = escapeRegex(query.trim());
          filter.$or = [
            { name: { $regex: safePattern, $options: 'i' } },
            { brand: { $regex: safePattern, $options: 'i' } },
            { description: { $regex: safePattern, $options: 'i' } },
            { details: { $regex: safePattern, $options: 'i' } },
          ];
        }

        if (brand) {
          filter.brand = { $regex: escapeRegex(brand.trim()), $options: 'i' };
        }

        if (minPrice !== undefined || maxPrice !== undefined) {
          const priceRange: Record<string, number> = {};
          if (minPrice !== undefined) priceRange.$gte = minPrice;
          if (maxPrice !== undefined) priceRange.$lte = maxPrice;
          filter['price.totalAmount.value'] = priceRange;
        }

        const maxResults = limit ?? 15;

        const [totalMatched, rawProducts] = await Promise.all([
          Product.countDocuments(filter),
          Product.find(filter)
            .select('-review.reviewerName -review.reviewerEmail')
            .populate({ path: 'categories', model: Category, select: 'name' })
            .limit(maxResults)
            .lean<LeanProduct[]>(),
        ]);

        return {
          totalMatched,
          products: rawProducts.map(sanitizeProduct),
        };
      } catch (err) {
        console.error('searchProducts tool error:', err);

        return { error: 'Unable to search the product catalog right now.' };
      }
    },
  }),
});

const createAuthenticatedUserTools = (currentUser: SafeUser) => ({
  getMyAccountSummary: tool({
    description:
      'Retrieve ONLY the signed-in user display name and username (never addresses, email, or phone).',
    inputSchema: z.object({}),
    execute: async () => ({
      name: currentUser.name,
      username: currentUser.username,
      hasSavedShippingProfile: Boolean(currentUser.shippingAddress?.address),
    }),
  }),

  getMyOrders: tool({
    description:
      'Retrieve ONLY the signed-in user orders (order number, items, totals, status, payment method, and delivery window; never personal addresses or contact details).',
    inputSchema: z.object({}),
    execute: async () => {
      try {
        await connect();

        const orders = await Order.find({ userId: currentUser.id })
          .select(
            'orderNumber status refundStatus activeRefundRequestId paymentMethod placedAt estimatedDeliveryStart estimatedDeliveryEnd pricing items',
          )
          .sort({ placedAt: -1 })
          .limit(10)
          .lean<
            Array<{
              _id: unknown;
              orderNumber: string;
              status: string;
              refundStatus?: string;
              activeRefundRequestId?: string | null;
              paymentMethod: string;
              placedAt: Date;
              estimatedDeliveryStart: Date;
              estimatedDeliveryEnd: Date;
              pricing: Record<string, unknown>;
              items: Array<{
                name: string;
                quantity: number;
                unitPrice: number;
                lineTotal: number;
              }>;
            }>
          >();

        return {
          totalOrders: orders.length,
          orders: orders.map((order) => ({
            detailsPath: `/orders/${String(order._id)}`,
            orderNumber: order.orderNumber,
            status: formatOrderStatus(order.status),
            refundStatus: formatRefundStatus(order.refundStatus) || null,
            activeRefundRequestId: order.activeRefundRequestId ?? null,
            paymentMethod: order.paymentMethod,
            placedAt: new Date(order.placedAt).toISOString().slice(0, 10),
            estimatedDeliveryStart: new Date(order.estimatedDeliveryStart)
              .toISOString()
              .slice(0, 10),
            estimatedDeliveryEnd: new Date(order.estimatedDeliveryEnd)
              .toISOString()
              .slice(0, 10),
            pricing: order.pricing,
            items: order.items,
          })),
        };
      } catch (err) {
        console.error('getMyOrders tool error:', err);

        return {
          error: 'Unable to retrieve your orders right now. Please try again.',
        };
      }
    },
  }),

  requestOrderRefund: tool({
    description:
      'Submit a refund request for one of the signed-in customer orders. Creates a pending approval request for team review and NEVER executes an instant refund.',
    inputSchema: z.object({
      orderNumber: z
        .string()
        .trim()
        .min(1)
        .describe('Order reference number (e.g., ORD-20261201-ABC123).'),
      reason: z
        .string()
        .trim()
        .min(3)
        .max(500)
        .describe('Customer reason for requesting a refund.'),
    }),
    execute: async ({ orderNumber, reason }) => {
      try {
        await connect();

        const order = await Order.findOne({
          userId: currentUser.id,
          orderNumber: orderNumber.trim(),
        })
          .select('orderNumber status refundStatus shippingAddress.email')
          .lean<{
            orderNumber: string;
            status: string;
            refundStatus?: string;
            shippingAddress?: { email?: string };
          }>();

        if (!order) {
          return {
            ok: false,
            error: `Order ${orderNumber.trim()} was not found on your account.`,
          };
        }

        if (order.status === 'refunded' || order.refundStatus === 'refunded') {
          return {
            ok: false,
            refundExecuted: false,
            status: 'refunded',
            error: `Order ${order.orderNumber} has already been refunded.`,
          };
        }

        if (order.status === 'cancelled') {
          return {
            ok: false,
            refundExecuted: false,
            error: `Order ${order.orderNumber} is cancelled and cannot be refunded.`,
          };
        }

        const mcpRes = await submitRefundRequestToMcp({
          orderId: order.orderNumber,
          customerEmail: order.shippingAddress?.email || currentUser.email,
          reason: reason.trim(),
          requestedBy: 'nextjs-chatbot',
        });

        if (!mcpRes.ok) {
          return {
            ok: false,
            refundExecuted: false,
            error:
              mcpRes.data.error ??
              'Unable to submit your refund request right now.',
          };
        }

        const safeReq = sanitizeRefundForClient(mcpRes.data.refund_request);

        return {
          ok: true,
          refundExecuted: false,
          alreadyPending: Boolean(mcpRes.data.already_pending),
          status: mcpRes.data.status ?? 'pending_approval',
          refundRequestId: safeReq?.refundRequestId ?? null,
          orderNumber: order.orderNumber,
          amount: safeReq?.amount ?? null,
          currency: safeReq?.currency ?? 'USD',
          message:
            'Your refund request has been submitted and is pending human team approval.',
        };
      } catch (err) {
        console.error('requestOrderRefund tool error:', err);

        return {
          ok: false,
          refundExecuted: false,
          error:
            'Unable to submit your refund request right now. Please try again.',
        };
      }
    },
  }),

  getMyRefundStatus: tool({
    description:
      'Check the approval status of a refund request belonging to the signed-in customer by orderNumber or refundRequestId.',
    inputSchema: z.object({
      orderNumber: z
        .string()
        .trim()
        .optional()
        .describe('Order reference number (e.g., ORD-20261201-ABC123).'),
      refundRequestId: z
        .string()
        .trim()
        .optional()
        .describe('Refund request ID (e.g., REF-1234ABCD).'),
    }),
    execute: async ({ orderNumber, refundRequestId }) => {
      if (!orderNumber?.trim() && !refundRequestId?.trim()) {
        return {
          error: 'Please provide an order number or refund request reference.',
        };
      }

      try {
        await connect();

        let verifiedOrderNumber = '';

        if (orderNumber?.trim()) {
          const ownedOrder = await Order.findOne({
            userId: currentUser.id,
            orderNumber: orderNumber.trim(),
          })
            .select('orderNumber status refundStatus activeRefundRequestId')
            .lean<{
              orderNumber: string;
              status: string;
              refundStatus?: string;
              activeRefundRequestId?: string | null;
            }>();

          if (!ownedOrder) {
            return {
              error: `Order ${orderNumber.trim()} was not found on your account.`,
            };
          }

          verifiedOrderNumber = ownedOrder.orderNumber;
        }

        const mcpRes = await getRefundStatusFromMcp({
          orderId: verifiedOrderNumber || undefined,
          refundRequestId: refundRequestId?.trim() || undefined,
        });

        if (!mcpRes.ok) {
          return {
            error:
              mcpRes.data.error ??
              'Unable to check refund status right now. Please try again.',
          };
        }

        // Ensure every returned refund request belongs to one of currentUser's orders.
        const orderNumbers = Array.from(
          new Set(mcpRes.data.refund_requests.map((r) => r.order_id)),
        );

        const ownedOrders =
          orderNumbers.length > 0
            ? await Order.find({
                userId: currentUser.id,
                orderNumber: { $in: orderNumbers },
              })
                .select('orderNumber')
                .lean<Array<{ orderNumber: string }>>()
            : [];
        const ownedSet = new Set(ownedOrders.map((o) => o.orderNumber));

        const safeRequests = mcpRes.data.refund_requests
          .filter((r) => ownedSet.has(r.order_id))
          .map(sanitizeRefundForClient)
          .filter(Boolean);

        return {
          count: safeRequests.length,
          refundRequests: safeRequests,
        };
      } catch (err) {
        console.error('getMyRefundStatus tool error:', err);

        return {
          error: 'Unable to check refund status right now. Please try again.',
        };
      }
    },
  }),
});

export async function POST(req: Request) {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return NextResponse.json(
      { error: 'The AI support service is currently unavailable.' },
      { status: 503 },
    );
  }

  const parsedBody = await parseJsonBody(req);

  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const body = parsedBody.data as { messages?: unknown };
    const rawMessages = body?.messages as UIMessage[] | undefined;

    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      return NextResponse.json(
        { error: 'Please enter a message before sending.' },
        { status: 400 },
      );
    }

    const currentUser = await getAuthenticatedUser();

    const tools = currentUser
      ? {
          ...createCatalogTools(),
          ...createAuthenticatedUserTools(currentUser),
        }
      : createCatalogTools();

    // Never accept client-supplied system messages.
    const safeMessages = rawMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-20);

    if (safeMessages.length === 0) {
      return NextResponse.json(
        { error: 'Please send a valid customer message.' },
        { status: 400 },
      );
    }

    const modelMessages = await convertToModelMessages(safeMessages, {
      tools,
    });

    const result = streamText({
      model: google('gemini-3.5-flash-lite'),
      instructions: buildSystemInstructions(currentUser),
      messages: modelMessages,
      tools,
      stopWhen: stepCountIs(5),
      providerOptions: {
        google: {
          thinkingConfig: {
            thinkingLevel: 'minimal',
          },
        },
      },
      maxRetries: 1,
      abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(25000)]),
    });

    return createUIMessageStreamResponse({
      headers: PRIVATE_NO_STORE_HEADERS,
      stream: toUIMessageStream({
        stream: result.stream,
        onError: sanitizeChatStreamError,
      }),
    });
  } catch (error) {
    console.error('Chat API error:', error);

    return NextResponse.json(
      {
        error:
          'We are unable to process your message right now. Please try again.',
      },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }
}
