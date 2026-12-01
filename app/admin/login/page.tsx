'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { FormEvent, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';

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
import { useAdminAuth } from '@/hooks/useAdminAuth/useAdminAuth';

export default function AdminLoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { admin, setupRequired, isLoading: isSessionLoading } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSessionLoading && admin) {
      router.replace('/admin');
    }
  }, [admin, isSessionLoading, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        admin?: unknown;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(data.error ?? 'Unable to sign in to the Admin Portal.');

        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-auth'] });
      router.replace('/admin');
      router.refresh();
    } catch {
      setErrorMessage(
        'Unable to reach the server. Check your connection and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-medium text-slate-700 shadow-sm font-noto">
            <LockKeyhole className="h-3.5 w-3.5 text-primary" />
            Invite-Only Administrator Access
          </div>
          <h1 className="text-3xl font-bold font-playfair text-slate-900">
            e-com Admin Portal
          </h1>
          <p className="text-sm text-slate-600 font-noto">
            Manage store orders, fulfillment status, inventory, and invited team
            access.
          </p>
        </div>

        <Card className="border-slate-200 shadow-xl bg-white">
          <CardHeader className="space-y-1 pb-4 border-b border-slate-100">
            <CardTitle className="text-xl font-poppins font-semibold flex items-center gap-2 text-slate-900">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Administrator Sign In
            </CardTitle>
            <CardDescription className="font-noto text-xs">
              Sign in with your administrator email and password.
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-5 space-y-4">
            {setupRequired && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 font-noto leading-relaxed">
                <strong className="font-semibold">First-Time Setup:</strong> No
                admin account is registered yet. Set{' '}
                <code>ADMIN_BOOTSTRAP_EMAIL</code> and{' '}
                <code>ADMIN_BOOTSTRAP_PASSWORD</code> in <code>.env</code>,
                restart the server, then sign in here to initialize your primary
                super admin.
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 font-noto"
              >
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="admin-email"
                  className="font-noto text-slate-700"
                >
                  Admin Email Address
                </Label>
                <Input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@store.com"
                  className="auth-input font-noto h-10"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="admin-password"
                  className="font-noto text-slate-700"
                >
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="auth-input pr-10 font-noto h-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-poppins font-medium"
              >
                {isSubmitting ? 'Signing In...' : 'Sign In to Admin Portal'}
              </Button>
            </form>

            <div className="rounded-md bg-slate-50 border border-slate-100 px-3 py-2.5 text-xs text-slate-600 font-noto text-center">
              Public registration and social sign-in are disabled. Ask an
              existing administrator for an invite link if you need access.
            </div>
          </CardContent>
        </Card>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-primary font-noto"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to e-com storefront
          </Link>
        </div>
      </div>
    </main>
  );
}
