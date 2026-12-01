'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { FormEvent, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';

import { GoogleSignInButton } from '@/components/auth/google-signin-button';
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

interface IAuthFormProps {
  mode: 'login' | 'register';
}

const getSafeRedirect = (raw: string | null): string => {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/';
  }

  return raw;
};

export const AuthForm = ({ mode }: IAuthFormProps) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const isRegister = mode === 'register';
  const redirectPath = getSafeRedirect(searchParams.get('redirect'));

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';

      const payload = isRegister
        ? {
            name: name.trim(),
            username: username.trim().toLowerCase(),
            email: email.trim(),
            password,
          }
        : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        user?: unknown;
        error?: string;
      };

      if (!res.ok) {
        setErrorMessage(
          data.error ?? 'Authentication failed. Please check your details.',
        );

        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['auth'] });
      router.push(redirectPath);
      router.refresh();
    } catch {
      setErrorMessage(
        'Unable to connect right now. Please check your connection and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchHref = `${
    isRegister ? '/login' : '/register'
  }?redirect=${encodeURIComponent(redirectPath)}`;

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 pt-28 pb-12">
      <Card className="w-full max-w-md border-gray-200/90 shadow-lg">
        <CardHeader className="space-y-1 text-center">
          <CardTitle className="text-3xl font-playfair font-bold">
            {isRegister ? 'Create your account' : 'Sign in to e-com'}
          </CardTitle>
          <CardDescription className="font-noto">
            {isRegister
              ? 'Sign up with Google or email and password to place orders'
              : 'Sign in with Google or email and password to continue'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 font-noto"
            >
              {errorMessage}
            </div>
          )}

          <GoogleSignInButton
            redirectPath={redirectPath}
            onError={setErrorMessage}
          />

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground font-noto">
                Or continue with email
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="full-name" className="font-noto">
                    Full Name
                  </Label>
                  <Input
                    id="full-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="auth-input font-noto"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="auth-username" className="font-noto">
                    Username
                  </Label>
                  <p
                    id="username-hint"
                    className="text-xs text-muted-foreground font-noto"
                  >
                    3-30 letters, numbers, or underscores. Must be unique.
                  </p>
                  <Input
                    id="auth-username"
                    name="username"
                    type="text"
                    autoComplete="nickname"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    minLength={3}
                    maxLength={30}
                    pattern="[a-zA-Z0-9_]{3,30}"
                    aria-describedby="username-hint"
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value.replace(/\s+/g, ''))
                    }
                    placeholder="unique_username"
                    className="auth-input font-noto"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="auth-email" className="font-noto">
                Email Address
              </Label>
              <Input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="auth-input font-noto"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="auth-password" className="font-noto">
                Password
              </Label>
              {isRegister && (
                <p
                  id="password-hint"
                  className="text-xs text-muted-foreground font-noto"
                >
                  Must be at least 8 characters.
                </p>
              )}
              <div className="relative">
                <Input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={
                    isRegister ? 'new-password' : 'current-password'
                  }
                  enterKeyHint="done"
                  required
                  minLength={isRegister ? 8 : 1}
                  aria-describedby={isRegister ? 'password-hint' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="auth-input pr-10 font-noto"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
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
              className="w-full h-11 font-poppins font-medium text-white"
            >
              {isSubmitting
                ? isRegister
                  ? 'Creating account...'
                  : 'Signing in...'
                : isRegister
                ? 'Create Account'
                : 'Sign In'}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground font-noto">
            {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
            <Link
              href={switchHref}
              className="font-semibold text-primary hover:underline"
            >
              {isRegister ? 'Sign In' : 'Create Account'}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
