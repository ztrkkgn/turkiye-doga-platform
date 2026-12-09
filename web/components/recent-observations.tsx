'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Comparison } from './comparison';
import {
  copernicusBrowserUrl,
  date,
  freshnessLabel,
  number,
  validSummary,
  type Summary,
} from '@/lib/data';
import { monitoringState, type ChangeFeatures, type MonitoringRegion, type MonitoringStatus } from '@/lib/monitoring';
import { loadMonitoringSnapshot, monitoringAssetUrl, type MonitoringSnapshot } from '@/lib/monitoring-source';
import type { NatureEvent } from '@/lib/events';
import './recent-observations.css';

const PilotMap = dynamic(() => import('./pilot-map').then(module => module.PilotMap), {
  ssr: false,
  loading: () => <div className="map-shell map-loading">Güncel bölge haritası hazırlanıyor…</div>,
});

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

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const resolvedSummary = useMemo<Summary | null>(() => {
    if (!summary || !snapshot) return null;
    const resolve = (path: string) => monitoringAssetUrl(path, snapshot.baseUrl);
    return {
      ...summary,
      assets: {
        ...summary.assets,
        aoiUrl: resolve(summary.assets.aoiUrl),
        provenanceUrl: summary.assets.provenanceUrl ? resolve(summary.assets.provenanceUrl) : undefined,
      },
      periods: summary.periods.map(period =>
        period.observation
          ? {
              ...period,
              observation: {
                ...period.observation,
                rgbUrl: resolve(period.observation.rgbUrl),
                swirUrl: period.observation.swirUrl ? resolve(period.observation.swirUrl) : undefined,
                ndviUrl: resolve(period.observation.ndviUrl),
                nbrUrl: resolve(period.observation.nbrUrl),
              },
            }
          : period
      ),
      comparisons: summary.comparisons.fire
        ? {
            fire: {
              ...summary.comparisons.fire,
              dnbrUrl: resolve(summary.comparisons.fire.dnbrUrl),
              ndviDeltaUrl: resolve(summary.comparisons.fire.ndviDeltaUrl),
            },
          }
        : {},
    };
  }, [summary, snapshot]);

  const before = resolvedSummary?.periods.find(period => period.id === 'before')?.observation;
  const after = resolvedSummary?.periods.find(period => period.id === 'after')?.observation;
  const comparison = resolvedSummary?.comparisons.fire;
  const available = state === 'available' && before && after && resolvedSummary && !error;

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
      block: 'nearest',
    });
  }, [highlightedId, regionalCandidates]);

  function handleCopyCoords(id: string, lat: number, lon: number) {
    const text = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(current => (current === id ? null : current)), 2000);
    });
  }

  function handleExportGeoJson() {
    if (!region) return;
    const collection: ChangeFeatures = { type: 'FeatureCollection', features: filteredCandidates };
    downloadBlob(`${region.id}-adaylar.geojson`, JSON.stringify(collection, null, 2), 'application/geo+json;charset=utf-8');
  }

  function handleExportCsv() {
    if (!region) return;
    const header = ['id', 'direction', 'delta_ndvi', 'area_ha', 'pixel_count', 'modified_z', 'latitude', 'longitude', 'before_date', 'after_date'];
    const rows = filteredCandidates.map(item => {
      const p = item.properties;
      const [lon, lat] = item.geometry.coordinates;
      return [
        p.id,
        p.direction,
        p.delta.toFixed(6),
        p.areaHa.toFixed(2),
        p.pixelCount ?? '',
        p.modifiedZ !== undefined ? p.modifiedZ.toFixed(3) : '',
        lat.toFixed(6),
        lon.toFixed(6),
        p.beforeDate,
        p.afterDate,
      ].join(',');
    });
    downloadBlob(`${region.id}-adaylar.csv`, `\uFEFF${[header.join(','), ...rows].join('\n')}\n`, 'text/csv;charset=utf-8');
  }

  function focusCandidateOnRegionalMap(candidateId: string) {
    setHighlightedId(candidateId);
    setShowAllCandidates(true);
    document.getElementById('guncel-bolge-haritasi')?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center',
    });
  }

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
        <strong>{event.location}.</strong> Bu bölüm seçilmiş çalışma penceresindeki güncel izlemeye ayrılmıştır. Yeni
        gözlemlerden hesaplanan işaretler, incelenmesi gereken <strong>aday değişimlerdir</strong>; tarihsel olayın
        yeniden yaşandığı anlamına gelmez.
      </p>
      {loading && (
        <p className="caption" role="status">
          Son izleme kaydı yükleniyor…
        </p>
      )}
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
            <dd>
              {region.latestObservationAt ? date(region.latestObservationAt) : 'Geçerli gözlem kaydı yok'}
              {region.latestObservationAt && (
                <small>
                  <strong>{freshnessLabel(region.latestObservationAt)}</strong> · Sentinel-2 C1 L2A
                </small>
              )}
            </dd>
          </div>
          <div>
            <dt>Referans uydu çekimi</dt>
            <dd>
              {region.referenceObservationAt ? date(region.referenceObservationAt) : 'Karşılaştırma kaydı yok'}
              <small>Tam yörünge ve bulut/gölge kontrollü çift</small>
            </dd>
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
                <small>
                  {region.latestSceneAt
                    ? 'Bulut/gölge veya geçerli alan kapısını geçemedi'
                    : 'Arama penceresinde uygun kayıt yok'}
                </small>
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
            center={[
              (resolvedSummary.bbox[0] + resolvedSummary.bbox[2]) / 2,
              (resolvedSummary.bbox[1] + resolvedSummary.bbox[3]) / 2,
            ]}
            heading="Referans ve son geçerli gözlem."
            eyebrow="GERÇEK SENTINEL-2 / BÖLGESEL KARŞILAŞTIRMA"
            beforeLabel="REFERANS"
            afterLabel="SON GÖZLEM"
          />

          <div className="recent-map-block" id="guncel-bolge-haritasi">
            <div className="section-top">
              <div>
                <span className="eyebrow">ETKİLEŞİMLİ BÖLGE HARİTASI / ADAY KONUMLARI</span>
                <h3>Son gözlem üzerinde aday değişim alanları.</h3>
              </div>
              <p>
                Harita altlığını (Harita · Uydu · Arazi), uydu katmanını (RGB · SWIR · ΔNDVI · dNBR) ve opaklığı
                değiştirerek her adayın sahadaki bağlamını inceleyin.
              </p>
            </div>
            <div className="recent-map-frame">
              <PilotMap
                data={resolvedSummary}
                detail
                defaultOverlay="rgb"
                candidates={filteredCandidates}
                selectedCandidateId={highlightedId}
                onSelectCandidate={candidateId => {
                  setHighlightedId(candidateId);
                  setShowAllCandidates(true);
                }}
              />
            </div>
          </div>

          {regionalCandidates.length > 0 && (
            <div className="candidate-list-block" aria-label="Bölgedeki incelenmemiş değişim adayları">
              <div className="candidate-list-header">
                <div>
                  <span className="eyebrow">OTOMATİK TARAMA ÇIKTISI</span>
                  <h3>İncelenecek aday değişim alanları ({regionalCandidates.length})</h3>
                </div>
                <div className="candidate-header-actions">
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
                  <div className="candidate-exports">
                    <button type="button" onClick={handleExportGeoJson}>
                      GeoJSON ↓
                    </button>
                    <button type="button" onClick={handleExportCsv}>
                      CSV ↓
                    </button>
                  </div>
                </div>
              </div>

              <div className="candidate-rows">
                {visibleCandidates.map(candidate => {
                  const p = candidate.properties;
                  const [lon, lat] = candidate.geometry.coordinates;
                  const isHighlighted = highlightedId === p.id;
                  const isCopied = copiedId === p.id;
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
                          {p.modifiedZ !== undefined ? <span> · |M| {number(Math.abs(p.modifiedZ), 1)}</span> : null}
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
                      <div className="candidate-row-actions">
                        <button
                          type="button"
                          className="candidate-focus-btn"
                          onClick={() => focusCandidateOnRegionalMap(p.id)}
                        >
                          Bölge haritasında gör
                        </button>
                        <button
                          type="button"
                          className="candidate-copy-btn"
                          onClick={() => handleCopyCoords(p.id, lat, lon)}
                        >
                          {isCopied ? 'Kopyalandı ✓' : 'Koordinat'}
                        </button>
                        <a
                          className="candidate-map-link"
                          href={copernicusBrowserUrl(lat, lon, p.afterDate, 15)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Copernicus ↗
                        </a>
                        <Link
                          className="candidate-map-link"
                          href={`/?aday=${encodeURIComponent(p.id)}#turkiye-haritasi`}
                        >
                          Türkiye haritası ↗
                        </Link>
                      </div>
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
              İşaretler NDVI farkına dayanır; kayıp, yangın, kesim veya iyileşmenin kesin kanıtı değildir. Mevsim, tarım,
              nem ve veri maskesi farkları da sinyali etkileyebilir.{' '}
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
            Veri kaynağı:{' '}
            {snapshot?.origin === 'repository'
              ? 'otomatik güncellenen açık kaynak deposu'
              : 'bu sürümle kaydedilmiş yerel çıktı'}
            . Güncellik sınırı: son uydu çekiminden itibaren {status.freshnessMaxAgeDays} gün. Düzenli tarama seçilmiş
            çalışma alanlarını kapsar; Türkiye’nin tamamı taranmaz.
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
