'use client';

import type { ComponentProps } from 'react';
import { PendingLink } from '@/components/navigation/pending-link';
import { useFormStatus } from 'react-dom';
import { LoadingOverlay } from './loading-overlay';
import { BackLabel, backControlClassName } from '@/components/navigation/back-control';

export const AdminLink = PendingLink;

export function AdminBackLink({ children, className, ...props }: ComponentProps<typeof PendingLink>) {
  return <AdminLink {...props} className={`${backControlClassName}${className ? ` ${className}` : ''}`}><BackLabel>{children}</BackLabel></AdminLink>;
}

export function FormPending() {
  const { pending } = useFormStatus();
  return pending ? <LoadingOverlay /> : null;
}
