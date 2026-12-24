import Link from 'next/link';
import { PilotViewer } from './pilot-viewer';
import { PostFireBridge } from './post-fire-bridge';
import { RecentObservations } from './recent-observations';
import { analysisLabel, categoryLabel, eventDateLabel, type NatureEvent } from '@/lib/events';
import monitoringRecord from '../public/data/monitoring/status.json';

function Sources({ event }: { event: NatureEvent }) {
  return (
    <section>
      <span className="eyebrow">KAYNAKLAR / OLAYIN KAYDI</span>
      <h2>İzlenebilir bir kaynak zinciri.</h2>
      <ul className="sources-list">
        {event.sources.map(source => (
          <li key={source.url}>
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {source.title} ↗
            </a>
            <p className="caption">{source.publisher}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Context({ event }: { event: NatureEvent }) {
  return (
    <>
      <section>
        <span className="eyebrow">OLAYIN BAĞLAMI</span>
        <h2>Burada ne oldu?</h2>
        {event.story.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </section>
      <section>
        <span className="eyebrow">KONUM / YAKLAŞIK BÖLGE İŞARETİ</span>
        <h2>{event.location}</h2>
        <p>{event.coordinateNote}</p>
        <p className="caption">
          Harita işareti: {new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 }).format(event.coordinates[1])}°K,{' '}
          {new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 }).format(event.coordinates[0])}°D. Bu işaret bir
          alan sınırı değildir.
        </p>
      </section>
      <Sources event={event} />
    </>
  );
}

export function EventDetail({ event }: { event: NatureEvent }) {
  const hasHistoricalAnalysis = event.analysis.status === 'available' && Boolean(event.analysis.summaryUrl);
  const isMonitoredRegion = monitoringRecord.regions.some(region => region.eventId === event.id);

  return (
    <>
      <header className="intro region-hero">
        <div className="region-hero-main">
          <Link className="text-link region-back-link" href="/#olaylar">
            ← Türkiye’deki olaylar
          </Link>
          <span className={`category-label ${event.category}`}>
            {categoryLabel(event.category)} · {event.province} · {eventDateLabel(event)}
          </span>
          <h1>{event.title}</h1>
        </div>
        <div className="intro-note region-hero-note">
          <p>{event.location}</p>
          <span>{event.summary}</span>
          <div className="region-badges">
            <span className={`analysis-status ${event.analysis.status}`}>{analysisLabel(event)}</span>
            <span className={`monitoring-pill ${isMonitoredRegion ? 'active' : 'inactive'}`}>
              {isMonitoredRegion ? 'Düzenli uydu taramasında' : 'Düzenli tarama dışında'}
            </span>
          </div>
        </div>
      </header>

      <nav className="region-nav" aria-label="Bölge sayfası bölümleri">
        {hasHistoricalAnalysis && <a href="#olay-analizi">Tarihsel olay analizi ({event.year}) ↓</a>}
        {hasHistoricalAnalysis && isMonitoredRegion && <a href="#donemler-arasi">Olay döneminden bugüne ↓</a>}
        {isMonitoredRegion && <a href="#guncel-gozlemler">Son uydu gözlemleri (Güncel) ↓</a>}
        <a href="#baglam-kaynaklar">Olayın bağlamı ve kaynaklar ↓</a>
        {!isMonitoredRegion && <a href="#guncel-gozlemler">Tarama kapsamı notu ↓</a>}
      </nav>

      {hasHistoricalAnalysis && event.analysis.summaryUrl ? (
        <>
          <PilotViewer summaryUrl={event.analysis.summaryUrl} event={event} detail showHeader={false} />
          {isMonitoredRegion && <PostFireBridge event={event} summaryUrl={event.analysis.summaryUrl} />}
          <RecentObservations event={event} />
          <article
            id="baglam-kaynaklar"
            className="method-page region-context-page"
            aria-label={`${event.title} olayının bağlamı ve kaynakları`}
          >
            <div className="method-body">
              <Context event={event} />
              <Link className="primary-link" href="/#olaylar">
                Türkiye’deki olaylara dön <span>↗</span>
              </Link>
            </div>
          </article>
        </>
      ) : isMonitoredRegion ? (
        <>
          <RecentObservations event={event} />
          <article id="baglam-kaynaklar" className="method-page region-context-page">
            <div className="scope-note" role="note">
              <span>OLAY DÖNEMİNİN UYDU ANALİZİ HENÜZ YOK</span>
              <p>
                Bu sayfa, kaynaklarla belgelenen {event.year} tarihli olayın kaydıdır. Platform bu olayın yaşandığı dönem
                için henüz uydu görüntüsü karşılaştırması, kayıp ölçümü veya iyileşme analizi yayımlamadı. Yukarıdaki
                bölüm yalnız seçili çalışma alanındaki güncel gözlemleri gösterir.
              </p>
            </div>
            <div className="method-body">
              <Context event={event} />
              <section>
                <h2>Bu kaydı nasıl okumalı?</h2>
                <p>
                  Olayın tarihini, konumunu ve anlatısını yukarıdaki kaynaklardan doğrulayabilirsiniz. Başka kurumların
                  veya araştırmaların bildirdiği sonuçlar, platformun kendi uydu analizi değildir. Yaklaşık konum işareti
                  olayın etki alanını göstermez.
                </p>
                <Link className="text-link" href="/metodoloji/">
                  Yöntem ve verinin sınırları ↗
                </Link>
              </section>
              <Link className="primary-link" href="/#olaylar">
                Türkiye’deki olaylara dön <span>↗</span>
              </Link>
            </div>
          </article>
        </>
      ) : (
        <>
          <article id="baglam-kaynaklar" className="method-page region-context-page">
            <div className="scope-note" role="note">
              <span>OLAY DÖNEMİNİN UYDU ANALİZİ HENÜZ YOK</span>
              <p>
                Bu sayfa, kaynaklarla belgelenen tarihsel olayın kaydıdır. Platform bu vaka için henüz uydu tabanlı su
                alanı hesabı, kıyı değişimi katmanı veya zaman serisi yayımlamadı.
              </p>
            </div>
            <div className="method-body">
              <Context event={event} />
              <section>
                <h2>Bu kaydı nasıl okumalı?</h2>
                <p>
                  Olayın dönemini, konumunu ve anlatısını yukarıdaki kaynaklardan doğrulayabilirsiniz. Başka kurumların
                  veya araştırmaların bildirdiği sonuçlar, platformun kendi uydu analizi değildir. Yaklaşık konum işareti
                  olayın etki alanını göstermez.
                </p>
                <Link className="text-link" href="/metodoloji/">
                  Yöntem ve verinin sınırları ↗
                </Link>
              </section>
              <Link className="primary-link" href="/#olaylar">
                Türkiye’deki olaylara dön <span>↗</span>
              </Link>
            </div>
          </article>
          <RecentObservations event={event} compactUnmonitored />
        </>
      )}
    </>
  );
}
