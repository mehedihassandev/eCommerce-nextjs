'use client';

import { usePathname } from 'next/navigation';

import { ReactNode } from 'react';

interface IStorefrontChromeProps {
  header: ReactNode;
  footer: ReactNode;
  chat: ReactNode;
  children: ReactNode;
}

export const StorefrontChrome = ({
  header,
  footer,
  chat,
  children,
}: IStorefrontChromeProps) => {
  const pathname = usePathname();
  const isAdminRoute = pathname?.startsWith('/admin');

  if (isAdminRoute) {
    return <>{children}</>;
  }

  return (
    <>
      {header}
      {children}
      {footer}
      {chat}
    </>
  );
};
