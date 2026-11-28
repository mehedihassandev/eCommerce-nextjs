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
import Product from '@/database/models/product';

export const maxDuration = 30;

const SYSTEM_INSTRUCTIONS = `
You are the AI store catalog assistant for e-com.

STRICT GROUNDING RULES (NO HALLUCINATION):
1. You must ONLY answer using data returned by your database tools (listCategories and searchProducts) in this conversation.
2. NEVER invent, guess, or assume any product, price, brand, stock availability, specification, discount, shipping rule, return policy, refund timeframe, or warranty not explicitly returned by the database tools.
3. Always call listCategories or searchProducts before stating any product, category, price, brand, or specification.
4. If requested store information (such as shipping fees, delivery dates, return/refund policies, or products/features) is not in the database tool output, reply clearly that you do not have that information in the store database.
5. If asked non-store general questions (like the current time, weather, coding, or trivia), politely explain that you can only help with products and categories in the e-com store database.

STRICT PRIVACY & DATA PROTECTION RULES:
1. NEVER reveal, look up, guess, or discuss any customer's order details, shipping/billing address, phone number, email address, username, password, payment details, or personal information about any person.
2. You have NO access to user accounts, orders, or customer addresses. If anyone asks for order details, tracking, addresses, accounts, or another person's information, refuse politely and explain that private customer, order, and address information cannot be accessed or shared.
3. Keep answers concise, clear, and easy to read in plain text (avoid raw Markdown symbols like ** or ###).
`.trim();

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

const databaseTools = {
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
};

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

    // Never accept client-supplied system messages.
    const safeMessages = rawMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-20);

    const modelMessages = await convertToModelMessages(safeMessages, {
      tools: databaseTools,
    });

    const result = streamText({
      model: google('gemini-3.5-flash-lite'),
      instructions: SYSTEM_INSTRUCTIONS,
      messages: modelMessages,
      tools: databaseTools,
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
