'use client';
import { useEffect, useId, useState } from 'react';
import { copernicusBrowserUrl, date, daysBetween, number, percent, type Observation } from '@/lib/data';
import './comparison.css';

type LayerMode = 'rgb' | 'swir' | 'ndvi' | 'nbr';
type ViewMode = 'split' | 'side' | 'blink';

const MODES: { id: LayerMode; label: string; shortLabel: string; description: string }[] = [
  {
    id: 'rgb',
    label: 'Doğal renk · RGB',
    shortLabel: 'Doğal renk',
    description:
      'Doğal renk görünümü (B04-B03-B02) · Aynı alan, ortak yansıtım ölçeği (0–0,30 yansıtım, 1,8 gama). Su, bulut, kıyı ve yerleşim gerçek gözlem bağlamında korunur; spektral metrikler yalnızca bulut/gölge kontrollü SCL 4/5 kara piksellerinde hesaplanır.',
  },
  {
    id: 'swir',
    label: 'Yangın / nem · SWIR',
    shortLabel: 'Yanlış renk SWIR',
    description:
      'Copernicus yanlış renk bileşimi (B12-B8A-B04) · Sağlıklı ve nemli bitki örtüsü canlı yeşil, yanık izleri ve kuru çıplak toprak pas/kızıl, su yüzeyleri koyu lacivert tonlarında ayrışır. Görsel inceleme içindir; hasar sınıfı yerine geçmez.',
  },
  {
    id: 'ndvi',
    label: 'Bitki örtüsü · NDVI',
    shortLabel: 'NDVI katmanı',
    description:
      'Normalize fark bitki örtüsü indeksi (NDVI) · Yalnızca bulut/gölge kontrolünü geçen geçerli kara piksellerinde (SCL 4/5) gösterilir; taralı arka plan maskelenmiş alanları gösterir. Yeşil tonlar yüksek spektral bitki örtüsü sinyalidir; ağaç sayısı veya tür çeşitliliği değildir.',
  },
  {
    id: 'nbr',
    label: 'Yanık / nem · NBR',
    shortLabel: 'NBR katmanı',
    description:
      'Normalize yanık indeksi (NBR, B8A ve B12) · Yakın ve kısa dalga kızılötesi yansıtımı karşılaştırır. Koyu yeşil tonlar yüksek nem/bitki örtüsü, kiremit-toprak tonları düşük NBR değeridir; saha kalibrasyonu olmadan hasar sınıfı sayılmaz.',
  },
];

function imageUrl(observation: Observation, mode: LayerMode): string {
  if (mode === 'swir' && observation.swirUrl) return observation.swirUrl;
  if (mode === 'ndvi') return observation.ndviUrl;
  if (mode === 'nbr') return observation.nbrUrl;
  return observation.rgbUrl;
}

