'use client';
import { useEffect, useId, useMemo, useState } from 'react';
import { Comparison } from './comparison';
import { date, number, percent, validSummary, type Observation, type Summary } from '@/lib/data';
import { monitoringState } from '@/lib/monitoring';
import { loadMonitoringSnapshot, monitoringAssetUrl, type MonitoringSnapshot } from '@/lib/monitoring-source';
import type { NatureEvent } from '@/lib/events';

function seasonOf(isoDate: string): string {
  const month = new Date(isoDate).getUTCMonth() + 1;
  if (month >= 6 && month <= 8) return 'Yaz';
  if (month >= 9 && month <= 11) return 'Sonbahar';
  if (month === 12 || month <= 2) return 'Kış';
  return 'İlkbahar';
}

function sameGeoWindow(a: Summary, b: Summary): boolean {
  return (
    a.bbox.every((val, idx) => Math.abs(val - b.bbox[idx]) < 1e-5) &&
    a.grid.width === b.grid.width &&
    a.grid.height === b.grid.height
  );
}

export function PostFireBridge({ event, summaryUrl }: { event: NatureEvent; summaryUrl: string }) {
  const headingId = useId();
  const [historical, setHistorical] = useState<Summary | null>(null);
  const [currentSummary, setCurrentSummary] = useState<Summary | null>(null);
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [baselineStage, setBaselineStage] = useState<'after' | 'before'>('after');

  useEffect(() => {
    const controller = new AbortController();
    fetch(summaryUrl, { signal: controller.signal })
      .then(async res => {
        if (!res.ok) return;
        const raw: unknown = await res.json();
        const prefix = summaryUrl.slice(0, summaryUrl.lastIndexOf('/') + 1);
        if (validSummary(raw, prefix) && raw.id === event.id && !controller.signal.aborted) {
          setHistorical(raw);
        }
      })
      .catch(() => {});

    loadMonitoringSnapshot(controller.signal)
      .then(async loaded => {
        if (controller.signal.aborted) return;
        setSnapshot(loaded);
        const region = loaded.status.regions.find(item => item.eventId === event.id);
        if (!region || monitoringState(region, loaded.status.freshnessMaxAgeDays) !== 'available' || !region.summaryUrl) {
          return;
        }
        const url = monitoringAssetUrl(region.summaryUrl, loaded.baseUrl);
        const res = await fetch(
          loaded.origin === 'repository' ? `${url}?snapshot=${encodeURIComponent(loaded.status.checkedAt)}` : url,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!res.ok) return;
        const raw: unknown = await res.json();
        const prefix = region.summaryUrl.slice(0, region.summaryUrl.lastIndexOf('/') + 1);
        if (validSummary(raw, prefix) && raw.id === region.id && !controller.signal.aborted) {
          setCurrentSummary(raw);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [event.id, summaryUrl]);

  const histBefore = historical?.periods.find(p => p.id === 'before')?.observation;
  const histAfter = historical?.periods.find(p => p.id === 'after')?.observation;

  const currentAfter = useMemo<Observation | undefined>(() => {
    const raw = currentSummary?.periods.find(p => p.id === 'after')?.observation;
    if (!raw || !snapshot) return undefined;
    const resolve = (p: string) => monitoringAssetUrl(p, snapshot.baseUrl);
    return {
      ...raw,
      rgbUrl: resolve(raw.rgbUrl),
      swirUrl: raw.swirUrl ? resolve(raw.swirUrl) : undefined,
      ndviUrl: resolve(raw.ndviUrl),
      nbrUrl: resolve(raw.nbrUrl),
    };
  }, [currentSummary, snapshot]);

  if (!historical || !histBefore || !histAfter) return null;

  const matchingWindow = Boolean(currentSummary && currentAfter && sameGeoWindow(historical, currentSummary));
  const diffSeason = currentAfter ? seasonOf(histAfter.datetime) !== seasonOf(currentAfter.datetime) : false;
  const baseObservation = baselineStage === 'after' ? histAfter : histBefore;

  return (
    <section id="donemler-arasi" className="content-width post-fire-bridge" aria-labelledby={headingId}>
      <div className="section-top">
        <div>
          <span className="eyebrow">OLAY DÖNEMİNDEN BUGÜNE / GÖZLEM KÖPRÜSÜ</span>
          <h2 id={headingId}>Tarihsel olay ve son durum bir arada.</h2>
        </div>
        <p>
          Olay öncesi, olay sonrası ve en son geçerli Sentinel-2 çekimleri; mevsim ve çalışma penceresi sınırları
          korunarak yan yana sunulur.
        </p>
      </div>

      <div className="trajectory-cards">
        <article className="trajectory-card">
          <span className="eyebrow">01 · OLAY ÖNCESİ ({seasonOf(histBefore.datetime).toUpperCase()})</span>
          <h3>{date(histBefore.datetime)}</h3>
          <dl>
            <div>
              <dt>Ortalama NDVI</dt>
              <dd>{number(histBefore.ndviMean, 3)}</dd>
            </div>
            <div>
              <dt>Ortalama NBR</dt>
              <dd>{number(histBefore.nbrMean, 3)}</dd>
            </div>
            <div>
              <dt>Geçerli kara payı</dt>
              <dd>{percent(histBefore.validFraction)}</dd>
            </div>
            <div>
              <dt>Çalışma penceresi</dt>
              <dd>{number(historical.areaKm2, 1)} km²</dd>
            </div>
          </dl>
        </article>

        <article className="trajectory-card is-event-after">
          <span className="eyebrow">02 · OLAY SONRASI ({seasonOf(histAfter.datetime).toUpperCase()})</span>
          <h3>{date(histAfter.datetime)}</h3>
          <dl>
            <div>
              <dt>Ortalama NDVI</dt>
              <dd>{number(histAfter.ndviMean, 3)}</dd>
            </div>
            <div>
              <dt>Ortalama NBR</dt>
              <dd>{number(histAfter.nbrMean, 3)}</dd>
            </div>
            <div>
              <dt>Geçerli kara payı</dt>
              <dd>{percent(histAfter.validFraction)}</dd>
            </div>
            <div>
              <dt>Çalışma penceresi</dt>
              <dd>{number(historical.areaKm2, 1)} km²</dd>
            </div>
          </dl>
        </article>

        <article className="trajectory-card is-current">
          <span className="eyebrow">
            03 · SON GÜNCEL GÖZLEM{currentAfter ? ` (${seasonOf(currentAfter.datetime).toUpperCase()})` : ''}
          </span>
          {currentAfter && currentSummary ? (
            <>
              <h3>{date(currentAfter.datetime)}</h3>
              <dl>
                <div>
                  <dt>Ortalama NDVI</dt>
                  <dd>{number(currentAfter.ndviMean, 3)}</dd>
                </div>
                <div>
                  <dt>Ortalama NBR</dt>
                  <dd>{number(currentAfter.nbrMean, 3)}</dd>
                </div>
                <div>
                  <dt>Geçerli kara payı</dt>
                  <dd>{percent(currentAfter.validFraction)}</dd>
                </div>
                <div>
                  <dt>İzleme penceresi</dt>
                  <dd>
                    {number(currentSummary.areaKm2, 1)} km²{matchingWindow ? ' (aynı çerçeve)' : ' (alt kesit)'}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="caption">Güncel izleme gözlemi yüklendiğinde bu kartta gösterilir.</p>
          )}
        </article>
      </div>

      {matchingWindow && currentAfter && (
        <div className="cross-era-comparison">
          <div className="cross-era-bar">
            <span>Karşılaştırılan tarihsel referans:</span>
            <div role="group" aria-label="Tarihsel referans seçimi" className="cross-era-tabs">
              <button
                type="button"
                aria-pressed={baselineStage === 'after'}
                onClick={() => setBaselineStage('after')}
              >
                Yangın sonrası ({date(histAfter.datetime)}) ↔ Güncel
              </button>
              <button
                type="button"
                aria-pressed={baselineStage === 'before'}
                onClick={() => setBaselineStage('before')}
              >
                Yangın öncesi ({date(histBefore.datetime)}) ↔ Güncel
              </button>
            </div>
          </div>

          <Comparison
            before={baseObservation}
            after={currentAfter}
            center={[
              (historical.bbox[0] + historical.bbox[2]) / 2,
              (historical.bbox[1] + historical.bbox[3]) / 2,
            ]}
            heading={
              baselineStage === 'after'
                ? `${event.year} yangın sonrası ile güncel gözlem.`
                : `${event.year} yangın öncesi ile güncel gözlem.`
            }
            eyebrow={`AYNI COĞRAFİ PENCERE (${number(historical.areaKm2, 1)} KM²) / DÖNEMLER ARASI GÖRÜNÜM`}
            beforeLabel={baselineStage === 'after' ? `${event.year} SONRASI` : `${event.year} ÖNCESİ`}
            afterLabel="GÜNCEL GÖZLEM"
          />
        </div>
      )}

      <div className="scope-note" role="note">
        <span>MEVSİMSEL VE COĞRAFİ KARŞILAŞTIRMA SINIRI</span>
        <p>
          {diffSeason && currentAfter
            ? `Tarihsel olay gözlemi (${seasonOf(histAfter.datetime)}) ile son güncel gözlem (${seasonOf(
                currentAfter.datetime
              )}) farklı mevsimlere aittir; güneş açısı, gölge, yağış ve mevsimsel otsu yeşerme NDVI/NBR ortalamalarını doğrudan etkiler. `
            : ''}
          {!matchingWindow && currentSummary
            ? `Tarihsel analiz penceresi (${number(historical.areaKm2, 1)} km²) ile güncel izleme alt penceresi (${number(
                currentSummary.areaKm2,
                1
              )} km²) farklı kapsamdadır; geometrik kayma yaratmamak için görüntüler tek sürgüde üst üste bindirilmez. `
            : ''}
          Bu tablo yıllık medyan kompozit veya doğrulanmış orman iyileşme yüzdesi olarak yorumlanamaz.
        </p>
      </div>
    </section>
  );
}
