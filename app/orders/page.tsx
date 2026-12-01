'use client';

import Link from 'next/link';

import { useQuery } from '@tanstack/react-query';
import { Calendar, Lock, Package } from 'lucide-react';

import { LINK } from '@/app/navigation/router';
import { ContentWrapper } from '@/components/content-wrapper/content-wrapper';
import CustomBreadcrumb from '@/components/custom-breadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth/useAuth';
import {
  formatOrderStatus,
  formatRefundStatus,
  getOrderStatusBadgeClass,
  getRefundStatusBadgeClass,
} from '@/lib/order-utils';
import { cn } from '@/lib/utils';

interface OrderSummaryRecord {
  _id: string;
  orderNumber: string;
  status: string;
  refundStatus?: string;
  paymentMethod: string;
  placedAt: string;
  estimatedDeliveryStart: string;
  estimatedDeliveryEnd: string;
  pricing: {
    orderTotal: number;
    currency: string;
  };
  items: Array<{
    name: string;
    quantity: number;
    lineTotal: number;
  }>;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

export default function OrdersPage() {
  const { user, isLoading: isAuthLoading } = useAuth();

  const {
    data: orders = [],
    isLoading: isOrdersLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['orders', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const res = await fetch('/api/orders', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Failed to load orders.');
      }

      const data = (await res.json()) as { orders: OrderSummaryRecord[] };

      return data.orders;
    },
  });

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
        <div className="mb-8">
          <CustomBreadcrumb />
        </div>
        <Card className="max-w-lg mx-auto text-center">
          <CardHeader>
            <Lock className="mx-auto h-10 w-10 text-primary mb-2" />
            <CardTitle className="text-3xl font-playfair font-bold">
              Sign in to view your orders
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground font-noto">
              Order details and delivery dates are private and only visible to
              the signed-in account holder.
            </p>
            <Button asChild className="font-poppins text-white">
              <Link href={`/${LINK.LOGIN}?redirect=/${LINK.ORDERS}`}>
                Sign In
              </Link>
            </Button>
          </CardContent>
        </Card>
      </ContentWrapper>
    );
  }

  return (
    <ContentWrapper className="pt-24 md:pt-28 lg:pt-28 min-h-[60vh]">
      <div className="mb-6">
        <CustomBreadcrumb />
      </div>
      <h1 className="text-4xl font-playfair font-bold mb-8">My Orders</h1>

      {isOrdersLoading ? (
        <p className="font-noto text-muted-foreground">
          Loading your orders...
        </p>
      ) : isError ? (
        <Card className="p-8 text-center space-y-4 border-red-200 bg-red-50/50">
          <h2 className="text-2xl font-playfair font-semibold text-gray-900">
            Unable to load your orders
          </h2>
          <p className="text-sm text-muted-foreground font-noto">
            Please try again in a moment.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void refetch()}
            className="font-poppins"
          >
            Try Again
          </Button>
        </Card>
      ) : orders.length === 0 ? (
        <Card className="p-10 text-center space-y-4">
          <Package className="mx-auto h-12 w-12 text-muted-foreground" />
          <h2 className="text-2xl font-playfair font-semibold">
            No orders yet
          </h2>
          <p className="text-sm text-muted-foreground font-noto">
            Once you place an order, it will appear here with tracking and
            estimated delivery dates.
          </p>
          <Button asChild className="font-poppins text-white">
            <Link href={`/${LINK.PRODUCT}`}>Shop Products</Link>
          </Button>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card
              key={order._id}
              className="shadow-sm hover:shadow-md transition-shadow"
            >
              <CardContent className="p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="space-y-1.5 font-noto">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-lg font-playfair">
                      {order.orderNumber}
                    </span>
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
                  <p className="text-sm text-muted-foreground">
                    Placed on {formatDate(order.placedAt)} •{' '}
                    {order.paymentMethod}
                  </p>
                  <p className="text-sm flex items-center gap-1.5 text-gray-700">
                    <Calendar className="h-4 w-4 text-primary" />
                    Estimated delivery:{' '}
                    {formatDate(order.estimatedDeliveryStart)} –{' '}
                    {formatDate(order.estimatedDeliveryEnd)} (3–7 working days)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {order.items
                      .map((item) => `${item.name} × ${item.quantity}`)
                      .join(', ')}
                  </p>
                </div>
                <div className="flex items-center justify-between md:flex-col md:items-end gap-3">
                  <span className="text-xl font-bold text-primary font-noto">
                    ${order.pricing.orderTotal.toFixed(2)}
                  </span>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/${LINK.ORDERS}/${order._id}`}>
                      View Details
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </ContentWrapper>
  );
}
