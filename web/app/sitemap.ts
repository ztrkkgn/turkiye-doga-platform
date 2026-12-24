import type { MetadataRoute } from 'next';
import { CATALOG_UPDATED_AT, EVENTS } from '@/lib/events';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const lastModified = new Date(CATALOG_UPDATED_AT);
  return [
    {
      url: `${base}/`,
      lastModified,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${base}/metodoloji/`,
      lastModified,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    ...EVENTS.map(event => ({
      url: `${base}/bolge/${event.slug}/`,
      lastModified,
      changeFrequency: (event.category === 'fire' ? 'daily' : 'monthly') as 'daily' | 'monthly',
      priority: event.analysis.status === 'available' ? 0.9 : 0.75,
    })),
  ];
}
