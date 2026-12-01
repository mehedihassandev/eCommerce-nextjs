import { NextResponse } from 'next/server';

export const PRIVATE_NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
};

export const parseJsonBody = async (
  req: Request,
): Promise<
  { ok: true; data: unknown } | { ok: false; response: NextResponse }
> => {
  try {
    const data: unknown = await req.json();

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request body must be a JSON object.' },
          { status: 400 },
        ),
      };
    }

    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 },
      ),
    };
  }
};

export const handleApiError = (
  error: unknown,
  fallbackMessage: string,
  logLabel: string,
): NextResponse => {
  console.error(`${logLabel}:`, error);

  if (error && typeof error === 'object') {
    const err = error as { name?: string; code?: number };

    if (err.name === 'ValidationError') {
      return NextResponse.json(
        { error: 'Validation failed. Please check the submitted fields.' },
        { status: 400 },
      );
    }

    if (err.name === 'CastError') {
      return NextResponse.json(
        { error: 'Invalid identifier format.' },
        { status: 400 },
      );
    }

    if (err.code === 11000) {
      return NextResponse.json(
        { error: 'A conflicting record already exists.' },
        { status: 409 },
      );
    }
  }

  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
};

export const maskEmail = (rawEmail?: string): string => {
  const email = (rawEmail ?? '').trim();
  const atIndex = email.indexOf('@');

  if (atIndex <= 0) {
    return '';
  }

  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  const visible = local.slice(0, Math.min(2, local.length));

  return `${visible}***@${domain}`;
};

export const maskPhone = (rawPhone?: string): string => {
  const digits = (rawPhone ?? '').trim();

  if (!digits) {
    return '';
  }

  if (digits.length <= 2) {
    return '**';
  }

  return `${'*'.repeat(Math.max(4, digits.length - 2))}${digits.slice(-2)}`;
};

export const maskStreetAddress = (rawAddress?: string): string => {
  const address = (rawAddress ?? '').trim();

  if (!address) {
    return '';
  }

  return 'Address protected (on file)';
};

export const maskPostalCode = (rawZip?: string): string => {
  const zip = (rawZip ?? '').trim();

  if (!zip) {
    return '';
  }

  return zip.length > 2 ? `${zip.slice(0, 2)}***` : '***';
};

export const sanitizeOrderForClient = (orderDoc: Record<string, unknown>) => {
  const raw: Record<string, unknown> = { ...orderDoc };

  delete raw.userId;
  delete raw.__v;

  const shipping = raw.shippingAddress as
    | {
        firstName?: string;
        lastName?: string;
        email?: string;
        phone?: string;
        address?: string;
        state?: string;
        zip?: string;
        country?: string;
      }
    | undefined;

  if (shipping && typeof shipping === 'object') {
    raw.shippingAddress = {
      firstName: shipping.firstName ?? '',
      lastName: shipping.lastName ?? '',
      email: maskEmail(shipping.email),
      phone: maskPhone(shipping.phone),
      address: maskStreetAddress(shipping.address),
      state: shipping.state ?? '',
      zip: maskPostalCode(shipping.zip),
      country: shipping.country ?? '',
    };
  }

  return raw;
};
