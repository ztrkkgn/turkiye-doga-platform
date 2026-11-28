'use client';
import { useId, useState } from 'react';
import { date, type Observation } from '@/lib/data';
import './comparison.css';

type LayerMode = 'rgb' | 'ndvi' | 'nbr';

const MODES: { id: LayerMode; label: string; shortLabel: string; description: string }[] = [
  {
    id: 'rgb',
    label: 'Doğal renk · RGB',
    shortLabel: 'Doğal renk',
    description: 'Doğal renk görünümü · Aynı alan, ortak renk ölçeği (0–0,30 yansıtım, 1,8 gama). Su ve koyu yüzeyler görüntüde korunur; metrikler daha dar bir geçerli kara maskesinde (SCL 4/5) hesaplanır. Boş alanlar bulut/gölge nedeniyle maskelenmiştir.',
  },
  {
    id: 'ndvi',
    label: 'Bitki örtüsü · NDVI',
    shortLabel: 'NDVI katmanı',
    description: 'Normalize fark bitki örtüsü indeksi (NDVI) · Yalnızca bulut/gölge kontrolünü geçen geçerli kara piksellerinde (SCL 4/5) gösterilir; şeffaf alanlar maskelenmiştir. Yeşil tonlar yüksek spektral bitki örtüsü sinyalini gösterir; tek başına ağaç sayısı veya tür çeşitliliği değildir.',
  },
  {
    id: 'nbr',
    label: 'Yanık / nem · NBR',
    shortLabel: 'NBR katmanı',
    description: 'Normalize yanık indeksi (NBR, B8A ve B12) · Yakın ve kısa dalga kızılötesi yansıtımı karşılaştırır. Yeşil tonlar yüksek NBR, toprak tonları düşük NBR değeridir; saha kalibrasyonu olmadan doğrudan hasar sınıfı anlamına gelmez.',
  },
];

function imageUrl(observation: Observation, mode: LayerMode): string {
  if (mode === 'ndvi') return observation.ndviUrl;
  if (mode === 'nbr') return observation.nbrUrl;
  return observation.rgbUrl;
}

export function Comparison({
  before,
  after,
  heading = 'Aynı yer, iki farklı tarih.',
  eyebrow = '02 / UYDU GÖZLEMİ',
  beforeLabel = 'ÖNCE',
  afterLabel = 'SONRA',
}: {
  before: Observation;
  after: Observation;
  heading?: string;
  eyebrow?: string;
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const [position, setPosition] = useState(50);
  const [mode, setMode] = useState<LayerMode>('rgb');
  const [aspectRatio, setAspectRatio] = useState(4 / 3);
  const id = useId();
  const [failedUrls, setFailedUrls] = useState<string[]>([]);

  const beforeSrc = imageUrl(before, mode);
  const afterSrc = imageUrl(after, mode);
  const activeMode = MODES.find(item => item.id === mode) ?? MODES[0];
  const imageFailed = failedUrls.includes(beforeSrc) || failedUrls.includes(afterSrc);
  const failed = (url: string) => setFailedUrls(previous => (previous.includes(url) ? previous : [...previous, url]));
  const loaded = (url: string) => setFailedUrls(previous => previous.filter(value => value !== url));

  return (
    <section className="comparison-section" aria-labelledby={`${id}-title`}>
      <div className="section-top">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2 id={`${id}-title`}>{heading}</h2>
        </div>
        <p>Çizgiyi sürükleyerek gerçek Sentinel-2 <br/>görüntülerini karşılaştırın.</p>
      </div>

      <div className="comparison-toolbar">
        <div className="comparison-modes" role="group" aria-label="Görüntü katmanı seçimi">
          {MODES.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={mode === item.id}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="comparison-split-readout" aria-hidden="true">
          Ayırıcı: %{position}
        </span>
      </div>

      <div className="comparison-image" style={{ '--split': `${position}%`, aspectRatio } as React.CSSProperties}>
        <img
          className="comparison-base"
          onError={() => failed(afterSrc)}
          onLoad={e => {
            loaded(afterSrc);
            const image = e.currentTarget;
            if (image.naturalWidth && image.naturalHeight) setAspectRatio(image.naturalWidth / image.naturalHeight);
          }}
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
        <div className="compare-label before-label">{beforeLabel}<span>{date(before.datetime)}</span></div>
        <div className="compare-label after-label">{afterLabel}<span>{date(after.datetime)}</span></div>
        <div className="comparison-line" aria-hidden="true"><span>↔</span></div>
        <label htmlFor={id} className="sr-only">Önce ve sonra görüntülerinin karşılaştırma konumu</label>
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
          onChange={e => setPosition(Number(e.target.value))}
        />
        {imageFailed && (
          <div className="comparison-feedback" id={`${id}-error`} role="alert">
            <p>
              <strong>Uydu görüntüsü yüklenemedi.</strong>
              <span>Görüntülerden en az birine erişilemediği için karşılaştırma şu anda kullanılamıyor. Başka bir katman seçebilir veya sayfayı yeniden yükleyebilirsiniz.</span>
            </p>
          </div>
        )}
      </div>

      {mode !== 'rgb' && (
        <div className="comparison-index-scale" aria-label={`${mode.toUpperCase()} renk ölçeği: eksi 1,0 kahverengi, sıfır açık nötr, artı 1,0 koyu yeşil`}>
          <span>{mode.toUpperCase()} ölçeği</span>
          <i />
          <div><span>−1,0</span><span>0</span><span>+1,0</span></div>
        </div>
      )}

      <p className="caption">{activeMode.description} Görsel fark tek başına değişimin nedenini kanıtlamaz.</p>
    </section>
  );
}
