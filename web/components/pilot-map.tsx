'use client';
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { number, type Summary } from '@/lib/data';
import {
  applyBasemap,
  BASEMAP_OPTIONS,
  baseMapStyle,
  MAP_LOCALE_TR,
  TURKEY_BOUNDS,
  type BasemapId,
} from '@/lib/map-style';
import type { ChangeFeatures } from '@/lib/monitoring';

maplibregl.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

export type PilotOverlayMode = 'dnbr' | 'ndviDelta' | 'rgb' | 'swir';
type ChangeFeature = ChangeFeatures['features'][number];

const LAYER_MAP: Record<PilotOverlayMode, string> = {
  dnbr: 'change-dnbr',
  ndviDelta: 'change-ndvi',
  rgb: 'change-rgb',
  swir: 'change-swir',
};

export function PilotMap({
  data,
  detail = false,
  defaultOverlay = 'dnbr',
  defaultBasemap = 'osm',
  candidates,
  selectedCandidateId = null,
  onSelectCandidate,
}: {
  data: Summary;
  detail?: boolean;
  defaultOverlay?: PilotOverlayMode;
  defaultBasemap?: BasemapId;
  candidates?: ChangeFeature[];
  selectedCandidateId?: string | null;
  onSelectCandidate?: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const candidateMarkers = useRef<maplibregl.Marker[]>([]);
  const onSelectCandidateRef = useRef(onSelectCandidate);
  onSelectCandidateRef.current = onSelectCandidate;

  const afterObs = data.periods.find(p => p.id === 'after')?.observation;
  const hasRgb = Boolean(afterObs?.rgbUrl);
  const hasSwir = Boolean(afterObs?.swirUrl);
  const hasFire = Boolean(data.comparisons.fire);
  const initialOverlay: PilotOverlayMode =
    defaultOverlay === 'swir' && !hasSwir
      ? hasRgb
        ? 'rgb'
        : 'dnbr'
      : defaultOverlay === 'rgb' && !hasRgb
      ? 'dnbr'
      : defaultOverlay;

  const [ready, setReady] = useState(false);
  const [showChange, setShowChange] = useState(true);
  const [overlayMode, setOverlayMode] = useState<PilotOverlayMode>(initialOverlay);
  const [basemap, setBasemap] = useState<BasemapId>(defaultBasemap);
  const [opacity, setOpacity] = useState(86);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState(detail);

  const deltaRange = data.comparisons.fire?.ndviDeltaDisplayRange ?? [-0.5, 0.5];

  useEffect(() => {
    if (!container.current) return;
    setReady(false);
    setFocus(detail);
    let current: MapLibreMap;
    try {
      current = new maplibregl.Map({
        container: container.current,
        center: [(data.bbox[0] + data.bbox[2]) / 2, (data.bbox[1] + data.bbox[3]) / 2],
        zoom: detail ? 11.4 : 5.3,
        minZoom: 3,
        maxZoom: 16,
        cooperativeGestures: true,
        style: baseMapStyle(defaultBasemap),
        attributionControl: { compact: true },
        locale: MAP_LOCALE_TR,
      });
      map.current = current;
      current.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      current.on('error', event => {
        if (event.error?.message?.includes('WebGL')) {
          setError('Harita bu tarayıcıda başlatılamadı. Uydu görüntülerini ve analiz ayrıntılarını aşağıdan inceleyebilirsiniz.');
        }
      });
      current.on('load', () => {
        current.addSource('pilot', { type: 'geojson', data: data.assets.aoiUrl });
        current.addLayer({ id: 'pilot-fill', type: 'fill', source: 'pilot', paint: { 'fill-color': '#bc592d', 'fill-opacity': 0.08 } });
        const [w, s, e, n] = data.bbox;
        const coords = (data.assets.imageCoordinates ?? [[w, n], [e, n], [e, s], [w, s]]) as [
          [number, number],
          [number, number],
          [number, number],
          [number, number],
        ];
        if (data.comparisons.fire) {
          current.addSource('dnbr', { type: 'image', url: data.comparisons.fire.dnbrUrl, coordinates: coords });
          current.addLayer({
            id: 'change-dnbr',
            type: 'raster',
            source: 'dnbr',
            layout: { visibility: initialOverlay === 'dnbr' ? 'visible' : 'none' },
            paint: { 'raster-opacity': 0.86, 'raster-fade-duration': 0 },
          });
          current.addSource('ndvi-delta', { type: 'image', url: data.comparisons.fire.ndviDeltaUrl, coordinates: coords });
          current.addLayer({
            id: 'change-ndvi',
            type: 'raster',
            source: 'ndvi-delta',
            layout: { visibility: initialOverlay === 'ndviDelta' ? 'visible' : 'none' },
            paint: { 'raster-opacity': 0.86, 'raster-fade-duration': 0 },
          });
        }
        if (afterObs?.rgbUrl) {
          current.addSource('after-rgb', { type: 'image', url: afterObs.rgbUrl, coordinates: coords });
          current.addLayer({
            id: 'change-rgb',
            type: 'raster',
            source: 'after-rgb',
            layout: { visibility: initialOverlay === 'rgb' ? 'visible' : 'none' },
            paint: { 'raster-opacity': 0.86, 'raster-fade-duration': 0 },
          });
        }
        if (afterObs?.swirUrl) {
          current.addSource('after-swir', { type: 'image', url: afterObs.swirUrl, coordinates: coords });
          current.addLayer({
            id: 'change-swir',
            type: 'raster',
            source: 'after-swir',
            layout: { visibility: initialOverlay === 'swir' ? 'visible' : 'none' },
            paint: { 'raster-opacity': 0.86, 'raster-fade-duration': 0 },
          });
        }
        current.addLayer({
          id: 'pilot-outline',
          type: 'line',
          source: 'pilot',
          paint: { 'line-color': '#a44d2b', 'line-width': 2, 'line-dasharray': [3, 2] },
        });
        if (!candidates?.length) {
          const dot = document.createElement('button');
          dot.className = 'pilot-marker';
          dot.type = 'button';
          dot.setAttribute('aria-label', `${data.name} çalışma alanına yakınlaş`);
          dot.textContent = data.name;
          dot.onclick = () => {
            current.fitBounds([[data.bbox[0], data.bbox[1]], [data.bbox[2], data.bbox[3]]], {
              padding: 70,
              maxZoom: 12.2,
              duration: 500,
            });
            setFocus(true);
          };
          new maplibregl.Marker({ element: dot, anchor: 'bottom' })
            .setLngLat([(data.bbox[0] + data.bbox[2]) / 2, (data.bbox[1] + data.bbox[3]) / 2])
            .addTo(current);
        }
        if (detail) {
          current.fitBounds([[data.bbox[0], data.bbox[1]], [data.bbox[2], data.bbox[3]]], {
            padding: { top: 64, bottom: 72, left: 64, right: 64 },
            maxZoom: 12.4,
            duration: 0,
          });
        } else {
          current.fitBounds(TURKEY_BOUNDS, { padding: 25, duration: 0 });
        }
        setReady(true);
      });
    } catch {
      setError('Etkileşimli harita yüklenemedi. Analiz ve görüntülere aşağıdan erişebilirsiniz.');
    }
    return () => {
      candidateMarkers.current.forEach(marker => marker.remove());
      candidateMarkers.current = [];
      current?.remove();
      map.current = null;
    };
  }, [data, detail]);

  useEffect(() => {
    if (!ready || !map.current) return;
    applyBasemap(map.current, basemap);
  }, [basemap, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const current = map.current;
    const alpha = opacity / 100;
    for (const [mode, layerId] of Object.entries(LAYER_MAP) as [PilotOverlayMode, string][]) {
      if (!current.getLayer(layerId)) continue;
      current.setLayoutProperty(layerId, 'visibility', showChange && overlayMode === mode ? 'visible' : 'none');
      current.setPaintProperty(layerId, 'raster-opacity', alpha);
    }
  }, [showChange, overlayMode, opacity, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const current = map.current;
    candidateMarkers.current.forEach(marker => marker.remove());
    candidateMarkers.current = [];
    if (!candidates?.length) return;

    candidates.forEach(feature => {
      const p = feature.properties;
      const isSelected = p.id === selectedCandidateId;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `change-marker ${p.direction}${isSelected ? ' is-selected' : ''}`;
      button.textContent = p.direction === 'decrease' ? '↓' : '↑';
      button.setAttribute(
        'aria-label',
        `${data.name} · NDVI ${p.direction === 'decrease' ? 'azalış' : 'artış'} adayı (${p.delta > 0 ? '+' : ''}${number(p.delta, 3)}, ${number(p.areaHa, 2)} ha)`
      );
      button.setAttribute('aria-pressed', String(isSelected));
      button.title = `${p.direction === 'decrease' ? 'Azalış' : 'Artış'}: ${p.delta > 0 ? '+' : ''}${number(p.delta, 3)} · ${number(p.areaHa, 2)} ha`;
      button.onclick = () => onSelectCandidateRef.current?.(p.id);
      const marker = new maplibregl.Marker({ element: button, anchor: 'center' })
        .setLngLat(feature.geometry.coordinates as [number, number])
        .addTo(current);
      candidateMarkers.current.push(marker);
    });
  }, [ready, candidates, selectedCandidateId, data.name]);

  useEffect(() => {
    if (!ready || !map.current || !selectedCandidateId || !candidates?.length) return;
    const target = candidates.find(item => item.properties.id === selectedCandidateId);
    if (!target) return;
    map.current.flyTo({
      center: target.geometry.coordinates as [number, number],
      zoom: Math.max(map.current.getZoom(), 13.4),
      duration: 500,
    });
    setFocus(true);
  }, [ready, selectedCandidateId, candidates]);

  function fitPilot() {
    map.current?.fitBounds([[data.bbox[0], data.bbox[1]], [data.bbox[2], data.bbox[3]]], {
      padding: { top: 64, bottom: 72, left: 64, right: 64 },
      maxZoom: 12.4,
      duration: 500,
    });
    setFocus(true);
  }
  function fitTurkey() {
    map.current?.fitBounds(TURKEY_BOUNDS, { padding: 28, duration: 500 });
    setFocus(false);
  }

  return (
    <div className="map-shell">
      <div
        ref={container}
        className="map-canvas"
        role="region"
        aria-label={`Türkiye ve ${data.name} analiz alanının etkileşimli haritası`}
      />
      {error && (
        <p className="map-error" role="alert">
          {error}
        </p>
      )}
      <div className="map-topline">
        <span className="map-status">
          <i /> {focus ? data.name : 'Türkiye · analiz kapsamı'}
        </span>
        <div className="map-top-actions">
          <div className="basemap-switcher" role="group" aria-label="Harita altlığı seçimi">
            {BASEMAP_OPTIONS.map(option => (
              <button
                key={option.id}
                type="button"
                title={option.title}
                aria-pressed={basemap === option.id}
                onClick={() => setBasemap(option.id)}
                disabled={!ready}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={focus ? fitTurkey : fitPilot} disabled={!ready}>
            {focus ? 'Türkiye görünümü ↗' : 'Alana yakınlaş ↗'}
          </button>
        </div>
      </div>
      <div className="map-legend">
        <span className="eyebrow">GÖSTERİLEN VERİ</span>
        {hasFire || hasRgb ? (
          <>
            <label className="layer-toggle">
              <input type="checkbox" checked={showChange} onChange={e => setShowChange(e.target.checked)} disabled={!ready} />
              <span>Uydu / değişim katmanını göster</span>
            </label>
            <div className="pilot-overlay-modes" role="group" aria-label="Harita katmanı türü">
              {hasFire && (
                <>
                  <button
                    type="button"
                    aria-pressed={overlayMode === 'dnbr'}
                    onClick={() => setOverlayMode('dnbr')}
                    disabled={!ready || !showChange}
                  >
                    dNBR
                  </button>
                  <button
                    type="button"
                    aria-pressed={overlayMode === 'ndviDelta'}
                    onClick={() => setOverlayMode('ndviDelta')}
                    disabled={!ready || !showChange}
                  >
                    ΔNDVI
                  </button>
                </>
              )}
              {hasRgb && (
                <button
                  type="button"
                  aria-pressed={overlayMode === 'rgb'}
                  onClick={() => setOverlayMode('rgb')}
                  disabled={!ready || !showChange}
                >
                  RGB
                </button>
              )}
              {hasSwir && (
                <button
                  type="button"
                  aria-pressed={overlayMode === 'swir'}
                  onClick={() => setOverlayMode('swir')}
                  disabled={!ready || !showChange}
                >
                  SWIR
                </button>
              )}
            </div>
            <label className="opacity-slider-row">
              <span>Opaklık: %{opacity}</span>
              <input
                type="range"
                min="15"
                max="100"
                step="5"
                value={opacity}
                onChange={e => setOpacity(Number(e.target.value))}
                disabled={!ready || !showChange}
                aria-label="Uydu katmanı opaklığı"
              />
            </label>
            {overlayMode === 'dnbr' && (
              <div className="dnbr-ramp" aria-label="dNBR renk ölçeği: mavi eksi 0,5, açık nötr sıfır, turuncu artı 1,0">
                <i />
                <span>
                  −0,5<span>0</span>+1,0
                </span>
              </div>
            )}
            {overlayMode === 'ndviDelta' && (
              <div
                className="delta-ramp"
                aria-label={`ΔNDVI renk ölçeği: turuncu ${number(deltaRange[0], 1)} azalış, açık nötr sıfır, yeşil artı ${number(deltaRange[1], 1)} artış`}
              >
                <i />
                <span>
                  {number(deltaRange[0], 1)}
                  <span>0</span>+{number(deltaRange[1], 1)}
                </span>
              </div>
            )}
            <p>
              {overlayMode === 'rgb'
                ? 'Son geçerli Sentinel-2 doğal renk gözlemi.'
                : overlayMode === 'swir'
                ? 'Yanlış renk SWIR (B12-B8A-B04): yanık ve nem görünümü.'
                : 'Gösterim aralığı. Saha kalibrasyonlu hasar sınıfı değildir.'}
            </p>
            <span className="legend-line">
              <i /> Kesikli sınır: çalışma alanı
            </span>
          </>
        ) : (
          <p>Analiz katmanı henüz yayımlanmadı.</p>
        )}
        <span className="map-legend-note">
          {candidates?.length
            ? `${candidates.length} incelenmemiş aday noktası (↓ azalış · ↑ artış)`
            : 'Yalnızca işlenmiş çalışma alanı gösterilir.'}
        </span>
      </div>
    </div>
  );
}
