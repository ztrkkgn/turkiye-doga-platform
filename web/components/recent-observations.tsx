'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { Comparison } from './comparison';
import { date, number, validSummary, type Summary } from '@/lib/data';
import { monitoringState, type ChangeFeatures, type MonitoringRegion, type MonitoringStatus } from '@/lib/monitoring';
import { loadMonitoringSnapshot, monitoringAssetUrl, type MonitoringSnapshot } from '@/lib/monitoring-source';
import type { NatureEvent } from '@/lib/events';
import './recent-observations.css';

const STATUS_URL = '/data/monitoring/status.json';
const labels = {
  available: 'Karşılaştırılabilir gözlemler',
  stale: 'Güncel görüntü yetersiz',
  error: 'İzleme kontrolünde sorun',
  'insufficient-data': 'Yeterli geçerli gözlem yok',
};

type DirectionFilter = 'all' | 'decrease' | 'increase';

function timestamp(value: string) {
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  }).format(new Date(value));
}

export function RecentObservations({
  event,
  compactUnmonitored = false,
}: {
  event: NatureEvent;
  compactUnmonitored?: boolean;
}) {
  const headingId = useId();
  const [status, setStatus] = useState<MonitoringStatus | null>(null);
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [region, setRegion] = useState<MonitoringRegion | undefined>();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [showAllCandidates, setShowAllCandidates] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    const readHighlight = () => {
      const params = new URLSearchParams(window.location.search);
      const candidate = params.get('aday');
      setHighlightedId(candidate);
      if (candidate) setShowAllCandidates(true);
    };
    readHighlight();
    window.addEventListener('popstate', readHighlight);
    return () => window.removeEventListener('popstate', readHighlight);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setStatus(null);
    setSnapshot(null);
    setRegion(undefined);
    setSummary(null);

    async function load() {
      try {
        const loaded = await loadMonitoringSnapshot(controller.signal);
        const value = loaded.status;
        if (controller.signal.aborted) return;
        setStatus(value);
        setSnapshot(loaded);
        const selected = value.regions.find(item => item.eventId === event.id);
        setRegion(selected);
        if (!selected || monitoringState(selected, value.freshnessMaxAgeDays) !== 'available' || !selected.summaryUrl) return;
        const summaryUrl = monitoringAssetUrl(selected.summaryUrl, loaded.baseUrl);
        const result = await fetch(
          loaded.origin === 'repository' ? `${summaryUrl}?snapshot=${encodeURIComponent(value.checkedAt)}` : summaryUrl,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!result.ok) throw new Error('summary-unavailable');
        const data: unknown = await result.json();
        const prefix = selected.summaryUrl.slice(0, selected.summaryUrl.lastIndexOf('/') + 1);
        if (!validSummary(data, prefix) || data.id !== selected.id) throw new Error('invalid-summary');
        const before = data.periods.find(period => period.id === 'before')?.observation;
        const after = data.periods.find(period => period.id === 'after')?.observation;
        if (
          !before ||
          !after ||
          Date.parse(before.datetime) !== Date.parse(selected.referenceObservationAt!) ||
          Date.parse(after.datetime) !== Date.parse(selected.latestObservationAt!)
        ) {
          throw new Error('invalid-summary');
        }
        if (!controller.signal.aborted) setSummary(data);
      } catch (problem) {
        if (controller.signal.aborted) return;
        const message = problem instanceof Error ? problem.message : '';
        setError(
          message.startsWith('invalid-')
            ? 'Güncel izleme kaydı doğrulama kontrolünden geçmedi. Görüntüler ve aday değişimler gösterilmiyor.'
            : 'Güncel izleme verisi yüklenemedi. Son uydu gözlemlerine şu anda erişilemiyor.'
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [event.id]);

  const state = region && status ? monitoringState(region, status.freshnessMaxAgeDays) : undefined;
  const observation = (id: string) => {
    const raw = summary?.periods.find(period => period.id === id)?.observation;
    return raw && snapshot
      ? {
          ...raw,
          rgbUrl: monitoringAssetUrl(raw.rgbUrl, snapshot.baseUrl),
          ndviUrl: monitoringAssetUrl(raw.ndviUrl, snapshot.baseUrl),
          nbrUrl: monitoringAssetUrl(raw.nbrUrl, snapshot.baseUrl),
        }
      : undefined;
  };
  const before = observation('before');
  const after = observation('after');
  const comparison = summary?.comparisons.fire;
  const available = state === 'available' && before && after && !error;

  const regionalCandidates = useMemo<ChangeFeatures['features']>(() => {
    if (!snapshot || !region) return [];
    return snapshot.changes.features
      .filter(feature => feature.properties.regionId === region.id)
      .sort((a, b) => b.properties.areaHa - a.properties.areaHa);
  }, [snapshot, region]);

  const decreaseCount = useMemo(
    () => regionalCandidates.filter(item => item.properties.direction === 'decrease').length,
    [regionalCandidates]
  );
  const increaseCount = useMemo(
    () => regionalCandidates.filter(item => item.properties.direction === 'increase').length,
    [regionalCandidates]
  );
  const filteredCandidates = useMemo(
    () =>
      directionFilter === 'all'
        ? regionalCandidates
        : regionalCandidates.filter(item => item.properties.direction === directionFilter),
    [regionalCandidates, directionFilter]
  );
  const visibleCandidates = showAllCandidates ? filteredCandidates : filteredCandidates.slice(0, 8);

  useEffect(() => {
    if (!highlightedId || regionalCandidates.length === 0) return;
    const row = document.getElementById(`aday-${highlightedId}`);
    row?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [highlightedId, regionalCandidates]);

  if (compactUnmonitored && !region && !loading && !error) {
    return (
      <section id="guncel-gozlemler" className="content-width recent-observations recent-compact" aria-labelledby={headingId}>
        <div className="scope-note" role="note">
          <span id={headingId}>DÜZENLİ UYDU TARAMASI KAPSAMI</span>
          <p>
            <strong>{event.location}</strong> alanı günlük otomatik NDVI tarama pencereleri arasında yer almaz.
            Mevcut otomatik tarama yalnızca seçili dört kara/orman çalışma penceresini kapsar; su ve sulak alan olayları
            mevsimsel su seviyesi doğrulaması tamamlanmadan otomatik kayıp analizine dahil edilmez.
          </p>
        </div>
      </section>
    );
  }

  const priorPairExpired = Boolean(
    region?.latestObservationAt &&
      status &&
      Date.now() - Date.parse(region.latestObservationAt) > status.freshnessMaxAgeDays * 86400000
  );

  return (
    <section id="guncel-gozlemler" className="content-width recent-observations" aria-labelledby={headingId}>
      <div className="section-top">
        <div>
          <span className="eyebrow">BÖLGESEL İZLEME / SON GÖZLEMLER</span>
          <h2 id={headingId}>Son uydu gözlemleri.</h2>
        </div>
        {state && !error && (
          <span className="recent-status" data-state={state}>
            {labels[state]}
          </span>
        )}
      </div>
      <p className="recent-intro">
        <strong>{event.location}.</strong> Bu bölüm seçilmiş çalışma penceresindeki güncel izlemeye ayrılmıştır. Yeni gözlemlerden hesaplanan işaretler,
        incelenmesi gereken <strong>aday değişimlerdir</strong>; tarihsel olayın yeniden yaşandığı anlamına gelmez.
      </p>
      {loading && <p className="caption" role="status">Son izleme kaydı yükleniyor…</p>}
      {error && (
        <div className="scope-note" role="alert">
          <span>VERİ YÜKLENEMEDİ</span>
          <p>{error}</p>
        </div>
      )}

      {status && region && state === 'available' && (
        <dl className="recent-dates">
          <div>
            <dt>Son veri kontrolü</dt>
            <dd>
              {timestamp(status.checkedAt)}
              <small>Türkiye saati · görüntü çekim tarihi değildir</small>
            </dd>
          </div>
          <div>
            <dt>Son geçerli uydu çekimi</dt>
            <dd>{region.latestObservationAt ? date(region.latestObservationAt) : 'Geçerli gözlem kaydı yok'}</dd>
          </div>
          <div>
            <dt>Referans uydu çekimi</dt>
            <dd>{region.referenceObservationAt ? date(region.referenceObservationAt) : 'Karşılaştırma kaydı yok'}</dd>
          </div>
        </dl>
      )}

      {status && region && state !== 'available' && !error && (
        <>
          <dl className="recent-dates">
            <div>
              <dt>Son veri kontrolü</dt>
              <dd>
                {timestamp(status.checkedAt)}
                <small>Türkiye saati · katalog kontrol zamanı</small>
              </dd>
            </div>
            <div>
              <dt>Katalogdaki son geçiş</dt>
              <dd>
                {region.latestSceneAt ? date(region.latestSceneAt) : 'Yeni geçiş kaydı yok'}
                <small>{region.latestSceneAt ? 'Bulut/gölge veya geçerli alan kapısını geçemedi' : 'Arama penceresinde uygun kayıt yok'}</small>
              </dd>
            </div>
            <div>
              <dt>Önceki geçerli çekim çifti</dt>
              <dd>
                {region.referenceObservationAt && region.latestObservationAt
                  ? `${date(region.referenceObservationAt)} → ${date(region.latestObservationAt)}`
                  : 'Önceki çift kaydı yok'}
                {priorPairExpired && (
                  <small>{status.freshnessMaxAgeDays} günlük güncellik sınırını aştığı için güncel katmana alınmaz</small>
                )}
              </dd>
            </div>
          </dl>
          <div className="scope-note" role="note">
            <span>
              {state === 'stale' ? 'GÜNCELLİK SINIRI' : state === 'error' ? 'KONTROL TAMAMLANAMADI' : 'YENİ GEÇERLİ GÖZLEM YOK'}
            </span>
            <p>
              {region.reason ||
                (state === 'stale'
                  ? `Son geçerli uydu çekimi ${status.freshnessMaxAgeDays} günlük güncellik sınırını aşıyor. Güncel karşılaştırma gösterilmiyor.`
                  : state === 'error'
                  ? 'Bu alanın son veri kontrolü tamamlanamadı. Güncel sonuç gösterilmiyor.'
                  : 'Bulut, veri kalitesi veya gözlem sayısı güncel bir karşılaştırma için yeterli değil. Önceki çekim çifti arşivde korunur ancak güncel aday katmanına dahil edilmez.')}
            </p>
          </div>
        </>
      )}

      {status && !region && !error && (
        <div className="scope-note" role="note">
          <span>DÜZENLİ TARAMA KAPSAMI</span>
          <p>Bu olay alanı düzenli taramada değil. Bu sayfadaki tarihsel kayıt, güncel bir uydu analizi olarak yorumlanamaz.</p>
        </div>
      )}

      {available && (
        <>
          <div className="recent-metrics">
            <p>
              <strong>{region!.candidateCount}</strong> incelenecek aday değişim alanı
            </p>
            {regionalCandidates.length > 0 && (
              <p>
                <strong>{decreaseCount}</strong> azalış (↓) · <strong>{increaseCount}</strong> artış (↑)
              </p>
            )}
            {comparison && (
              <p>
                <strong>
                  {comparison.ndviDeltaMean > 0 ? '+' : ''}
                  {number(comparison.ndviDeltaMean, 3)}
                </strong>{' '}
                ortak geçerli kara piksellerinde ortalama NDVI farkı
              </p>
            )}
          </div>

          <Comparison
            before={before}
            after={after}
            heading="Referans ve son geçerli gözlem."
            eyebrow="GERÇEK SENTINEL-2 / BÖLGESEL KARŞILAŞTIRMA"
            beforeLabel="REFERANS"
            afterLabel="SON GÖZLEM"
          />

          {regionalCandidates.length > 0 && (
            <div className="candidate-list-block" aria-label="Bölgedeki incelenmemiş değişim adayları">
              <div className="candidate-list-header">
                <div>
                  <span className="eyebrow">OTOMATİK TARAMA ÇIKTISI</span>
                  <h3>İncelenecek aday değişim alanları ({regionalCandidates.length})</h3>
                </div>
                <div className="candidate-direction-filters" role="group" aria-label="Aday yönüne göre filtrele">
                  <button
                    type="button"
                    aria-pressed={directionFilter === 'all'}
                    onClick={() => setDirectionFilter('all')}
                  >
                    Tümü ({regionalCandidates.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={directionFilter === 'decrease'}
                    onClick={() => setDirectionFilter('decrease')}
                  >
                    ↓ Azalış ({decreaseCount})
                  </button>
                  <button
                    type="button"
                    aria-pressed={directionFilter === 'increase'}
                    onClick={() => setDirectionFilter('increase')}
                  >
                    ↑ Artış ({increaseCount})
                  </button>
                </div>
              </div>

              <div className="candidate-rows">
                {visibleCandidates.map(candidate => {
                  const p = candidate.properties;
                  const [lon, lat] = candidate.geometry.coordinates;
                  const isHighlighted = highlightedId === p.id;
                  return (
                    <div
                      key={p.id}
                      id={`aday-${p.id}`}
                      className={`candidate-row${isHighlighted ? ' is-highlighted' : ''}`}
                    >
                      <span className={`candidate-badge ${p.direction}`}>
                        {p.direction === 'decrease' ? '↓ Azalış' : '↑ Artış'}
                      </span>
                      <div className="candidate-stat">
                        <small>Ortalama ΔNDVI</small>
                        <strong>
                          {p.delta > 0 ? '+' : ''}
                          {number(p.delta, 3)}
                        </strong>
                      </div>
                      <div className="candidate-stat">
                        <small>Bağlı küme alanı</small>
                        <strong>
                          {number(p.areaHa, 2)} ha
                          {p.pixelCount ? <span> · {p.pixelCount} piksel</span> : null}
                        </strong>
                      </div>
                      <div className="candidate-coords">
                        <small>Temsil konumu</small>
                        <span>
                          {number(lat, 4)}°K, {number(lon, 4)}°D
                        </span>
                      </div>
                      <Link
                        className="candidate-map-link"
                        href={`/?aday=${encodeURIComponent(p.id)}#turkiye-haritasi`}
                      >
                        Haritada seç ↗
                      </Link>
                    </div>
                  );
                })}
              </div>

              {filteredCandidates.length > 8 && (
                <button
                  type="button"
                  className="candidate-expand-btn"
                  onClick={() => setShowAllCandidates(prev => !prev)}
                >
                  {showAllCandidates
                    ? 'Listeyi daralt (ilk 8 aday)'
                    : `Tüm ${filteredCandidates.length} adayı göster ↓`}
                </button>
              )}
            </div>
          )}

          <div className="scope-note" role="note">
            <span>ADAY DEĞİŞİM / DOĞRULANMAMIŞ</span>
            <p>
              İşaretler NDVI farkına dayanır; kayıp, yangın, kesim veya iyileşmenin kesin kanıtı değildir. Mevsim, tarım, nem ve veri maskesi farkları da sinyali etkileyebilir.{' '}
              {region!.candidateCount === 0
                ? 'Aday bulunmaması, alanda değişim olmadığı anlamına gelmez.'
                : 'Neden ve etki için görüntülerin ve saha bilgisinin ayrıca incelenmesi gerekir.'}
            </p>
          </div>
        </>
      )}

      {status && (
        <>
          <p className="caption">
            Veri kaynağı: {snapshot?.origin === 'repository' ? 'otomatik güncellenen açık kaynak deposu' : 'bu sürümle kaydedilmiş yerel çıktı'}. Güncellik sınırı: son uydu çekiminden itibaren{' '}
            {status.freshnessMaxAgeDays} gün. Düzenli tarama seçilmiş çalışma alanlarını kapsar; Türkiye’nin tamamı taranmaz.
          </p>
          <details className="recent-method">
            <summary>İzleme yöntemi ve sınırları</summary>
            <p>{status.method.description}</p>
            <ul>
              {status.method.limitations.map((limitation, index) => (
                <li key={index}>{limitation}</li>
              ))}
            </ul>
            <p>
              {status.method.name} · {status.method.version}
            </p>
          </details>
          <div className="recent-downloads">
            <a href={monitoringAssetUrl(STATUS_URL, snapshot?.baseUrl ?? '')} download>
              İzleme kaydını indir ↓
            </a>
            {available && region?.summaryUrl && (
              <a href={monitoringAssetUrl(region.summaryUrl, snapshot?.baseUrl ?? '')} download>
                Gözlem analizini indir ↓
              </a>
            )}
          </div>
        </>
      )}
    </section>
  );
}
