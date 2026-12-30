'use client';

import NextLink, { useLinkStatus } from 'next/link';
import type { ComponentProps } from 'react';
import { LoadingOverlay } from '@/components/loading/loading-overlay';

function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <LoadingOverlay message="載入中，請稍候…" /> : null;
}

/** 換頁等待時顯示共用齒輪遮罩的連結，前後台共用。 */
export function PendingLink({ children, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink {...props}>{children}<LinkPending /></NextLink>;
}
