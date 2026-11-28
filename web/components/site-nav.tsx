'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function SiteNav() {
  const pathname = usePathname() || '/';
  const isHome = pathname === '/';
  const isMethodology = pathname.startsWith('/metodoloji');
  const isRegion = pathname.startsWith('/bolge');
  return (
    <nav aria-label="Ana gezinme">
      <Link href="/" className={isHome ? 'is-active' : undefined} aria-current={isHome ? 'page' : undefined}>
        Türkiye haritası
      </Link>
      <Link href="/#olaylar" className={isRegion ? 'is-active' : undefined}>
        Olay arşivi
      </Link>
      <Link href="/metodoloji/" className={isMethodology ? 'is-active' : undefined} aria-current={isMethodology ? 'page' : undefined}>
        Yöntem &amp; kaynaklar
      </Link>
    </nav>
  );
}
