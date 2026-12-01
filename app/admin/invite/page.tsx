'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react';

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

interface InviteDetails {
  email: string;
  name: string;
  role: 'super_admin' | 'admin';
  invitedByEmail: string;
  expiresAt: string;
}

const AdminInviteContent = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const token = searchParams.get('token')?.trim() ?? '';

  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [isValidating, setIsValidating] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setValidationError(
        'Missing invitation token. Admin access is strictly invite-only.',
      );
      setIsValidating(false);

      return;
    }

    let cancelled = false;

    const verify = async () => {
      try {
        const res = await fetch(
          `/api/admin/invite?token=${encodeURIComponent(token)}`,
          { cache: 'no-store' },
        );

        const data = (await res.json().catch(() => ({}))) as {
          invite?: InviteDetails;
          error?: string;
        };

        if (cancelled) return;

        if (!res.ok || !data.invite) {
          setValidationError(
            data.error ?? 'This admin invitation is invalid or expired.',
          );
          setIsValidating(false);

          return;
        }

        setInvite(data.invite);
        setName(data.invite.name || '');
        setIsValidating(false);
      } catch {
        if (!cancelled) {
          setValidationError('Unable to verify invitation right now.');
          setIsValidating(false);
        }
      }
    };

    void verify();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/admin/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          token,
          name: name.trim(),
          username: username.trim().toLowerCase(),
          password,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!res.ok) {
        setSubmitError(data.error ?? 'Failed to activate admin account.');

        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['admin-auth'] });
      router.replace('/admin');
      router.refresh();
    } catch {
      setSubmitError('Unable to reach server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-3xl font-bold font-playfair text-slate-900">
            e-com Admin Invitation
          </h1>
          <p className="text-sm text-slate-600 font-noto">
            Activate your invited administrator account
          </p>
        </div>

        <Card className="border-slate-200 shadow-xl bg-white">
          {isValidating ? (
            <CardContent className="py-12 text-center text-sm text-slate-600 font-noto">
              Validating your invitation...
            </CardContent>
          ) : validationError || !invite ? (
            <CardContent className="py-8 space-y-4 text-center">
              <AlertCircle className="h-10 w-10 text-red-600 mx-auto" />
              <h2 className="text-xl font-playfair font-bold text-slate-900">
                Invitation Unavailable
              </h2>
              <p className="text-sm text-slate-600 font-noto">
                {validationError}
              </p>
              <Button
                asChild
                className="bg-slate-900 hover:bg-slate-800 text-white font-poppins"
              >
                <Link href="/admin/login">Go to Admin Login</Link>
              </Button>
            </CardContent>
          ) : (
            <>
              <CardHeader className="border-b border-slate-100 pb-4">
                <CardTitle className="text-xl font-poppins font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  Complete Admin Setup
                </CardTitle>
                <CardDescription className="font-noto text-xs">
                  Invited by {invite.invitedByEmail} as{' '}
                  <span className="font-semibold text-slate-800">
                    {invite.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                  </span>
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-5 space-y-4">
                {submitError && (
                  <div
                    role="alert"
                    className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 font-noto"
                  >
                    {submitError}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-email" className="font-noto">
                      Invited Email Address
                    </Label>
                    <Input
                      id="invite-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      readOnly
                      value={invite.email}
                      className="bg-slate-100 text-slate-600 font-noto h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-name" className="font-noto">
                      Full Name
                    </Label>
                    <Input
                      id="invite-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="auth-input font-noto h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-username" className="font-noto">
                      Admin Username
                    </Label>
                    <p
                      id="admin-username-hint"
                      className="text-xs text-muted-foreground font-noto"
                    >
                      3-30 letters, numbers, or underscores. Must be unique.
                    </p>
                    <Input
                      id="invite-username"
                      name="username"
                      type="text"
                      autoComplete="nickname"
                      required
                      minLength={3}
                      maxLength={30}
                      pattern="[a-zA-Z0-9_]{3,30}"
                      aria-describedby="admin-username-hint"
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.replace(/\s+/g, ''))
                      }
                      placeholder="admin_handle"
                      className="auth-input font-noto h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="invite-password" className="font-noto">
                      Password
                    </Label>
                    <p
                      id="admin-password-hint"
                      className="text-xs text-muted-foreground font-noto"
                    >
                      Must be at least 8 characters.
                    </p>
                    <div className="relative">
                      <Input
                        id="invite-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        aria-describedby="admin-password-hint"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create strong password"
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
                    className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-poppins"
                  >
                    {isSubmitting
                      ? 'Activating Account...'
                      : 'Activate Admin Account'}
                  </Button>
                </form>
              </CardContent>
            </>
          )}
        </Card>

        <div className="text-center">
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-primary font-noto"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Admin Sign In
          </Link>
        </div>
      </div>
    </main>
  );
};

export default function AdminInvitePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <AdminInviteContent />
    </Suspense>
  );
}
