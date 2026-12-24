'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  EVENTS,
  categoryLabel,
  analysisLabel,
  eventDateLabel,
  filterEvents,
  type EventCategory,
  type NatureEvent,
} from '@/lib/events';
import {
  copernicusBrowserUrl,
  date,
  freshnessLabel,
  number,
  shortDate,
  validSummary,
  type Summary,
} from '@/lib/data';
import { monitoringState, type MonitoringStatus, type ChangeFeatures } from '@/lib/monitoring';
import { loadMonitoringSnapshot, monitoringAssetUrl, type MonitoringSnapshot } from '@/lib/monitoring-source';

type ChangeFeature = ChangeFeatures['features'][number];
type SortMode = 'default' | 'newest' | 'candidates' | 'analyzed';

const CountryMap = dynamic(() => import('./country-map').then(module => module.CountryMap), {
  ssr: false,
  loading: () => (
    <div className="country-map-shell">
      <div className="country-map-loading">Türkiye haritası hazırlanıyor…</div>
    </div>
  ),
});

export function TurkeyExplorer() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<EventCategory | 'all'>('all');
  const [analyzedOnly, setAnalyzedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('default');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, Summary>>({});
  const [monitoringSummaries, setMonitoringSummaries] = useState<Record<string, Summary>>({});
  const [dataError, setDataError] = useState(false);
  const [monitoring, setMonitoring] = useState<MonitoringStatus | null>(null);
  const [snapshotInfo, setSnapshotInfo] = useState<MonitoringSnapshot | null>(null);
  const [changes, setChanges] = useState<ChangeFeatures>({ type: 'FeatureCollection', features: [] });
  const [selectedChange, setSelectedChange] = useState<ChangeFeature | null>(null);
  const [monitoringError, setMonitoringError] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const initialQueryEventHandled = useRef(false);
  const initialQueryCandidateHandled = useRef(false);

  const filtered = useMemo(() => filterEvents(EVENTS, query, category, analyzedOnly), [query, category, analyzedOnly]);

  const regionByEventId = useMemo(() => {
    const map = new Map<string, MonitoringStatus['regions'][number]>();
    monitoring?.regions.forEach(region => map.set(region.eventId, region));
    return map;
  }, [monitoring]);

  const shown = useMemo(() => {
    const copy = [...filtered];
    if (sortBy === 'newest') {
      copy.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'tr'));
    } else if (sortBy === 'candidates') {
      copy.sort((a, b) => {
        const regA = regionByEventId.get(a.id);
        const regB = regionByEventId.get(b.id);
        const countA =
          regA && monitoring && monitoringState(regA, monitoring.freshnessMaxAgeDays) === 'available'
            ? regA.candidateCount
            : -1;
        const countB =
          regB && monitoring && monitoringState(regB, monitoring.freshnessMaxAgeDays) === 'available'
            ? regB.candidateCount
            : -1;
        return countB - countA || b.year - a.year;
      });
    } else if (sortBy === 'analyzed') {
      copy.sort((a, b) => {
        const availA = a.analysis.status === 'available' ? 1 : 0;
        const availB = b.analysis.status === 'available' ? 1 : 0;
        return availB - availA || b.year - a.year;
      });
    }
    return copy;
  }, [filtered, sortBy, regionByEventId, monitoring]);

  const selected = shown.find(event => event.id === selectedId);
  const selectedMonitoringRegion = selected ? regionByEventId.get(selected.id) : undefined;
  const selectedMonitoringState =
    selectedMonitoringRegion && monitoring
      ? monitoringState(selectedMonitoringRegion, monitoring.freshnessMaxAgeDays)
      : undefined;
  const analysisCount = EVENTS.filter(event => event.analysis.status === 'available').length;

  const visibleChanges = useMemo<ChangeFeatures>(
    () => ({
      type: 'FeatureCollection',
      features: changes.features.filter(
        feature =>
          shown.some(event => event.id === feature.properties.eventId) &&
          monitoring?.regions.some(
            region =>
              region.id === feature.properties.regionId &&
              region.eventId === feature.properties.eventId &&
              monitoringState(region, monitoring.freshnessMaxAgeDays) === 'available' &&
              region.latestObservationAt === feature.properties.afterDate &&
              region.referenceObservationAt === feature.properties.beforeDate
          )
      ),
    }),
    [changes, shown, monitoring]
  );

  const visibleMonitoredCount = useMemo(() => {
    if (!monitoring) return 0;
    return monitoring.regions.filter(region => shown.some(event => event.id === region.eventId)).length;
  }, [monitoring, shown]);

  const selectedChangeEvent = selectedChange ? EVENTS.find(event => event.id === selectedChange.properties.eventId) : null;

  useEffect(() => {
    if (initialQueryEventHandled.current) return;
    initialQueryEventHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    const eventParam = params.get('olay');
    if (eventParam) {
      const target = EVENTS.find(item => item.slug === eventParam || item.id === eventParam);
      if (target) setSelectedId(target.id);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      EVENTS.filter(event => event.analysis.status === 'available').map(async event => {
        try {
          const url = event.analysis.summaryUrl;
          if (!url) throw new Error('missing');
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) throw new Error('unavailable');
          const value: unknown = await response.json();
          if (!validSummary(value, url.slice(0, url.lastIndexOf('/') + 1)) || value.id !== event.id)
            throw new Error('invalid');
          return [event.id, value] as const;
        } catch {
          if (!controller.signal.aborted) setDataError(true);
          return null;
        }
      })
    ).then(results => {
      if (!controller.signal.aborted) setSummaries(Object.fromEntries(results.filter(result => result !== null)));
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const snapshot = await loadMonitoringSnapshot(controller.signal);
        if (controller.signal.aborted) return;
        setMonitoring(snapshot.status);
        setSnapshotInfo(snapshot);
        setChanges(snapshot.changes);
        setMonitoringError(false);

        const entries = await Promise.all(
          snapshot.status.regions.map(async region => {
            if (monitoringState(region, snapshot.status.freshnessMaxAgeDays) !== 'available' || !region.summaryUrl) {
              return null;
            }
            try {
              const url = monitoringAssetUrl(region.summaryUrl, snapshot.baseUrl);
              const res = await fetch(
                snapshot.origin === 'repository'
                  ? `${url}?snapshot=${encodeURIComponent(snapshot.status.checkedAt)}`
                  : url,
                { signal: controller.signal, cache: 'no-store' }
              );
              if (!res.ok) return null;
              const raw: unknown = await res.json();
              const prefix = region.summaryUrl.slice(0, region.summaryUrl.lastIndexOf('/') + 1);
              if (!validSummary(raw, prefix) || raw.id !== region.id) return null;
              const resolved: Summary = {
                ...raw,
                periods: raw.periods.map(p =>
                  p.observation
                    ? {
                        ...p,
                        observation: {
                          ...p.observation,
                          rgbUrl: monitoringAssetUrl(p.observation.rgbUrl, snapshot.baseUrl),
                          swirUrl: p.observation.swirUrl
                            ? monitoringAssetUrl(p.observation.swirUrl, snapshot.baseUrl)
                            : undefined,
                          ndviUrl: monitoringAssetUrl(p.observation.ndviUrl, snapshot.baseUrl),
                          nbrUrl: monitoringAssetUrl(p.observation.nbrUrl, snapshot.baseUrl),
                        },
                      }
                    : p
                ),
              };
              return [region.eventId, resolved] as const;
            } catch {
              return null;
            }
          })
        );
        if (!controller.signal.aborted) {
          setMonitoringSummaries(Object.fromEntries(entries.filter(item => item !== null)));
        }
      } catch {
        if (!controller.signal.aborted) {
          setMonitoringError(true);
          setChanges({ type: 'FeatureCollection', features: [] });
        }
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 300000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (initialQueryCandidateHandled.current || changes.features.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const candidateId = params.get('aday');
    if (!candidateId) {
      initialQueryCandidateHandled.current = true;
      return;
    }
    const found = changes.features.find(f => f.properties.id === candidateId);
    initialQueryCandidateHandled.current = true;
    if (found) {
      setSelectedChange(found);
      setSelectedId(found.properties.eventId);
    }
  }, [changes]);

  useEffect(() => {
    setSelectedChange(null);
  }, [query, category, analyzedOnly]);

  function syncUrlSelection(eventId: string | null, candidateId: string | null) {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('olay');
    url.searchParams.delete('aday');
    if (candidateId) {
      url.searchParams.set('aday', candidateId);
    } else if (eventId) {
      const ev = EVENTS.find(item => item.id === eventId);
      if (ev) url.searchParams.set('olay', ev.slug);
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function selectEvent(id: string | null) {
    setSelectedId(id);
    setSelectedChange(null);
    setShareCopied(false);
    syncUrlSelection(id, null);
  }

  function handleCopyShareLink() {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.hash = 'turkiye-haritasi';
    navigator.clipboard?.writeText(url.toString()).then(() => {
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    });
  }

  function reset() {
    setQuery('');
    setCategory('all');
    setAnalyzedOnly(false);
    setSortBy('default');
    selectEvent(null);
  }

  function selectFromList(event: NatureEvent) {
    selectEvent(event.id);
    document.getElementById('turkiye-haritasi')?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  return (
    <>
      <section className="intro country-intro">
        <div>
          <span className="eyebrow">GÜNCEL GÖZLEM / TÜRKİYE</span>
          <h1>
            Bir ülke. <br />
            <em>Değişen doğası.</em>
          </h1>
        </div>
        <div className="intro-note">
          <p>
            Yangınlardan sulak alanlara, <br />
            doğadaki değişimin izini sürün.
          </p>
          <span>Kaynağı belgelenmiş olaylar. Gerçek Sentinel-2 uydu analizleri.</span>
        </div>
      </section>

      <section className="country-discovery" aria-label="Türkiye doğa olaylarını keşfet">
        <div className="monitoring-strip">
          <span>
            <i /> Düzenli uydu izleme
          </span>
          {monitoring ? (
            <p>
              {visibleMonitoredCount === monitoring.regions.length
                ? `${monitoring.regions.length} seçili alan`
                : `${monitoring.regions.length} seçili alandan ${visibleMonitoredCount} tanesi filtrede`}{' '}
              · {visibleChanges.features.length} görünür değişim adayı{' '}
              <span>
                Son kontrol:{' '}
                {new Intl.DateTimeFormat('tr-TR', {
                  day: 'numeric',
                  month: 'long',
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Europe/Istanbul',
                }).format(new Date(monitoring.checkedAt))}
              </span>
            </p>
          ) : (
            <p>
              {monitoringError
                ? 'Güncel izleme kaydına ulaşılamadı. Olay arşivi aşağıda kullanılabilir.'
                : 'Son uydu izleme kaydı yükleniyor…'}
            </p>
          )}
        </div>

        {monitoring && (
          <div className="freshness-strip" aria-label="İzlenen bölgelerin son uydu çekim tazeliği">
            {monitoring.regions.map(region => {
              const ev = EVENTS.find(item => item.id === region.eventId);
              const regionState = monitoringState(region, monitoring.freshnessMaxAgeDays);
              const isActive = selectedId === region.eventId;
              return (
                <button
                  key={region.id}
                  type="button"
                  className={`freshness-pill${isActive ? ' is-active' : ''}`}
                  data-state={regionState}
                  onClick={() => {
                    if (category !== 'all' && ev && ev.category !== category) setCategory('all');
                    if (query) setQuery('');
                    if (analyzedOnly) setAnalyzedOnly(false);
                    selectEvent(region.eventId);
                  }}
                >
                  <span className="freshness-pill-head">
                    <i aria-hidden="true" />
                    <strong>{ev?.title.split(' · ')[0] ?? region.title}</strong>
                    <small>
                      {regionState === 'available' && region.latestObservationAt
                        ? freshnessLabel(region.latestObservationAt)
                        : 'Yeni çekim bekleniyor'}
                    </small>
                  </span>
                  <span className="freshness-pill-meta">
                    {region.latestObservationAt ? `Son çekim: ${shortDate(region.latestObservationAt)}` : 'Kayıt yok'}
                    {regionState === 'available' ? ` · ${region.candidateCount} aday` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="event-filters">
          <div className="category-filters" role="group" aria-label="Olay türü">
            {(
              [
                ['all', 'Tüm olaylar'],
                ['fire', 'Yangınlar'],
                ['water', 'Su ve sulak alanlar'],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={category === value}
                onClick={() => {
                  setCategory(value);
                  selectEvent(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="event-search">
            <span className="sr-only">İl, olay, kategori veya yıl ara</span>
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                selectEvent(null);
              }}
              placeholder="İl, olay, kuraklık veya yıl ara"
            />
          </label>
        </div>

        <div className="country-explorer" id="turkiye-haritasi">
          <aside className="country-panel" aria-live="polite">
            {selectedChange && selectedChangeEvent ? (
              <>
                <div className="panel-back-row">
                  <button type="button" className="back-to-country" onClick={() => selectEvent(null)}>
                    ← Ülke görünümü
                  </button>
                  <button
                    type="button"
                    className="back-to-country"
                    onClick={() => {
                      setSelectedChange(null);
                      syncUrlSelection(selectedChangeEvent.id, null);
                    }}
                  >
                    Olay özeti
                  </button>
                </div>
                <span className="eyebrow">OTOMATİK TARAMA / İNCELEME ADAYI</span>
                <h2>NDVI {selectedChange.properties.direction === 'decrease' ? 'azalış' : 'artış'} adayı</h2>
                <p className="event-location">{selectedChangeEvent.location}</p>
                <div className="candidate-metric">
                  <div>
                    <span>Ortalama NDVI farkı</span>
                    <strong className={selectedChange.properties.direction === 'increase' ? 'gain-value' : undefined}>
                      {selectedChange.properties.delta > 0 ? '+' : ''}
                      {number(selectedChange.properties.delta, 3)}
                    </strong>
                  </div>
                  <div className="candidate-area-sub">
                    <span>Bağlı küme alanı</span>
                    <b>
                      {number(selectedChange.properties.areaHa, 2)} ha
                      {selectedChange.properties.pixelCount ? ` · ${selectedChange.properties.pixelCount} piksel` : ''}
                    </b>
                  </div>
                </div>
                <p className="selected-date">
                  {date(selectedChange.properties.beforeDate)} → {date(selectedChange.properties.afterDate)}
                </p>
                <p className="selected-evidence">
                  Bu nokta, yeni uydu gözlemleri arasında hesaplanan aykırı spektral değişimi gösterir. Yerinde
                  doğrulanmış kayıp, yangın veya iyileşme sonucu değildir.
                </p>
                <Link
                  className="primary-link"
                  href={`/bolge/${selectedChangeEvent.slug}/?aday=${encodeURIComponent(selectedChange.properties.id)}#guncel-gozlemler`}
                >
                  Güncel görüntüleri karşılaştır <span>→</span>
                </Link>
                <div className="panel-aux-actions">
                  <button type="button" className="share-copy-btn" onClick={handleCopyShareLink}>
                    {shareCopied ? 'Bağlantı kopyalandı ✓' : 'Konum bağlantısını kopyala'}
                  </button>
                  <a
                    className="subtle-link"
                    href={copernicusBrowserUrl(
                      selectedChange.geometry.coordinates[1],
                      selectedChange.geometry.coordinates[0],
                      selectedChange.properties.afterDate,
                      15
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Copernicus’ta doğrula ↗
                  </a>
                </div>
                <p className="location-disclaimer">Bulut kalıntıları, gölge ve mevsimsel değişimler yanlış aday oluşturabilir.</p>
              </>
            ) : selected ? (
              <>
                <div className="panel-back-row">
                  <button type="button" className="back-to-country" onClick={() => selectEvent(null)}>
                    ← Ülke görünümü
                  </button>
                  <button type="button" className="back-to-country" onClick={handleCopyShareLink}>
                    {shareCopied ? 'Kopyalandı ✓' : 'Paylaş ↗'}
                  </button>
                </div>
                <span className={`category-label ${selected.category}`}>
                  {categoryLabel(selected.category)} · {selected.year}
                </span>
                <h2>{selected.title}</h2>
                <p className="event-location">
                  {selected.province} · {selected.location}
                </p>
                <p className="event-summary">{selected.summary}</p>
                <span className={`analysis-status ${selected.analysis.status}`}>{analysisLabel(selected)}</span>
                <p className="selected-date">Tarihsel kayıt: {eventDateLabel(selected)}</p>

                {selectedMonitoringRegion && (
                  <div className="panel-live-box">
                    <span className="eyebrow">GÜNCEL BÖLGESEL İZLEME</span>
                    {selectedMonitoringState === 'available' &&
                    selectedMonitoringRegion.latestObservationAt &&
                    selectedMonitoringRegion.referenceObservationAt ? (
                      <>
                        <p>
                          <strong>
                            {shortDate(selectedMonitoringRegion.referenceObservationAt)} →{' '}
                            {shortDate(selectedMonitoringRegion.latestObservationAt)}
                          </strong>{' '}
                          ({freshnessLabel(selectedMonitoringRegion.latestObservationAt)})
                        </p>
                        <span>
                          {selectedMonitoringRegion.candidateCount > 0
                            ? `${selectedMonitoringRegion.candidateCount} incelenmemiş NDVI değişim adayı`
                            : '0 aday · bu çiftte eşiği aşan aykırı küme bulunmadı'}
                        </span>
                      </>
                    ) : (
                      <span>Yeni bulutsuz çekim çifti bekleniyor</span>
                    )}
                  </div>
                )}

                <p className="selected-evidence">
                  {selected.analysis.status === 'available'
                    ? 'Gerçek önce/sonra Sentinel-2 görüntüleri (RGB, SWIR, NDVI, NBR) ve dönemler arası gözlem köprüsü ayrıntı sayfasında.'
                    : 'Olayın yaşandığı dönem için henüz uydu analizi yayımlanmadı. Belgelenmiş kaynakları ve güncel uydu gözlemlerini inceleyebilirsiniz.'}
                </p>
                <Link className="primary-link" href={`/bolge/${selected.slug}/`}>
                  Bu olayı incele <span>→</span>
                </Link>
                {selectedMonitoringRegion && (
                  <Link className="secondary-link" href={`/bolge/${selected.slug}/#guncel-gozlemler`}>
                    Son uydu gözlemlerine git <span>↓</span>
                  </Link>
                )}
                <p className="location-disclaimer">Haritadaki işaret yaklaşık konumdur; olayın etki sınırı değildir.</p>
              </>
            ) : (
              <>
                <span className="eyebrow">DOĞAYI YAKINDAN OKUYUN</span>
                <h2>
                  Türkiye’yi <br />
                  keşfedin.
                </h2>
                <p className="event-summary">
                  Haritadan bir olayı seçin veya üstten uydu altlığına geçin. Ne olduğunu, nerede yaşandığını ve en son
                  Sentinel-2 gözlemlerini birlikte görün.
                </p>
                <div className="country-counts">
                  <div>
                    <strong>{EVENTS.length}</strong>
                    <span>kaynaklı olay kaydı</span>
                  </div>
                  <div>
                    <strong>{analysisCount}</strong>
                    <span>olay dönemi analizi</span>
                  </div>
                </div>
                <div className="scope-note">
                  <span>KAPSAM BİLGİSİ</span>
                  <p>Harita tüm Türkiye’yi gösterir. Uydu analizleri yalnız işlenmiş çalışma alanlarında bulunur.</p>
                </div>
                <a className="text-link" href="#olaylar">
                  Olay listesine geç ↓
                </a>
              </>
            )}
          </aside>
          <CountryMap
            events={shown}
            selectedId={selected?.id ?? null}
            onSelect={selectEvent}
            summaries={summaries}
            monitoringSummaries={monitoringSummaries}
            changes={visibleChanges}
            selectedChange={selectedChange}
            onChangeSelect={feature => {
              setSelectedChange(feature);
              setSelectedId(feature.properties.eventId);
              setShareCopied(false);
              syncUrlSelection(feature.properties.eventId, feature.properties.id);
            }}
            onToggleChanges={visible => {
              if (!visible) {
                setSelectedChange(null);
                syncUrlSelection(selectedId, null);
              }
            }}
          />
        </div>
        <div className="country-map-key">
          <div>
            <span className="key-dot fire" /> Yangın <span className="key-dot water" /> Su ve sulak alan
          </div>
          <p>↓ / ↑: güncel NDVI değişim adayı · Dolu nokta: olay analizi var · Boş nokta: kaynaklı olay kaydı</p>
        </div>
        {dataError && (
          <p className="catalog-data-warning" role="status">
            Bazı analiz katmanları yüklenemedi. Kaynaklı olay listesi kullanılabilir; yüklenemeyen katmanlar haritada
            gösterilmiyor.
          </p>
        )}
      </section>

      <section className="events-section" id="olaylar" aria-labelledby="events-heading">
        <div className="section-top">
          <div>
            <span className="eyebrow">OLAYLAR / YAKINDAN BAKIŞ</span>
            <h2 id="events-heading">Her yerin bir hikâyesi var.</h2>
          </div>
          <div className="events-toolbar">
            <label className="events-sort">
              <span>Sırala:</span>
              <select value={sortBy} onChange={e => setSortBy(e.target.value as SortMode)} aria-label="Olay listesini sırala">
                <option value="default">Önerilen sıra</option>
                <option value="newest">En yeni olay</option>
                <option value="candidates">Güncel aday sayısı</option>
                <option value="analyzed">Analizi hazır olanlar</option>
              </select>
            </label>
            <label className="analyzed-filter">
              <input
                type="checkbox"
                checked={analyzedOnly}
                onChange={event => {
                  setAnalyzedOnly(event.target.checked);
                  selectEvent(null);
                }}
              />
              Yalnız olay dönemi analizi olanlar
            </label>
          </div>
        </div>
        <p className="event-result-count" role="status">
          {EVENTS.length} olaydan {shown.length} tanesi gösteriliyor.
        </p>
        <div className="event-rows">
          {shown.map((event, index) => {
            const monRegion = regionByEventId.get(event.id);
            const monState =
              monRegion && monitoring ? monitoringState(monRegion, monitoring.freshnessMaxAgeDays) : undefined;
            return (
              <article key={event.id} className={`event-row ${event.category}`}>
                <span className="event-row-number">{String(index + 1).padStart(2, '0')}</span>
                <div className="event-row-story">
                  <span className={`category-label ${event.category}`}>
                    {categoryLabel(event.category)} · {event.year}
                  </span>
                  <h3>
                    <Link href={`/bolge/${event.slug}/`}>{event.title}</Link>
                  </h3>
                  <p>
                    {event.province} · {event.summary}
                  </p>
                </div>
                <div className="event-row-statuses">
                  <span className={`analysis-status ${event.analysis.status}`}>{analysisLabel(event)}</span>
                  {monRegion ? (
                    <Link href={`/bolge/${event.slug}/#guncel-gozlemler`} className="event-live-tag">
                      {monState === 'available'
                        ? `Güncel tarama: ${monRegion.candidateCount} aday`
                        : 'Güncel tarama: bekleniyor'}
                    </Link>
                  ) : (
                    <span className="event-live-tag is-muted">Tarama kapsamı dışında</span>
                  )}
                </div>
                <div className="event-row-actions">
                  <button type="button" onClick={() => selectFromList(event)}>
                    Haritada göster ↗
                  </button>
                  <Link href={`/bolge/${event.slug}/`} aria-label={`${event.title} ayrıntılarını aç`}>
                    Ayrıntılar →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
        {shown.length === 0 && (
          <div className="event-empty">
            <h3>Bu aramaya uygun olay bulunamadı.</h3>
            <p>Başka bir il, olay veya yıl deneyin.</p>
            <button type="button" onClick={reset}>
              Filtreleri temizle
            </button>
          </div>
        )}
        <div className="catalog-note">
          <span aria-hidden="true">↳</span>
          <p>
            Olay arşivi ve güncel tarama ayrı katmanlardır. Düzenli tarama seçili alanlarla sınırlıdır; Türkiye’nin
            tamamını veya canlı yangınları izleyen bir sistem değildir. Otomatik adaylar insan incelemesi gerektirir.
          </p>
          <div className="catalog-note-links">
            {monitoring && (
              <>
                <a
                  href={monitoringAssetUrl('/data/monitoring/changes.geojson', snapshotInfo?.baseUrl ?? '')}
                  download
                >
                  Adaylar GeoJSON ↓
                </a>
                <a href={monitoringAssetUrl('/data/monitoring/status.json', snapshotInfo?.baseUrl ?? '')} download>
                  İzleme durumu JSON ↓
                </a>
              </>
            )}
            <Link href="/metodoloji/">Yöntem ve sınırlar ↗</Link>
          </div>
        </div>
      </section>
    </>
  );
}
