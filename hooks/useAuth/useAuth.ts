'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { SafeUser } from '@/lib/auth';
import { signOutFirebase } from '@/lib/firebase';

const fetchCurrentUser = async (): Promise<SafeUser | null> => {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });

  if (res.status === 401) {
    return null;
  }

  if (!res.ok) {
    throw new Error('Failed to load session.');
  }

  const data = (await res.json()) as { user?: SafeUser | null };

  return data.user ?? null;
};

export const useAuth = () => {
  const queryClient = useQueryClient();

  const { data: user = null, isLoading } = useQuery({
    queryKey: ['auth'],
    queryFn: fetchCurrentUser,
    retry: false,
    staleTime: 60_000,
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await Promise.all([
        fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
        }),
        signOutFirebase().catch(() => undefined),
      ]);
    },
    onSuccess: () => {
      queryClient.setQueryData(['auth'], null);
      queryClient.removeQueries({ queryKey: ['orders'] });
    },
  });

  return {
    user,
    isLoading,
    logout: logoutMutation.mutateAsync,
    isLoggingOut: logoutMutation.isPending,
  };
};
