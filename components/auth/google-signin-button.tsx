'use client';

import { useRouter } from 'next/navigation';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import { signInWithFirebaseGoogle } from '@/lib/firebase';

interface IGoogleSignInButtonProps {
  redirectPath?: string;
  onError?: (message: string | null) => void;
}

const getFirebaseErrorMessage = (error: unknown): string => {
  if (!error || typeof error !== 'object') {
    return 'Google sign-in failed. Please try again.';
  }

  const code = (error as { code?: string }).code;

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Enable Google sign-in in Firebase Console -> Authentication -> Sign-in method.';
    default:
      return error instanceof Error
        ? error.message
        : 'Google sign-in failed. Please try again.';
  }
};

export const GoogleSignInButton = ({
  redirectPath = '/',
  onError,
}: IGoogleSignInButtonProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [isLoading, setIsLoading] = useState(false);

  const handleClick = async () => {
    onError?.(null);
    setIsLoading(true);

    try {
      const idToken = await signInWithFirebaseGoogle();

      const res = await fetch('/api/auth/firebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ idToken }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        onError?.(data.error ?? 'Google sign-in failed. Please try again.');

        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['auth'] });
      router.push(redirectPath);
      router.refresh();
    } catch (error) {
      onError?.(getFirebaseErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      disabled={isLoading}
      onClick={handleClick}
      className="w-full h-11 font-poppins font-medium gap-2"
    >
      <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      {isLoading ? 'Connecting with Google...' : 'Continue with Google'}
    </Button>
  );
};
