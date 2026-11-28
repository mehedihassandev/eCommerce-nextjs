'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';

import { Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Lock } from 'lucide-react';

import { LINK } from '@/app/navigation/router';
import { ContentWrapper } from '@/components/content-wrapper/content-wrapper';
import CustomBreadcrumb from '@/components/custom-breadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth/useAuth';

interface OrderDetailRecord {
  _id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  promoCode?: string;
  placedAt: string;
  estimatedDeliveryStart: string;
  estimatedDeliveryEnd: string;
  shippingAddress: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    state: string;
    zip: string;
    country: string;
  };
  pricing: {
    itemsTotal: number;
    shippingFee: number;
    tax: number;
    discount: number;
    orderTotal: number;
  };
  items: Array<{
    productId: string;
    name: string;
    brand: string;
    color?: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

const OrderDetailContent = () => {
  const params = useParams();
  const searchParams = useSearchParams();
  const orderId = String(params?.orderId ?? '');
  const justPlaced = searchParams.get('placed') === '1';

  const { user, isLoading: isAuthLoading } = useAuth();

  const {
    data: order,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['orders', orderId, user?.id],
    enabled: !!user && !!orderId,
    queryFn: async () => {
      const res = await fetch(`/api/orders/${orderId}`, {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Order not found.');
      }

      const data = (await res.json()) as { order: OrderDetailRecord };

      return data.order;
    },
  });

  if (isAuthLoading) {
    return (
      <ContentWrapper className="mt-12">
        <p className="py-12 text-center font-noto text-muted-foreground">
          Loading...
        </p>
      </ContentWrapper>
    );
  }

  if (!user) {
    return (
      <ContentWrapper className="mt-12">
        <Card className="max-w-lg mx-auto text-center">
          <CardHeader>
            <Lock className="mx-auto h-10 w-10 text-primary mb-2" />
            <CardTitle className="text-3xl font-playfair font-bold">
              Sign in required
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground font-noto">
              Please sign in to view your order details.
            </p>
            <Button asChild className="font-poppins text-white">
              <Link href={`/${LINK.LOGIN}?redirect=/${LINK.ORDERS}/${orderId}`}>
                Sign In
              </Link>
            </Button>
          </CardContent>
        </Card>
      </ContentWrapper>
    );
  }

  if (isLoading) {
    return (
      <ContentWrapper className="mt-12">
        <p className="py-12 text-center font-noto text-muted-foreground">
          Loading order details...
        </p>
      </ContentWrapper>
    );
  }

  if (error || !order) {
    return (
      <ContentWrapper className="mt-12">
        <Card className="max-w-lg mx-auto text-center p-8 space-y-4">
          <h2 className="text-2xl font-playfair font-bold">Order not found</h2>
          <p className="text-sm text-muted-foreground font-noto">
            {error instanceof Error
              ? error.message
              : 'This order does not exist or belongs to another account.'}
          </p>
          <Button asChild className="font-poppins text-white">
            <Link href={`/${LINK.ORDERS}`}>Back to My Orders</Link>
          </Button>
        </Card>
      </ContentWrapper>
    );
  }

  return (
    <ContentWrapper className="mt-12">
      <div className="mb-6">
        <CustomBreadcrumb />
      </div>

      {justPlaced && (
        <div className="mb-8 rounded-lg border border-primary/40 bg-primary/10 p-4 flex items-start gap-3 font-noto">
          <CheckCircle2 className="h-6 w-6 text-primary shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-base text-gray-900">
              Order placed successfully!
            </h2>
            <p className="text-sm text-gray-700">
              Your order {order.orderNumber} is saved. Estimated delivery is
              between {formatDate(order.estimatedDeliveryStart)} and{' '}
              {formatDate(order.estimatedDeliveryEnd)} (3–7 working days).
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-playfair font-bold">
            Order {order.orderNumber}
          </h1>
          <p className="text-sm text-muted-foreground font-noto">
            Placed on {formatDate(order.placedAt)} • Status:{' '}
            <span className="capitalize font-semibold text-primary">
              {order.status}
            </span>
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/${LINK.ORDERS}`}>All Orders</Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-noto">
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="font-playfair text-xl">Items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {order.items.map((item, idx) => (
              <div
                key={`${item.productId}-${idx}`}
                className="flex items-center justify-between border-b pb-3 last:border-b-0 last:pb-0"
              >
                <div>
                  <p className="font-semibold">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.brand}
                    {item.color ? ` • Color: ${item.color}` : ''} • Qty:{' '}
                    {item.quantity} × ${item.unitPrice.toFixed(2)}
                  </p>
                </div>
                <span className="font-semibold">
                  ${item.lineTotal.toFixed(2)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-playfair text-xl flex items-center gap-2">
                <Calendar className="h-5 w-5 text-primary" />
                Delivery & Payment
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="font-semibold">
                  Estimated Delivery (3–7 working days)
                </p>
                <p className="text-muted-foreground">
                  {formatDate(order.estimatedDeliveryStart)} –{' '}
                  {formatDate(order.estimatedDeliveryEnd)}
                </p>
              </div>
              <div>
                <p className="font-semibold">Payment Method</p>
                <p className="text-muted-foreground">{order.paymentMethod}</p>
              </div>
              <div>
                <p className="font-semibold">Shipping Address</p>
                <p className="text-muted-foreground">
                  {order.shippingAddress.firstName}{' '}
                  {order.shippingAddress.lastName}
                  <br />
                  {order.shippingAddress.address}
                  <br />
                  {order.shippingAddress.state}, {order.shippingAddress.zip},{' '}
                  {order.shippingAddress.country}
                  <br />
                  {order.shippingAddress.phone} • {order.shippingAddress.email}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-playfair text-xl">Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>Items Total</span>
                <span>${order.pricing.itemsTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping</span>
                <span>
                  {order.pricing.shippingFee === 0
                    ? 'Free'
                    : `$${order.pricing.shippingFee.toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Tax</span>
                <span>${order.pricing.tax.toFixed(2)}</span>
              </div>
              {order.pricing.discount > 0 && (
                <div className="flex justify-between text-primary">
                  <span>Discount</span>
                  <span>-${order.pricing.discount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t pt-2 font-bold text-base">
                <span>Order Total</span>
                <span>${order.pricing.orderTotal.toFixed(2)}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </ContentWrapper>
  );
};

export default function OrderDetailPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <OrderDetailContent />
    </Suspense>
  );
}
