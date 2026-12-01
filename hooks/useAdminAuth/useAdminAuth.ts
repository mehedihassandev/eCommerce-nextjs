'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { SafeAdminUser } from '@/lib/admin-auth';

interface AdminSessionResponse {
  admin: SafeAdminUser | null;
  setupRequired: boolean;
}

const fetchAdminSession = async (): Promise<AdminSessionResponse> => {
  const res = await fetch('/api/admin/auth/me', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });

  const data = (await res.json().catch(() => ({}))) as {
    admin?: SafeAdminUser | null;
    setupRequired?: boolean;
  };

  if (res.status === 401) {
    return {
      admin: null,
      setupRequired: Boolean(data.setupRequired),
    };
  }

  if (!res.ok) {
    throw new Error('Failed to verify admin session.');
  }

  return {
    admin: data.admin ?? null,
    setupRequired: false,
  };
};

export const useAdminAuth = () => {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-auth'],
    queryFn: fetchAdminSession,
    retry: false,
    staleTime: 60_000,
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    },
    onSuccess: () => {
      queryClient.setQueryData(['admin-auth'], {
        admin: null,
        setupRequired: false,
      });
      queryClient.removeQueries({ queryKey: ['admin-orders'] });
      queryClient.removeQueries({ queryKey: ['admin-products'] });
      queryClient.removeQueries({ queryKey: ['admin-team'] });
    },
  });

  return {
    admin: data?.admin ?? null,
    setupRequired: data?.setupRequired ?? false,
    isLoading,
    logout: logoutMutation.mutateAsync,
    isLoggingOut: logoutMutation.isPending,
  };
};
