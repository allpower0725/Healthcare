'use client';

import { AdminLink as Link } from '@/app/admin/pending-ui';
import { usePathname } from 'next/navigation';
import styles from './admin.module.css';

type Item = { href: string; label: string; icon: keyof typeof ICONS; count?: number };

const ICONS = {
  docs: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 3.5h7l4.5 4.5v11A1.5 1.5 0 0 1 17 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M13.5 3.5V8.5h5M8.5 12.5h7M8.5 16h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  forms: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="14" y="4" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="4" y="14" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19h1.5M19 14h1" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  ),
  users: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8.5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.2a6.5 6.5 0 0 1 3.5 5.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  ),
  system: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16" cy="7" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="8" cy="17" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  ),
};

export function NavLinks({ items }: { items: Item[] }) {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="主選單">
      {items.map((item) => {
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            className={styles.navLink}
            href={item.href}
            aria-current={active ? 'page' : undefined}
          >
            {ICONS[item.icon]}
            {item.label}
            {item.count ? (
              <span className="badge badge--count" aria-label={`${item.count} 位待審核`}>
                {item.count}
              </span>
            ) : null}
          </Link>
        );
      })}
      <a
        className={styles.navLink}
        href="/f/blank"
        target="_blank"
        rel="noopener"
        aria-label="空白表單預覽（另開新分頁）"
        title="空白表單預覽（另開新分頁）"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 8.5v-5h10v5M7 17H5a1.5 1.5 0 0 1-1.5-1.5V10A1.5 1.5 0 0 1 5 8.5h14a1.5 1.5 0 0 1 1.5 1.5v5.5A1.5 1.5 0 0 1 19 17h-2" />
          <path d="M7 14h10v6.5H7z" />
        </svg>
        空白表單
      </a>
      <a
        className={`${styles.navLink} ${styles.manualLink}`}
        href="https://wjcch-healthcare.vercel.app/manual"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="操作手冊（另開新分頁）"
        title="操作手冊（另開新分頁）"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5.5C9 3.5 5.5 3.5 2.5 5v14c3-1.5 6.5-1.5 9.5.5 3-2 6.5-2 9.5-.5V5c-3-1.5-6.5-1.5-9.5.5Z" />
          <path d="M12 5.5v14M6 8h2.5M6 11.5h2.5M15.5 8H18M15.5 11.5H18" />
        </svg>
      </a>
    </nav>
  );
}