export function Comparison({
  before,
  after,
  center,
  heading = 'Aynı yer, iki farklı tarih.',
  eyebrow = '02 / UYDU GÖZLEMİ',
  beforeLabel = 'ÖNCE',
  afterLabel = 'SONRA',
}: {
  before: Observation;
  after: Observation;
  center?: [number, number];
  heading?: string;
  eyebrow?: string;
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const [position, setPosition] = useState(50);
  const [mode, setMode] = useState<LayerMode>('rgb');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [blinkTarget, setBlinkTarget] = useState<'before' | 'after'>('after');
  const [autoBlink, setAutoBlink] = useState(false);
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const id = useId();
  const [failedUrls, setFailedUrls] = useState<string[]>([]);

  const hasSwir = Boolean(before.swirUrl && after.swirUrl);
  const availableModes = hasSwir ? MODES : MODES.filter(item => item.id !== 'swir');
  const effectiveMode: LayerMode = mode === 'swir' && !hasSwir ? 'rgb' : mode;
  const beforeSrc = imageUrl(before, effectiveMode);
  const afterSrc = imageUrl(after, effectiveMode);
  const activeMode = availableModes.find(item => item.id === effectiveMode) ?? MODES[0];
  const imageFailed = failedUrls.includes(beforeSrc) || failedUrls.includes(afterSrc);
  const failed = (url: string) => setFailedUrls(previous => (previous.includes(url) ? previous : [...previous, url]));
  const loaded = (url: string) => setFailedUrls(previous => previous.filter(value => value !== url));
  const spanDays = daysBetween(before.datetime, after.datetime);
  const copernicusHref = center ? copernicusBrowserUrl(center[1], center[0], after.datetime, 13) : null;
  const hasCloudVeil = Math.max(before.cloudCover, after.cloudCover) >= 35 || Math.min(before.validFraction, after.validFraction) < 0.65;

  useEffect(() => {
    if (viewMode !== 'blink' || !autoBlink) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAutoBlink(false);
      return;
    }
    const timer = window.setInterval(() => {
      setBlinkTarget(prev => (prev === 'before' ? 'after' : 'before'));
    }, 1600);
    return () => window.clearInterval(timer);
  }, [viewMode, autoBlink]);

  function onImageLoad(e: React.SyntheticEvent<HTMLImageElement>, url: string) {
    loaded(url);
    const image = e.currentTarget;
    if (image.naturalWidth && image.naturalHeight) {
      setAspectRatio(image.naturalWidth / image.naturalHeight);
    }
  }

  const errorBanner = imageFailed ? (
    <div className="comparison-feedback" id={`${id}-error`} role="alert">
      <p>
        <strong>Uydu görüntüsü yüklenemedi.</strong>
        <span>
          Görüntülerden en az birine erişilemediği için karşılaştırma şu anda kullanılamıyor. Başka bir katman seçebilir
          veya sayfayı yeniden yükleyebilirsiniz.
        </span>
      </p>
    </div>
  ) : null;

  return (
    <section className="comparison-section" aria-labelledby={`${id}-title`}>
      <div className="section-top">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id={`${id}-title`}>{heading}</h2>
        </div>
        <p>
          {viewMode === 'split'
            ? 'Çizgiyi sürükleyerek gerçek Sentinel-2 görüntülerinin farkını inceleyin.'
            : viewMode === 'side'
            ? 'İki tarihli Sentinel-2 gözlemini tam çerçeve yan yana karşılaştırın.'
            : 'Tek tıkla veya otomatik döngüyle iki tarih arasında geçiş yaparak yüzey farklarını görün.'}
        </p>
      </div>

      <div className="comparison-toolbar">
        <div className="comparison-modes" role="group" aria-label="Spektral görüntü katmanı seçimi">
          {availableModes.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={effectiveMode === item.id}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="comparison-view-controls">
          <div className="comparison-views" role="group" aria-label="Karşılaştırma görünüm modu">
            <button
              type="button"
              aria-pressed={viewMode === 'split'}
              onClick={() => {
                setViewMode('split');
                setAutoBlink(false);
              }}
            >
              Sürgülü
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'side'}
              onClick={() => {
                setViewMode('side');
                setAutoBlink(false);
              }}
            >
              Yan yana
            </button>
            <button type="button" aria-pressed={viewMode === 'blink'} onClick={() => setViewMode('blink')}>
              Geçiş
            </button>
          </div>
          {viewMode === 'split' && (
            <span className="comparison-split-readout" aria-hidden="true">
              Ayırıcı: %{position}
            </span>
          )}
        </div>
      </div>

      <div className="comparison-meta-strip">
        <span>
          Aralık: <strong>{spanDays} gün</strong>
        </span>
        <span>
          Geçerli kara payı:{' '}
          <strong>
            {percent(before.validFraction)} / {percent(after.validFraction)}
          </strong>
        </span>
        <span>
          Karo bulutluluğu:{' '}
          <strong>
            {number(before.cloudCover, 1)}% / {number(after.cloudCover, 1)}%
          </strong>
        </span>
        {copernicusHref && (
          <a href={copernicusHref} target="_blank" rel="noopener noreferrer" className="comparison-external-link">
            Copernicus Browser’da doğrula ↗
          </a>
        )}
      </div>

      {hasCloudVeil && (
        <div className="comparison-cloud-notice" role="note">
          <p>
            <strong>Kısmi bulut / gölge örtüsü:</strong> Bu çiftteki görüntülerden en az birinde bulut veya gölge etkisi
            bulunuyor ({number(before.cloudCover, 1)}% / {number(after.cloudCover, 1)}% karo bulutu). Bulutlar doğal renk
            (RGB) ve SWIR görünümünde görsel bağlam için korunur; <strong>NDVI ve NBR hesaplamalarından otomatik maskelenerek çıkarılır.</strong>
          </p>
          {effectiveMode !== 'ndvi' && (
            <button type="button" onClick={() => setMode('ndvi')}>
              Analitik maskeyi (NDVI) göster →
            </button>
          )}
        </div>
      )}

      {viewMode === 'split' && (
        <div className="comparison-image" style={{ '--split': `${position}%`, aspectRatio } as React.CSSProperties}>
          <img
            className="comparison-base"
            onError={() => failed(afterSrc)}
            onLoad={e => onImageLoad(e, afterSrc)}
            src={afterSrc}
            alt={`${afterLabel}, ${activeMode.shortLabel} uydu görüntüsü, ${date(after.datetime)}`}
            draggable={false}
          />
          <img
            className="comparison-before"
            onError={() => failed(beforeSrc)}
            onLoad={() => loaded(beforeSrc)}
            src={beforeSrc}
            alt={`${beforeLabel}, ${activeMode.shortLabel} uydu görüntüsü, ${date(before.datetime)}`}
            draggable={false}
          />
          <div className="compare-label before-label">
            {beforeLabel}
            <span>{date(before.datetime)}</span>
          </div>
          <div className="compare-label after-label">
            {afterLabel}
            <span>{date(after.datetime)}</span>
          </div>
          <div className="comparison-line" aria-hidden="true">
            <span>↔</span>
          </div>
          <label htmlFor={id} className="sr-only">
            {`${beforeLabel} (${date(before.datetime)}) ve ${afterLabel} (${date(after.datetime)}) karşılaştırma kaydırıcısı`}
          </label>
          <input
            id={id}
            className="comparison-range"
            disabled={imageFailed}
            aria-label={`${beforeLabel} (${date(before.datetime)}) ve ${afterLabel} (${date(after.datetime)}) karşılaştırma kaydırıcısı`}
            aria-valuetext={`%${position} ${beforeLabel}, %${100 - position} ${afterLabel}`}
            aria-describedby={imageFailed ? `${id}-error` : undefined}
            type="range"
            min="0"
            max="100"
            value={position}
            onPointerDown={e => e.stopPropagation()}
            onChange={e => setPosition(Number(e.target.value))}
          />
          {errorBanner}
        </div>
      )}

      {viewMode === 'side' && (
        <div className="comparison-side-wrapper">
          <div className="comparison-side-grid">
            <figure className="comparison-side-card">
              <div className="comparison-side-frame" style={{ aspectRatio }}>
                <img
                  src={beforeSrc}
                  onError={() => failed(beforeSrc)}
                  onLoad={e => onImageLoad(e, beforeSrc)}
                  alt={`${beforeLabel}, ${activeMode.shortLabel} uydu görüntüsü, ${date(before.datetime)}`}
                  draggable={false}
                />
                <div className="compare-label before-label">
                  {beforeLabel}
                  <span>{date(before.datetime)}</span>
                </div>
              </div>
              <figcaption>
                Geçerli kara: {percent(before.validFraction)} · Karo bulutu: {number(before.cloudCover, 1)}%
              </figcaption>
            </figure>
            <figure className="comparison-side-card">
              <div className="comparison-side-frame" style={{ aspectRatio }}>
                <img
                  src={afterSrc}
                  onError={() => failed(afterSrc)}
                  onLoad={e => onImageLoad(e, afterSrc)}
                  alt={`${afterLabel}, ${activeMode.shortLabel} uydu görüntüsü, ${date(after.datetime)}`}
                  draggable={false}
                />
                <div className="compare-label after-label">
                  {afterLabel}
                  <span>{date(after.datetime)}</span>
                </div>
              </div>
              <figcaption>
                Geçerli kara: {percent(after.validFraction)} · Karo bulutu: {number(after.cloudCover, 1)}%
              </figcaption>
            </figure>
          </div>
          {errorBanner}
        </div>
      )}

      {viewMode === 'blink' && (
        <div className="comparison-blink-shell">
          <div className="comparison-blink-bar">
            <div role="group" aria-label="Gösterilen tarih seçimi" className="comparison-blink-tabs">
              <button
                type="button"
                aria-pressed={blinkTarget === 'before'}
                onClick={() => {
                  setAutoBlink(false);
                  setBlinkTarget('before');
                }}
              >
                {beforeLabel} · {date(before.datetime)}
              </button>
              <button
                type="button"
                aria-pressed={blinkTarget === 'after'}
                onClick={() => {
                  setAutoBlink(false);
                  setBlinkTarget('after');
                }}
              >
                {afterLabel} · {date(after.datetime)}
              </button>
            </div>
            <div className="comparison-blink-actions">
              <button
                type="button"
                className="comparison-blink-autoplay"
                aria-pressed={autoBlink}
                onClick={() => setAutoBlink(prev => !prev)}
              >
                {autoBlink ? '⏸ Otomatik geçişi durdur' : '▶ Otomatik geçiş'}
              </button>
              <button
                type="button"
                className="comparison-blink-toggle"
                onClick={() => {
                  setAutoBlink(false);
                  setBlinkTarget(prev => (prev === 'before' ? 'after' : 'before'));
                }}
              >
                Tarihleri değiştir ⇄
              </button>
            </div>
          </div>
          <div
            className="comparison-image comparison-blink-frame"
            style={{ aspectRatio }}
            role="button"
            tabIndex={0}
            aria-label="Gösterilen uydu görüntüsü tarihini değiştirmek için tıklayın veya Boşluk tuşuna basın"
            onClick={() => {
              setAutoBlink(false);
              setBlinkTarget(prev => (prev === 'before' ? 'after' : 'before'));
            }}
            onKeyDown={e => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setAutoBlink(false);
                setBlinkTarget(prev => (prev === 'before' ? 'after' : 'before'));
              }
            }}
          >
            <img
              className="comparison-blink-img"
              src={blinkTarget === 'before' ? beforeSrc : afterSrc}
              onError={() => failed(blinkTarget === 'before' ? beforeSrc : afterSrc)}
              onLoad={e => onImageLoad(e, blinkTarget === 'before' ? beforeSrc : afterSrc)}
              alt={`${blinkTarget === 'before' ? beforeLabel : afterLabel}, ${activeMode.shortLabel} uydu görüntüsü, ${date(
                blinkTarget === 'before' ? before.datetime : after.datetime
              )}`}
              draggable={false}
            />
            <div className={`compare-label ${blinkTarget === 'before' ? 'before-label' : 'after-label'}`}>
              {blinkTarget === 'before' ? beforeLabel : afterLabel}
              <span>{date(blinkTarget === 'before' ? before.datetime : after.datetime)}</span>
            </div>
            {errorBanner}
          </div>
        </div>
      )}

      {effectiveMode === 'ndvi' && (
        <div
          className="comparison-index-scale"
          aria-label="NDVI renk ölçeği: eksi 0,2 kahverengi, sıfır bej, artı 0,5 açık yeşil, artı 1,0 koyu yeşil"
        >
          <span>NDVI ölçeği</span>
          <i className="ndvi-gradient" />
          <div>
            <span>≤ −0,2</span>
            <span>0</span>
            <span>+0,5</span>
            <span>+1,0</span>
          </div>
        </div>
      )}

      {effectiveMode === 'nbr' && (
        <div
          className="comparison-index-scale"
          aria-label="NBR renk ölçeği: eksi 0,4 yanık/kuru kiremit, sıfır açık nötr, artı 1,0 koyu yeşil"
        >
          <span>NBR ölçeği</span>
          <i className="nbr-gradient" />
          <div>
            <span>≤ −0,4</span>
            <span>0</span>
            <span>+0,5</span>
            <span>+1,0</span>
          </div>
        </div>
      )}

      <p className="caption">{activeMode.description} Görsel fark tek başına değişimin nedenini kanıtlamaz.</p>
    </section>
  );
}
