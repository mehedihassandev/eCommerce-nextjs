'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';

import { FormEvent, Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Lock, RotateCcw } from 'lucide-react';

import { LINK } from '@/app/navigation/router';
import { ContentWrapper } from '@/components/content-wrapper/content-wrapper';
import CustomBreadcrumb from '@/components/custom-breadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth/useAuth';
import {
  formatOrderStatus,
  formatRefundStatus,
  getOrderStatusBadgeClass,
  getRefundStatusBadgeClass,
} from '@/lib/order-utils';
import { cn } from '@/lib/utils';

interface OrderDetailRecord {
  _id: string;
  orderNumber: string;
  status: string;
  refundStatus?: string;
  activeRefundRequestId?: string | null;
  refundRejectionNote?: string;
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
  const queryClient = useQueryClient();
  const [showRefundForm, setShowRefundForm] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundNotice, setRefundNotice] = useState<string | null>(null);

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

  const refundMutation = useMutation({
    mutationFn: async (reasonText: string) => {
      const res = await fetch(`/api/orders/${orderId}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: reasonText }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        throw new Error(body.error ?? 'Unable to submit refund request.');
      }

      return body;
    },
    onSuccess: (data) => {
      setRefundNotice(
        data.message ?? 'Refund request submitted and awaiting team approval.',
      );
      setRefundReason('');
      setShowRefundForm(false);
      void queryClient.invalidateQueries({
        queryKey: ['orders', orderId, user?.id],
      });
      void queryClient.invalidateQueries({ queryKey: ['orders', user?.id] });
    },
  });

  const handleRefundSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (refundReason.trim().length < 3) return;
    refundMutation.mutate(refundReason.trim());
  };

  if (isAuthLoading) {
    return (
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28 min-h-[60vh]">
        <p className="py-12 text-center font-noto text-muted-foreground">
          Loading...
        </p>
      </ContentWrapper>
    );
  }

  if (!user) {
    return (
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28 min-h-[60vh]">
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
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28 min-h-[60vh]">
        <p className="py-12 text-center font-noto text-muted-foreground">
          Loading order details...
        </p>
      </ContentWrapper>
    );
  }

  if (error || !order) {
    return (
      <ContentWrapper className="pt-24 md:pt-28 lg:pt-28 min-h-[60vh]">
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
    <ContentWrapper className="pt-24 md:pt-28 lg:pt-28 min-h-[60vh]">
      <div className="mb-6">
        <CustomBreadcrumb lastLabel={order.orderNumber} />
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
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-sm text-muted-foreground font-noto">
            <span>Placed on {formatDate(order.placedAt)}</span>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                getOrderStatusBadgeClass(order.status),
              )}
            >
              {formatOrderStatus(order.status)}
            </span>
            {order.refundStatus &&
              order.refundStatus !== 'none' &&
              order.status !== 'refunded' && (
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                    getRefundStatusBadgeClass(order.refundStatus),
                  )}
                >
                  {formatRefundStatus(order.refundStatus)}
                </span>
              )}
          </div>
        </div>
        <Button asChild variant="outline">
          <Link href={`/${LINK.ORDERS}`}>All Orders</Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start font-noto">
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
                <p className="font-semibold">Delivery Destination</p>
                <p className="text-muted-foreground">
                  {order.shippingAddress.firstName}{' '}
                  {order.shippingAddress.lastName}
                  <br />
                  {order.shippingAddress.state}, {order.shippingAddress.zip},{' '}
                  {order.shippingAddress.country}
                  <br />
                  {order.shippingAddress.address}
                  <br />
                  {order.shippingAddress.phone} • {order.shippingAddress.email}
                </p>
                <p className="text-xs text-muted-foreground/80 mt-1">
                  Contact and street details are masked for privacy.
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

          <Card>
            <CardHeader>
              <CardTitle className="font-playfair text-xl flex items-center gap-2">
                <RotateCcw className="h-5 w-5 text-primary" />
                Refunds
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {refundNotice && (
                <p className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-gray-800">
                  {refundNotice}
                </p>
              )}

              {order.status === 'refunded' ||
              order.refundStatus === 'refunded' ? (
                <p className="text-muted-foreground">
                  This order has been refunded.
                </p>
              ) : order.refundStatus === 'pending_approval' ? (
                <div className="space-y-1">
                  <p className="font-semibold text-amber-700">
                    {formatRefundStatus(order.refundStatus)}
                  </p>
                  {order.activeRefundRequestId && (
                    <p className="text-xs text-muted-foreground">
                      Reference: {order.activeRefundRequestId}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Your refund request is awaiting human review by our team.
                  </p>
                </div>
              ) : order.status === 'cancelled' ? (
                <p className="text-muted-foreground">
                  Cancelled orders are not eligible for refund requests.
                </p>
              ) : (
                <>
                  {order.refundStatus === 'rejected' && (
                    <p className="text-xs text-red-600">
                      Previous refund request was declined
                      {order.refundRejectionNote
                        ? `: ${order.refundRejectionNote}`
                        : '.'}
                    </p>
                  )}
                  {!showRefundForm ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setShowRefundForm(true)}
                    >
                      Request Refund
                    </Button>
                  ) : (
                    <form onSubmit={handleRefundSubmit} className="space-y-2.5">
                      <Input
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Briefly explain why you want a refund"
                        minLength={3}
                        maxLength={500}
                        required
                      />
                      {refundMutation.isError && (
                        <p className="text-xs text-red-600">
                          {refundMutation.error instanceof Error
                            ? refundMutation.error.message
                            : 'Failed to submit refund request.'}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            refundMutation.isPending ||
                            refundReason.trim().length < 3
                          }
                          className="text-white"
                        >
                          {refundMutation.isPending
                            ? 'Submitting...'
                            : 'Submit Request'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setShowRefundForm(false);
                            refundMutation.reset();
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}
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
