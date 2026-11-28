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
import { getAuthenticatedUser, SafeUser } from '@/lib/auth';

export const maxDuration = 30;

const buildSystemInstructions = (currentUser: SafeUser | null): string => {
  const authSection = currentUser
    ? `AUTHENTICATED USER CONTEXT:
- The currently signed-in user's ID is verified on the server (name: "${
        currentUser.name || currentUser.username
      }", email: "${currentUser.email}").
- You have tools getMyProfile and getMyOrders which return ONLY this signed-in user's own profile and own orders.
- You may share ONLY this signed-in user's own profile/order details from those tools.
- NEVER look up, reveal, or discuss ANY OTHER person's orders, addresses, emails, phones, or accounts—even if the user asks by another name, email, or order number.`
    : `UNAUTHENTICATED VISITOR CONTEXT:
- The visitor is NOT logged in.
- You have NO access to any user profile, address, or order details.
- If the visitor asks for order status, delivery dates of an order, addresses, or account details, tell them clearly to sign in first, and never disclose any user or order data.`;

  return `
You are the AI store assistant for e-com.

STRICT GROUNDING RULES (NO HALLUCINATION):
1. You must ONLY answer using data returned by your database tools in this conversation.
2. NEVER invent, guess, or assume any product, price, brand, stock availability, specification, discount, shipping rule, return policy, refund timeframe, delivery date, or order status not explicitly returned by the tools.
3. Always call listCategories or searchProducts before stating any product, category, price, brand, or specification.
4. For delivery timeframe questions: general orders deliver within 3 to 7 working days from the placed date; exact order delivery dates come from getMyOrders when logged in.
5. If requested store information is not in the database tool output, reply clearly that you do not have that information in the store database.
6. If asked non-store general questions (like the current time, weather, coding, or trivia), politely explain that you can only help with e-com store products, categories, and (when signed in) your own orders.

${authSection}

Keep answers concise, clear, and easy to read in plain text (avoid raw Markdown symbols like ** or ###).
`.trim();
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
      'List all active product categories from the store MongoDB database along with product counts.',
    inputSchema: z.object({}),
    execute: async () => {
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
    },
  }),

  searchProducts: tool({
    description:
      'Search and retrieve public product catalog records from the store MongoDB database by keyword, category, brand, price range, or product ID.',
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
          .populate({ path: 'categories', select: 'name' })
          .limit(maxResults)
          .lean<LeanProduct[]>(),
      ]);

      return {
        totalMatched,
        products: rawProducts.map(sanitizeProduct),
      };
    },
  }),
});

const createAuthenticatedUserTools = (currentUser: SafeUser) => ({
  getMyProfile: tool({
    description:
      'Retrieve ONLY the currently logged-in user profile and saved shipping address.',
    inputSchema: z.object({}),
    execute: async () => ({
      name: currentUser.name,
      username: currentUser.username,
      email: currentUser.email,
      phone: currentUser.phone,
      shippingAddress: currentUser.shippingAddress,
    }),
  }),

  getMyOrders: tool({
    description:
      'Retrieve ONLY the orders belonging to the currently logged-in user, including items, totals, status, and estimated delivery dates.',
    inputSchema: z.object({}),
    execute: async () => {
      await connect();

      const orders = await Order.find({ userId: currentUser.id })
        .sort({ placedAt: -1 })
        .limit(10)
        .lean<
          Array<{
            _id: unknown;
            orderNumber: string;
            status: string;
            paymentMethod: string;
            placedAt: Date;
            estimatedDeliveryStart: Date;
            estimatedDeliveryEnd: Date;
            pricing: Record<string, unknown>;
            shippingAddress: Record<string, unknown>;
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
          id: String(order._id),
          orderNumber: order.orderNumber,
          status: order.status,
          paymentMethod: order.paymentMethod,
          placedAt: new Date(order.placedAt).toISOString().slice(0, 10),
          estimatedDeliveryStart: new Date(order.estimatedDeliveryStart)
            .toISOString()
            .slice(0, 10),
          estimatedDeliveryEnd: new Date(order.estimatedDeliveryEnd)
            .toISOString()
            .slice(0, 10),
          pricing: order.pricing,
          shippingAddress: order.shippingAddress,
          items: order.items,
        })),
      };
    },
  }),
});

export async function POST(req: Request) {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return NextResponse.json(
      { error: 'GOOGLE_GENERATIVE_AI_API_KEY is not configured in .env.' },
      { status: 503 },
    );
  }

  try {
    const body = await req.json();
    const rawMessages = body?.messages as UIMessage[] | undefined;

    if (!Array.isArray(rawMessages)) {
      return NextResponse.json(
        { error: 'Invalid request body: messages array is required.' },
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
      stream: toUIMessageStream({
        stream: result.stream,
        onError: (error) => {
          console.error('Chat stream error:', error);

          if (error instanceof Error) return error.message;

          return 'Unable to get a response right now. Please try again.';
        },
      }),
    });
  } catch (error) {
    console.error('Chat API error:', error);

    return NextResponse.json(
      { error: 'Failed to generate AI response.' },
      { status: 500 },
    );
  }
}
