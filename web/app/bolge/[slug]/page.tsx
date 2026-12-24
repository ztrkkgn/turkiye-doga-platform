import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EventDetail } from '@/components/event-detail';
import { EVENTS, categoryLabel, eventBySlug } from '@/lib/events';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const dynamicParams = false;
export function generateStaticParams() {
  return EVENTS.map(event => ({ slug: event.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const event = eventBySlug((await params).slug);
  if (!event) return { title: 'Olay bulunamadı' };
  const previewImage = event.analysis.summaryUrl
    ? event.analysis.summaryUrl.replace('summary.json', 'after-rgb.png')
    : '/data/marmaris/after-rgb.png';
  return {
    title: event.title,
    description: event.summary,
    alternates: { canonical: `/bolge/${event.slug}/` },
    openGraph: {
      type: 'article',
      locale: 'tr_TR',
      title: `${event.title} · Doğa İzleme`,
      description: event.summary,
      url: `/bolge/${event.slug}/`,
      images: [{ url: previewImage, alt: `${event.title} uydu gözlemi` }],
    },
  };
}

export default async function RegionPage({ params }: { params: Promise<{ slug: string }> }) {
  const event = eventBySlug((await params).slug);
  if (!event) notFound();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': event.analysis.status === 'available' ? 'Dataset' : 'Article',
    name: event.title,
    headline: event.title,
    description: event.summary,
    url: `${SITE_URL}/bolge/${event.slug}/`,
    inLanguage: 'tr-TR',
    temporalCoverage: String(event.year),
    keywords: [event.province, event.location, categoryLabel(event.category), 'Sentinel-2', 'Türkiye doğa izleme'],
    spatialCoverage: {
      '@type': 'Place',
      name: `${event.location}, ${event.province}`,
      geo: {
        '@type': 'GeoCoordinates',
        latitude: event.coordinates[1],
        longitude: event.coordinates[0],
      },
    },
    ...(event.analysis.status === 'available'
      ? {
          license: 'https://opensource.org/licenses/MIT',
          isAccessibleForFree: true,
          creator: { '@type': 'Organization', name: 'Türkiye Doğa İzleme' },
        }
      : {}),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <EventDetail event={event} />
    </>
  );
}
