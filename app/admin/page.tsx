'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  ExternalLink,
  LockKeyhole,
  LogOut,
  Package,
  Search,
  Shield,
  ShoppingBag,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAdminAuth } from '@/hooks/useAdminAuth/useAdminAuth';
import type { SafeAdminUser } from '@/lib/admin-auth';
import {
  formatOrderStatus,
  ORDER_STATUS_VALUES,
  OrderStatusValue,
} from '@/lib/order-utils';
import { cn } from '@/lib/utils';

interface AdminOrderRecord {
  _id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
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

interface AdminOrdersResponse {
  orders: AdminOrderRecord[];
  stats: {
    totalOrders: number;
    statusCounts: Record<string, number>;
    totalRevenue: number;
  };
}

interface AdminProductRecord {
  _id: string;
  name: string;
  brand: string;
  version: string;
  lifecycleStatus: 'active' | 'inactive' | 'archived';
  isSellable?: boolean | null;
  image?: { absUrl?: string; alt?: string };
  categories?: Array<{ _id?: string; name?: string }>;
  price?: { totalAmount?: { unit?: string; value?: number } };
}

interface AdminInviteRecord {
  id: string;
  email: string;
  name: string;
  role: 'super_admin' | 'admin';
  invitedByEmail: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: string;
  acceptedAt?: string | null;
  createdAt?: string;
}

interface AdminTeamResponse {
  inviteOnly: boolean;
  admins: SafeAdminUser[];
  invites: AdminInviteRecord[];
}

const getStatusBadgeClasses = (status: string): string => {
  switch (status) {
    case 'pending':
    case 'order_received':
    case 'placed':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'processing':
    case 'shipped':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'completed':
    case 'delivered':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'cancelled':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'refunded':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

const formatDate = (iso?: string | null): string => {
  if (!iso) return '—';

  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export default function AdminPortalPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { admin, isLoading: isAdminLoading, logout } = useAdminAuth();

  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');

  const [inviteRole, setInviteRole] = useState<'admin' | 'super_admin'>(
    'admin',
  );

  const [generatedInviteUrl, setGeneratedInviteUrl] = useState<string | null>(
    null,
  );
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    if (!isAdminLoading && !admin) {
      router.replace('/admin/login');
    }
  }, [admin, isAdminLoading, router]);

  const {
    data: ordersData,
    isLoading: isOrdersLoading,
    isError: isOrdersError,
  } = useQuery<AdminOrdersResponse>({
    queryKey: ['admin-orders', orderStatusFilter, orderSearch],
    enabled: Boolean(admin),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (orderStatusFilter !== 'all') params.set('status', orderStatusFilter);
      if (orderSearch.trim()) params.set('q', orderSearch.trim());

      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Failed to load orders.');
      }

      return res.json() as Promise<AdminOrdersResponse>;
    },
  });

  const {
    data: productsData,
    isLoading: isProductsLoading,
    isError: isProductsError,
  } = useQuery<{ products: AdminProductRecord[] }>({
    queryKey: ['admin-products', productSearch],
    enabled: Boolean(admin),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (productSearch.trim()) params.set('q', productSearch.trim());

      const res = await fetch(`/api/admin/products?${params.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Failed to load catalog.');
      }

      return res.json() as Promise<{ products: AdminProductRecord[] }>;
    },
  });

  const {
    data: teamData,
    isLoading: isTeamLoading,
    isError: isTeamError,
  } = useQuery<AdminTeamResponse>({
    queryKey: ['admin-team'],
    enabled: Boolean(admin),
    queryFn: async () => {
      const res = await fetch('/api/admin/team', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Failed to load admin team.');
      }

      return res.json() as Promise<AdminTeamResponse>;
    },
  });

  const updateOrderStatusMutation = useMutation({
    mutationFn: async ({
      orderId,
      status,
    }: {
      orderId: string;
      status: OrderStatusValue;
    }) => {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        order?: AdminOrderRecord;
        error?: string;
      };

      if (!res.ok || !body.order) {
        throw new Error(body.error ?? 'Failed to update order status.');
      }

      return body.order;
    },
    onSuccess: (updatedOrder) => {
      setActionError(null);
      setActionMessage(
        `Order ${updatedOrder.orderNumber} updated to "${formatOrderStatus(
          updatedOrder.status,
        )}".`,
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (err) => {
      setActionMessage(null);
      setActionError(
        err instanceof Error ? err.message : 'Failed to update order status.',
      );
    },
  });

  const updateProductStatusMutation = useMutation({
    mutationFn: async ({
      productId,
      lifecycleStatus,
      isSellable,
    }: {
      productId: string;
      lifecycleStatus?: 'active' | 'inactive' | 'archived';
      isSellable?: boolean;
    }) => {
      const res = await fetch(`/api/admin/products/${productId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ lifecycleStatus, isSellable }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        product?: AdminProductRecord;
        error?: string;
      };

      if (!res.ok || !body.product) {
        throw new Error(body.error ?? 'Failed to update product status.');
      }

      return body.product;
    },
    onSuccess: (updatedProduct) => {
      setActionError(null);
      setActionMessage(
        `Product "${updatedProduct.name}" updated (${
          updatedProduct.lifecycleStatus
        }, ${
          updatedProduct.isSellable === false ? 'Out of Stock' : 'In Stock'
        }).`,
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      setActionMessage(null);
      setActionError(
        err instanceof Error ? err.message : 'Failed to update product.',
      );
    },
  });

  const createInviteMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/team/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          name: inviteName.trim(),
          role: inviteRole,
        }),
      });

      const body = (await res.json().catch(() => ({}))) as {
        invitePath?: string;
        error?: string;
      };

      if (!res.ok || !body.invitePath) {
        throw new Error(body.error ?? 'Failed to create invite.');
      }

      return body.invitePath;
    },
    onSuccess: (invitePath) => {
      setActionError(null);

      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${invitePath}`
          : invitePath;

      setGeneratedInviteUrl(fullUrl);
      setCopiedInvite(false);
      setInviteEmail('');
      setInviteName('');
      setActionMessage(
        'Invitation created and saved in MongoDB. Share the one-time invite link below.',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    },
    onError: (err) => {
      setActionMessage(null);
      setActionError(
        err instanceof Error ? err.message : 'Failed to send invitation.',
      );
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: async (inviteId: string) => {
      const res = await fetch(`/api/admin/team/invite/${inviteId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Failed to revoke invite.');
      }
    },
    onSuccess: () => {
      setActionError(null);
      setActionMessage('Invitation revoked.');
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    },
    onError: (err) => {
      setActionMessage(null);
      setActionError(
        err instanceof Error ? err.message : 'Failed to revoke invite.',
      );
    },
  });

  const toggleAdminStatusMutation = useMutation({
    mutationFn: async ({
      adminId,
      status,
    }: {
      adminId: string;
      status: 'active' | 'suspended';
    }) => {
      const res = await fetch(`/api/admin/team/${adminId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });

      const body = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        throw new Error(body.error ?? 'Failed to update admin status.');
      }
    },
    onSuccess: () => {
      setActionError(null);
      setActionMessage('Administrator account status updated.');
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    },
    onError: (err) => {
      setActionMessage(null);
      setActionError(
        err instanceof Error ? err.message : 'Failed to update admin status.',
      );
    },
  });

  const handleInviteSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    createInviteMutation.mutate();
  };

  const handleCopyInvite = async () => {
    if (!generatedInviteUrl) return;

    try {
      await navigator.clipboard.writeText(generatedInviteUrl);
      setCopiedInvite(true);
    } catch {
      setActionError('Unable to copy automatically; copy the URL manually.');
    }
  };

  const handleSignOut = async () => {
    await logout();
    router.replace('/admin/login');
    router.refresh();
  };

  if (isAdminLoading || !admin) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <Card className="max-w-sm w-full text-center p-8 space-y-3">
          <LockKeyhole className="h-8 w-8 text-primary mx-auto" />
          <p className="text-sm text-slate-600 font-noto">
            {isAdminLoading
              ? 'Verifying administrator session...'
              : 'Redirecting to Admin Sign In...'}
          </p>
          {!isAdminLoading && (
            <Button
              asChild
              className="bg-slate-900 hover:bg-slate-800 text-white"
            >
              <Link href="/admin/login">Sign In</Link>
            </Button>
          )}
        </Card>
      </main>
    );
  }

  const orders = ordersData?.orders ?? [];
  const stats = ordersData?.stats;
  const products = productsData?.products ?? [];
  const adminUsers = teamData?.admins ?? [];
  const adminInvites = teamData?.invites ?? [];

  const pendingCount =
    (stats?.statusCounts?.pending ?? 0) +
    (stats?.statusCounts?.order_received ?? 0) +
    (stats?.statusCounts?.placed ?? 0);

  const shippedCompletedCount =
    (stats?.statusCounts?.shipped ?? 0) +
    (stats?.statusCounts?.completed ?? 0) +
    (stats?.statusCounts?.delivered ?? 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-noto">
      {/* Dedicated Admin Header */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xl font-bold font-playfair tracking-tight text-white whitespace-nowrap">
              e-com Admin
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              <LockKeyhole className="h-3 w-3" />
              Invite-Only Portal
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex flex-col items-end text-right leading-tight">
              <span className="text-sm font-medium text-white">
                {admin.name}{' '}
                <span className="text-xs text-emerald-300">
                  ({admin.role === 'super_admin' ? 'Super Admin' : 'Admin'})
                </span>
              </span>
              <span className="text-xs text-slate-400">
                @{admin.username} • {admin.email}
              </span>
            </div>

            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-slate-200 hover:text-white hover:bg-slate-800"
            >
              <Link href="/">
                <ExternalLink className="h-4 w-4 mr-1.5" />
                Storefront
              </Link>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSignOut}
              className="border-slate-700 bg-slate-800 text-white hover:bg-slate-700 hover:text-white"
            >
              <LogOut className="h-4 w-4 mr-1.5" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Feedback Banner */}
        {actionMessage && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-4">
            <span>{actionMessage}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-4"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <Card className="border-slate-200 bg-white">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Total Orders</p>
              <p className="text-2xl font-bold font-playfair mt-1">
                {stats?.totalOrders ?? 0}
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Pending / Received</p>
              <p className="text-2xl font-bold font-playfair mt-1 text-amber-700">
                {pendingCount}
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Shipped / Completed</p>
              <p className="text-2xl font-bold font-playfair mt-1 text-emerald-700">
                {shippedCompletedCount}
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Revenue (Active)</p>
              <p className="text-2xl font-bold font-playfair mt-1 text-primary">
                ${(stats?.totalRevenue ?? 0).toFixed(2)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white col-span-2 lg:col-span-1">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">DB Admin Users</p>
              <p className="text-2xl font-bold font-playfair mt-1">
                {adminUsers.length}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Portal Tabs */}
        <Tabs defaultValue="orders" className="space-y-5">
          <TabsList className="bg-white border border-slate-200 p-1 h-auto flex-wrap justify-start">
            <TabsTrigger value="orders" className="gap-1.5 font-poppins">
              <Package className="h-4 w-4" />
              Orders & Status
            </TabsTrigger>
            <TabsTrigger value="products" className="gap-1.5 font-poppins">
              <ShoppingBag className="h-4 w-4" />
              Products & Catalog
            </TabsTrigger>
            <TabsTrigger value="team" className="gap-1.5 font-poppins">
              <Users className="h-4 w-4" />
              Admin Users & Invites (Invite-Only)
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: ORDERS & PRODUCTS ORDERED */}
          <TabsContent value="orders" className="space-y-4">
            <Card className="border-slate-200 bg-white">
              <CardHeader className="pb-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="font-playfair text-2xl">
                      All Orders & Line Products
                    </CardTitle>
                    <CardDescription>
                      Review purchased products and update fulfillment statuses
                      directly in MongoDB.
                    </CardDescription>
                  </div>

                  <div className="relative w-full md:w-80">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order #, product, recipient..."
                      className="pl-9 bg-slate-50"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      orderStatusFilter === 'all' ? 'default' : 'outline'
                    }
                    onClick={() => setOrderStatusFilter('all')}
                    className={
                      orderStatusFilter === 'all' ? 'text-white' : 'bg-white'
                    }
                  >
                    All ({stats?.totalOrders ?? 0})
                  </Button>
                  {ORDER_STATUS_VALUES.map((st) => (
                    <Button
                      key={st}
                      type="button"
                      size="sm"
                      variant={orderStatusFilter === st ? 'default' : 'outline'}
                      onClick={() => setOrderStatusFilter(st)}
                      className={
                        orderStatusFilter === st ? 'text-white' : 'bg-white'
                      }
                    >
                      {formatOrderStatus(st)} ({stats?.statusCounts?.[st] ?? 0})
                    </Button>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {isOrdersLoading ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    Loading orders...
                  </p>
                ) : isOrdersError ? (
                  <p className="py-8 text-center text-sm text-red-600">
                    Unable to load orders right now.
                  </p>
                ) : orders.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-10 text-center text-sm text-slate-500">
                    No matching orders found.
                  </div>
                ) : (
                  orders.map((order) => (
                    <div
                      key={order._id}
                      className="rounded-lg border border-slate-200 p-4 md:p-5 space-y-4 bg-white hover:border-slate-300 transition-colors"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-bold text-lg font-playfair text-slate-900">
                              {order.orderNumber}
                            </span>
                            <span
                              className={cn(
                                'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                                getStatusBadgeClasses(order.status),
                              )}
                            >
                              {formatOrderStatus(order.status)}
                            </span>
                            <span className="text-xs text-slate-500">
                              • {order.paymentMethod}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            Placed {formatDate(order.placedAt)} • Est. Delivery:{' '}
                            {formatDate(order.estimatedDeliveryStart)} –{' '}
                            {formatDate(order.estimatedDeliveryEnd)}
                          </p>
                          <p className="text-xs text-slate-500">
                            Customer: {order.shippingAddress?.firstName}{' '}
                            {order.shippingAddress?.lastName} (
                            {order.shippingAddress?.state},{' '}
                            {order.shippingAddress?.country} •{' '}
                            {order.shippingAddress?.email})
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="text-left lg:text-right mr-2">
                            <p className="text-xs text-slate-500">
                              Order Total
                            </p>
                            <p className="text-lg font-bold text-primary">
                              ${order.pricing.orderTotal.toFixed(2)}
                            </p>
                          </div>

                          <div className="w-48">
                            <Label
                              htmlFor={`status-${order._id}`}
                              className="sr-only"
                            >
                              Change order status for {order.orderNumber}
                            </Label>
                            <Select
                              value={order.status}
                              disabled={updateOrderStatusMutation.isPending}
                              onValueChange={(value) =>
                                updateOrderStatusMutation.mutate({
                                  orderId: order._id,
                                  status: value as OrderStatusValue,
                                })
                              }
                            >
                              <SelectTrigger
                                id={`status-${order._id}`}
                                aria-label={`Status for ${order.orderNumber}`}
                                className="h-9 bg-slate-50"
                              >
                                <SelectValue placeholder="Set status" />
                              </SelectTrigger>
                              <SelectContent>
                                {ORDER_STATUS_VALUES.map((st) => (
                                  <SelectItem key={st} value={st}>
                                    {formatOrderStatus(st)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Ordered Products ({order.items.length})
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {order.items.map((item, idx) => (
                            <div
                              key={`${order._id}-${item.productId}-${idx}`}
                              className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-sm"
                            >
                              <div className="min-w-0 pr-3">
                                <p className="font-medium text-slate-900 truncate">
                                  {item.name}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {item.brand}
                                  {item.color ? ` • ${item.color}` : ''} • Qty:{' '}
                                  {item.quantity} × ${item.unitPrice.toFixed(2)}
                                </p>
                              </div>
                              <span className="font-semibold text-slate-900 shrink-0">
                                ${item.lineTotal.toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: CATALOG PRODUCTS & STOCK/LIFECYCLE STATUS */}
          <TabsContent value="products" className="space-y-4">
            <Card className="border-slate-200 bg-white">
              <CardHeader className="pb-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="font-playfair text-2xl">
                      Store Products & Status
                    </CardTitle>
                    <CardDescription>
                      Manage catalog visibility and in-stock sellable status for
                      all products.
                    </CardDescription>
                  </div>

                  <div className="relative w-full md:w-80">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search product name or brand..."
                      className="pl-9 bg-slate-50"
                    />
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {isProductsLoading ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    Loading products...
                  </p>
                ) : isProductsError ? (
                  <p className="py-8 text-center text-sm text-red-600">
                    Unable to load products.
                  </p>
                ) : products.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-10 text-center text-sm text-slate-500">
                    No products found.
                  </div>
                ) : (
                  products.map((product) => {
                    const priceVal = product.price?.totalAmount?.value ?? 0;

                    return (
                      <div
                        key={product._id}
                        className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-lg border border-slate-200 p-4 bg-white"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <Image
                            src={
                              product.image?.absUrl ||
                              'https://img.freepik.com/premium-vector/vector-illustration-about-concept-no-items-found-no-results-found_675567-6604.jpg?w=826'
                            }
                            alt={product.name}
                            width={56}
                            height={56}
                            className="h-14 w-14 rounded-md object-cover border shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {product.brand} • v{product.version} •{' '}
                              {product.categories
                                ?.map((c) => c.name)
                                .filter(Boolean)
                                .join(', ') || 'Uncategorized'}
                            </p>
                            <p className="text-sm font-bold text-primary mt-0.5">
                              ${priceVal.toFixed(2)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <div className="w-36">
                            <Select
                              value={product.lifecycleStatus}
                              disabled={updateProductStatusMutation.isPending}
                              onValueChange={(value) =>
                                updateProductStatusMutation.mutate({
                                  productId: product._id,
                                  lifecycleStatus: value as
                                    | 'active'
                                    | 'inactive'
                                    | 'archived',
                                })
                              }
                            >
                              <SelectTrigger
                                aria-label={`Lifecycle status for ${product.name}`}
                                className="h-9 bg-slate-50"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="active">Active</SelectItem>
                                <SelectItem value="inactive">
                                  Inactive
                                </SelectItem>
                                <SelectItem value="archived">
                                  Archived
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="w-36">
                            <Select
                              value={
                                product.isSellable === false
                                  ? 'out_of_stock'
                                  : 'in_stock'
                              }
                              disabled={updateProductStatusMutation.isPending}
                              onValueChange={(value) =>
                                updateProductStatusMutation.mutate({
                                  productId: product._id,
                                  isSellable: value === 'in_stock',
                                })
                              }
                            >
                              <SelectTrigger
                                aria-label={`Availability for ${product.name}`}
                                className="h-9 bg-slate-50"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="in_stock">
                                  In Stock
                                </SelectItem>
                                <SelectItem value="out_of_stock">
                                  Out of Stock
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: ADMIN TEAM & INVITE-ONLY DIRECTORY */}
          <TabsContent value="team" className="space-y-6">
            <div className="rounded-lg border border-slate-200 bg-white p-4 flex items-start gap-3">
              <Shield className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <div className="text-sm text-slate-700">
                <p className="font-semibold text-slate-900">
                  Invite-Only Administrator Portal
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Admin accounts use email and password authentication only and
                  are stored exclusively in MongoDB. New administrators can join
                  only via a single-use invite token generated here.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Invite New Admin Card */}
              <Card className="border-slate-200 bg-white">
                <CardHeader>
                  <CardTitle className="font-playfair text-xl flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-primary" />
                    Invite New Admin
                  </CardTitle>
                  <CardDescription>
                    Generate a secure one-time invite link (valid 7 days).
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  <form onSubmit={handleInviteSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="new-invite-email">Email Address</Label>
                      <Input
                        id="new-invite-email"
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="colleague@store.com"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="new-invite-name">
                        Full Name (optional)
                      </Label>
                      <Input
                        id="new-invite-name"
                        type="text"
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                        placeholder="Operations Manager"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="new-invite-role">Role</Label>
                      <Select
                        value={inviteRole}
                        onValueChange={(val) =>
                          setInviteRole(val as 'admin' | 'super_admin')
                        }
                      >
                        <SelectTrigger id="new-invite-role">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="admin">Admin</SelectItem>
                          {admin.role === 'super_admin' && (
                            <SelectItem value="super_admin">
                              Super Admin
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    <Button
                      type="submit"
                      disabled={createInviteMutation.isPending}
                      className="w-full bg-slate-900 hover:bg-slate-800 text-white font-poppins"
                    >
                      {createInviteMutation.isPending
                        ? 'Generating Invite...'
                        : 'Create Invite Link'}
                    </Button>
                  </form>

                  {generatedInviteUrl && (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 space-y-2">
                      <p className="text-xs font-semibold text-emerald-900">
                        One-Time Invite Link Ready
                      </p>
                      <p className="text-xs text-emerald-800 break-all font-mono bg-white border border-emerald-200 rounded p-2">
                        {generatedInviteUrl}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleCopyInvite}
                        className="w-full bg-white"
                      >
                        {copiedInvite ? (
                          <>
                            <Check className="h-3.5 w-3.5 mr-1.5 text-primary" />
                            Copied Invite URL
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 mr-1.5" />
                            Copy Invite Link
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Stored Admin Users + Invitations */}
              <div className="lg:col-span-2 space-y-6">
                <Card className="border-slate-200 bg-white">
                  <CardHeader>
                    <CardTitle className="font-playfair text-xl">
                      Admin Users List (Stored in Database)
                    </CardTitle>
                    <CardDescription>
                      All authorized administrator accounts persisted in
                      MongoDB.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    {isTeamLoading ? (
                      <p className="text-sm text-slate-500">
                        Loading admin users...
                      </p>
                    ) : isTeamError ? (
                      <p className="text-sm text-red-600">
                        Failed to load admin users.
                      </p>
                    ) : adminUsers.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        No admin accounts found.
                      </p>
                    ) : (
                      adminUsers.map((member) => (
                        <div
                          key={member.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">
                                {member.name}
                              </span>
                              <span className="text-xs text-primary font-medium">
                                @{member.username}
                              </span>
                              <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {member.role === 'super_admin'
                                  ? 'Super Admin'
                                  : 'Admin'}
                              </span>
                              <span
                                className={cn(
                                  'rounded-full px-2 py-0.5 text-[11px] font-medium',
                                  member.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-red-50 text-red-700',
                                )}
                              >
                                {member.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 truncate">
                              {member.email} • Invited by:{' '}
                              {member.invitedByEmail || 'system'} • Last login:{' '}
                              {formatDate(member.lastLoginAt)}
                            </p>
                          </div>

                          {admin.role === 'super_admin' &&
                            member.id !== admin.id && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={toggleAdminStatusMutation.isPending}
                                onClick={() =>
                                  toggleAdminStatusMutation.mutate({
                                    adminId: member.id,
                                    status:
                                      member.status === 'active'
                                        ? 'suspended'
                                        : 'active',
                                  })
                                }
                              >
                                {member.status === 'active'
                                  ? 'Suspend'
                                  : 'Activate'}
                              </Button>
                            )}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card className="border-slate-200 bg-white">
                  <CardHeader>
                    <CardTitle className="font-playfair text-xl">
                      Admin Invitations
                    </CardTitle>
                    <CardDescription>
                      Tracked invite tokens stored in MongoDB.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    {adminInvites.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        No admin invitations sent yet.
                      </p>
                    ) : (
                      adminInvites.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-slate-900">
                                {inv.email}
                              </span>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {inv.role === 'super_admin'
                                  ? 'Super Admin'
                                  : 'Admin'}
                              </span>
                              <span
                                className={cn(
                                  'rounded-full px-2 py-0.5 text-[11px] font-medium capitalize',
                                  inv.status === 'pending'
                                    ? 'bg-amber-50 text-amber-800'
                                    : inv.status === 'accepted'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600',
                                )}
                              >
                                {inv.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              Invited by {inv.invitedByEmail} • Expires{' '}
                              {formatDate(inv.expiresAt)}
                            </p>
                          </div>

                          {inv.status === 'pending' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={revokeInviteMutation.isPending}
                              onClick={() =>
                                revokeInviteMutation.mutate(inv.id)
                              }
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5 mr-1" />
                              Revoke
                            </Button>
                          )}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
