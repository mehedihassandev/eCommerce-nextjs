import { Suspense } from 'react';

import { AuthForm } from '@/components/auth/auth-form';

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-[80vh]" />}>
      <AuthForm mode="register" />
    </Suspense>
  );
}
