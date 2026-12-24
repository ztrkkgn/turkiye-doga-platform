'use client';
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import {
  applyBasemap,
  BASEMAP_OPTIONS,
  baseMapStyle,
  MAP_LOCALE_TR,
  TURKEY_BOUNDS,
  type BasemapId,
} from '@/lib/map-style';
import type { NatureEvent } from '@/lib/events';
import { number, type Summary } from '@/lib/data';
import type { ChangeFeatures } from '@/lib/monitoring';

type ChangeFeature = ChangeFeatures['features'][number];

maplibregl.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

interface Props {
  events: NatureEvent[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  summaries: Record<string, Summary>;
  monitoringSummaries: Record<string, Summary>;
  changes: ChangeFeatures;
  selectedChange: ChangeFeature | null;
  onChangeSelect: (feature: ChangeFeature) => void;
  onToggleChanges?: (visible: boolean) => void;
}

function boundsPadding(container: HTMLElement | null) {
  const narrow = (container?.clientWidth ?? 900) < 540;
  return narrow
    ? { top: 56, bottom: 72, left: 20, right: 20 }
    : { top: 52, bottom: 72, left: 36, right: 42 };
}

export function CountryMap({
  events,
  selectedId,
  onSelect,
  summaries,
  monitoringSummaries,
  changes,
  selectedChange,
  onChangeSelect,
  onToggleChanges,
}: Props) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const changeMarkers = useRef<maplibregl.Marker[]>([]);
  const countryZoomRef = useRef<number>(5);
  const isCountryViewRef = useRef<boolean>(true);
  const previousSelectionRef = useRef<{ selectedId: string | null; changeId: string | null }>({
    selectedId: null,
    changeId: null,
  });
  const latest = useRef({ events, selectedId, selectedChange, onSelect, changes, onChangeSelect });
  latest.current = { events, selectedId, selectedChange, onSelect, changes, onChangeSelect };

  const [ready, setReady] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [basemap, setBasemap] = useState<BasemapId>('osm');
  const [showLayers, setShowLayers] = useState(false);
  const [showMonitoringRgb, setShowMonitoringRgb] = useState(true);
  const [showChanges, setShowChanges] = useState(true);
  const [layersPanelOpen, setLayersPanelOpen] = useState(true);
  const [error, setError] = useState('');
  const overlays = useRef<string[]>([]);
  const liveOverlays = useRef<string[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 700) {
      setLayersPanelOpen(false);
    }
  }, []);

  function raiseHistoricalOverlays() {
    const current = map.current;
    if (!current) return;
    overlays.current.forEach(id => {
      if (current.getLayer(id)) current.moveLayer(id);
    });
  }

  function fitCountry(duration = 400) {
    const current = map.current;
    if (!current) return;
    isCountryViewRef.current = true;
    setIsZoomed(false);
    const zeroPad = { top: 0, bottom: 0, left: 0, right: 0 };
    current.setPadding(zeroPad);
    const cam = current.cameraForBounds(TURKEY_BOUNDS, { padding: boundsPadding(element.current) });
    if (!cam) return;
    const target = {
      center: cam.center,
      zoom: cam.zoom,
      bearing: 0,
      pitch: 0,
      padding: zeroPad,
    };
    if (duration === 0) {
      current.jumpTo(target);
      countryZoomRef.current = current.getZoom();
    } else {
      current.easeTo({ ...target, duration });
      current.once('moveend', () => {
        if (isCountryViewRef.current) {
          countryZoomRef.current = current.getZoom();
        }
      });
    }
  }

  function paintChanges() {
    const current = map.current;
    if (!current) return;
    changeMarkers.current.forEach(marker => marker.remove());
    changeMarkers.current = [];
    if (!showChanges) return;
    const zoom = current.getZoom();
    const narrow = (element.current?.clientWidth ?? 900) < 540;
    const activeChangeId = latest.current.selectedChange?.properties.id ?? null;

    const singles: ChangeFeature[] = [];
    const clusterable: ChangeFeature[] = [];

    latest.current.changes.features.forEach(feature => {
      if (feature.properties.id === activeChangeId || zoom >= 11.4) {
        singles.push(feature);
      } else {
        clusterable.push(feature);
      }
    });

    const radiusPx = zoom < 4.8 ? (narrow ? 120 : 140) : zoom < 7.5 ? (narrow ? 72 : 84) : 74;
    const groups: ChangeFeature[][] = [];

    clusterable.forEach(feature => {
      const pt = current.project(feature.geometry.coordinates as [number, number]);
      const target = groups.find(group => {
        const cx = group.reduce((s, item) => s + current.project(item.geometry.coordinates as [number, number]).x, 0) / group.length;
        const cy = group.reduce((s, item) => s + current.project(item.geometry.coordinates as [number, number]).y, 0) / group.length;
        return Math.hypot(pt.x - cx, pt.y - cy) < radiusPx;
      });
      if (target) target.push(feature);
      else groups.push([feature]);
    });

    singles.forEach(feature => groups.push([feature]));

    const eventPoints = latest.current.events.map(ev => current.project(ev.coordinates));

    groups.forEach(group => {
      const button = document.createElement('button');
      button.type = 'button';
      let center: [number, number];
      if (group.length > 1) {
        center = [
          group.reduce((sum, feature) => sum + feature.geometry.coordinates[0], 0) / group.length,
          group.reduce((sum, feature) => sum + feature.geometry.coordinates[1], 0) / group.length,
        ];
        button.className = 'change-cluster';
        button.textContent = narrow || zoom >= 7.5 ? `${group.length} aday` : `${group.length} değişim adayı`;
        button.setAttribute('aria-label', `${group.length} otomatik NDVI değişim adayına yakınlaş`);
        button.onclick = () => {
          isCountryViewRef.current = false;
          setIsZoomed(true);
          const lons = group.map(f => f.geometry.coordinates[0]);
          const lats = group.map(f => f.geometry.coordinates[1]);
          const span = Math.max(Math.max(...lons) - Math.min(...lons), Math.max(...lats) - Math.min(...lats));
          if (span < 0.015) {
            current.easeTo({ center, zoom: Math.min(Math.max(current.getZoom() + 2, 11.6), 14), duration: 450 });
          } else {
            const bounds = new maplibregl.LngLatBounds();
            group.forEach(feature => bounds.extend(feature.geometry.coordinates as [number, number]));
            current.fitBounds(bounds, { padding: 90, maxZoom: 13.2, duration: 450 });
          }
        };
      } else {
        const feature = group[0];
        const p = feature.properties;
        const isSelected = p.id === activeChangeId;
        const ev = latest.current.events.find(item => item.id === p.eventId);
        const dirText = p.direction === 'decrease' ? 'azalış' : 'artış';
        center = feature.geometry.coordinates as [number, number];
        button.className = `change-marker ${p.direction}${isSelected ? ' is-selected' : ''}`;
        button.textContent = p.direction === 'decrease' ? '↓' : '↑';
        button.setAttribute(
          'aria-label',
          `${ev?.location ?? p.regionId} · NDVI ${dirText} adayı (${p.delta > 0 ? '+' : ''}${number(p.delta, 3)}, ${number(p.areaHa, 2)} ha)`
        );
        button.setAttribute('aria-pressed', String(isSelected));
        button.title = `${ev?.title ?? p.regionId} · ${p.beforeDate.slice(0, 10)} → ${p.afterDate.slice(0, 10)}`;
        button.onclick = () => latest.current.onChangeSelect(feature);
      }

      let offset: [number, number] = [0, 0];
      if (group.length > 1) {
        if (zoom < 7.5) {
          offset = [0, narrow ? -44 : -40];
        } else {
          const projected = current.project(center);
          const nearEventLabel = eventPoints.some(
            ep => Math.abs(projected.x - ep.x) < 95 && Math.abs(projected.y - ep.y) < 34
          );
          offset = nearEventLabel ? [0, -40] : [0, -14];
        }
      }

      changeMarkers.current.push(
        new maplibregl.Marker({
          element: button,
          anchor: 'bottom',
          offset,
        })
          .setLngLat(center)
          .addTo(current)
      );
    });
  }

  function paintMarkers() {
    const current = map.current;
    if (!current) return;
    markers.current.forEach(marker => marker.remove());
    markers.current = [];
    const zoom = current.getZoom();
    const groups: NatureEvent[][] = [];
    if (zoom < 5.0) {
      latest.current.events.forEach(event => {
        const pt = current.project(event.coordinates);
        const target = groups.find(group => {
          const cx = group.reduce((s, item) => s + current.project(item.coordinates).x, 0) / group.length;
          const cy = group.reduce((s, item) => s + current.project(item.coordinates).y, 0) / group.length;
          return Math.hypot(pt.x - cx, pt.y - cy) < 62;
        });
        if (target) target.push(event);
        else groups.push([event]);
      });
    } else {
      const byKey = new Map<string, NatureEvent[]>();
      latest.current.events.forEach(event => {
        const key = zoom < 7.5 ? event.province : event.id;
        byKey.set(key, [...(byKey.get(key) ?? []), event]);
      });
      groups.push(...byKey.values());
    }
    for (const group of groups) {
      const button = document.createElement('button');
      button.type = 'button';
      let coordinates: [number, number];
      if (group.length > 1) {
        coordinates = [
          group.reduce((sum, event) => sum + event.coordinates[0], 0) / group.length,
          group.reduce((sum, event) => sum + event.coordinates[1], 0) / group.length,
        ];
        const provinces = [...new Set(group.map(event => event.province))];
        const clusterLabel = provinces.length === 1 ? `${provinces[0]} · ${group.length}` : `${group.length} olay`;
        button.className = 'event-cluster';
        button.textContent = clusterLabel;
        button.setAttribute(
          'aria-label',
          provinces.length === 1
            ? `${provinces[0]} ilindeki ${group.length} olaya yakınlaş`
            : `Bu bölgedeki ${group.length} olaya yakınlaş`
        );
        button.onclick = () => {
          isCountryViewRef.current = false;
          setIsZoomed(true);
          const bounds = new maplibregl.LngLatBounds();
          group.forEach(event => bounds.extend(event.coordinates));
          current.fitBounds(bounds, { padding: { top: 92, bottom: 112, left: 64, right: 64 }, maxZoom: 10.2, duration: 450 });
        };
      } else {
        const event = group[0];
        const isSelected = event.id === latest.current.selectedId && !latest.current.selectedChange;
        coordinates = event.coordinates;
        button.className = `event-marker ${event.category} ${event.analysis.status}${isSelected ? ' is-selected' : ''}`;
        button.setAttribute('aria-label', `${event.title} olayını seç`);
        button.setAttribute('aria-pressed', String(isSelected));
        const dot = document.createElement('span');
        dot.className = 'event-marker-dot';
        dot.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'event-marker-label';
        label.textContent = zoom < 6.8 ? event.title.split(' · ')[0] : event.location;
        button.append(dot, label);
        button.onclick = () => latest.current.onSelect(event.id);
      }
      markers.current.push(new maplibregl.Marker({ element: button, anchor: 'bottom' }).setLngLat(coordinates).addTo(current));
    }
  }

  useEffect(() => {
    if (!element.current) return;
    let current: maplibregl.Map | undefined;
    let observer: ResizeObserver | undefined;
    try {
      current = new maplibregl.Map({
        container: element.current,
        style: baseMapStyle('osm'),
        bounds: TURKEY_BOUNDS,
        fitBoundsOptions: { padding: boundsPadding(element.current) },
        minZoom: 3,
        maxZoom: 16,
        cooperativeGestures: true,
        attributionControl: { compact: false },
        locale: MAP_LOCALE_TR,
      });
      map.current = current;
      current.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      current.on('load', () => {
        fitCountry(0);
        setReady(true);
        paintMarkers();
        paintChanges();
      });
      current.on('zoomend', () => {
        if (!current) return;
        const zoomed = current.getZoom() > countryZoomRef.current + 0.45;
        isCountryViewRef.current = !zoomed && !latest.current.selectedId && !latest.current.selectedChange;
        setIsZoomed(zoomed);
        paintMarkers();
      });
      current.on('error', event => {
        if (/WebGL|Worker failed/.test(event.error?.message ?? '')) {
          setError('Etkileşimli harita yüklenemedi. Tüm olaylara aşağıdaki listeden erişebilirsiniz.');
        }
      });
      observer = new ResizeObserver(() => {
        current?.resize();
        if (!latest.current.selectedId && !latest.current.selectedChange && isCountryViewRef.current) {
          fitCountry(0);
        }
      });
      observer.observe(element.current);
    } catch {
      setError('Harita bu tarayıcıda başlatılamadı. Tüm olaylara aşağıdaki listeden erişebilirsiniz.');
    }
    return () => {
      observer?.disconnect();
      markers.current.forEach(marker => marker.remove());
      changeMarkers.current.forEach(marker => marker.remove());
      current?.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    applyBasemap(map.current, basemap);
  }, [basemap, ready]);

  useEffect(() => {
    if (!ready || !map.current) return;
    paintMarkers();
    const prev = previousSelectionRef.current;
    const changeId = selectedChange?.properties.id ?? null;
    const hadSelection = Boolean(prev.selectedId || prev.changeId);
    previousSelectionRef.current = { selectedId, changeId };

    const selected = events.find(event => event.id === selectedId);
    if (selectedChange) {
      isCountryViewRef.current = false;
      setIsZoomed(true);
      map.current.flyTo({ center: selectedChange.geometry.coordinates as [number, number], zoom: 12.4, duration: 500 });
    } else if (selected) {
      isCountryViewRef.current = false;
      setIsZoomed(true);
      map.current.flyTo({ center: selected.coordinates, zoom: 10.6, duration: 550 });
    } else if (hadSelection) {
      fitCountry(420);
    }
  }, [ready, events, selectedId, selectedChange]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const current = map.current;
    paintChanges();
    current.on('zoomend', paintChanges);
    return () => {
      current.off('zoomend', paintChanges);
    };
  }, [ready, changes, showChanges, selectedChange]);

  useEffect(() => {
    const current = map.current;
    if (!ready || !current) return;
    overlays.current.forEach(id => {
      if (current.getLayer(id)) current.removeLayer(id);
      if (current.getSource(id)) current.removeSource(id);
    });
    overlays.current = [];
    const visible = new Set(events.map(event => event.id));
    Object.entries(summaries).forEach(([eventId, summary]) => {
      if (!visible.has(eventId) || !summary.comparisons.fire) return;
      const id = `analysis-${eventId}`;
      const [w, s, e, n] = summary.bbox;
      current.addSource(id, {
        type: 'image',
        url: summary.comparisons.fire.dnbrUrl,
        coordinates: (summary.assets.imageCoordinates ?? [[w, n], [e, n], [e, s], [w, s]]) as [
          [number, number],
          [number, number],
          [number, number],
          [number, number],
        ],
      });
      current.addLayer({
        id,
        type: 'raster',
        source: id,
        layout: { visibility: showLayers ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.86, 'raster-fade-duration': 0 },
      });
      overlays.current.push(id);
    });
    raiseHistoricalOverlays();
  }, [ready, summaries, events]);

  useEffect(() => {
    const current = map.current;
    if (!ready || !current) return;
    liveOverlays.current.forEach(id => {
      if (current.getLayer(id)) current.removeLayer(id);
      if (current.getSource(id)) current.removeSource(id);
    });
    liveOverlays.current = [];
    const visible = new Set(events.map(event => event.id));
    Object.entries(monitoringSummaries).forEach(([eventId, summary]) => {
      const afterObs = summary.periods.find(p => p.id === 'after')?.observation;
      if (!visible.has(eventId) || !afterObs?.rgbUrl) return;
      const id = `live-rgb-${eventId}`;
      const [w, s, e, n] = summary.bbox;
      current.addSource(id, {
        type: 'image',
        url: afterObs.rgbUrl,
        coordinates: (summary.assets.imageCoordinates ?? [[w, n], [e, n], [e, s], [w, s]]) as [
          [number, number],
          [number, number],
          [number, number],
          [number, number],
        ],
      });
      current.addLayer({
        id,
        type: 'raster',
        source: id,
        layout: { visibility: showMonitoringRgb ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 0 },
      });
      liveOverlays.current.push(id);
    });
    // Ensure historical dNBR overlays always stay above live RGB rasters so checking dNBR is never hidden.
    raiseHistoricalOverlays();
  }, [ready, monitoringSummaries, events]);

  useEffect(() => {
    overlays.current.forEach(id => {
      if (map.current?.getLayer(id)) map.current.setLayoutProperty(id, 'visibility', showLayers ? 'visible' : 'none');
    });
    if (showLayers) raiseHistoricalOverlays();
  }, [showLayers]);

  useEffect(() => {
    liveOverlays.current.forEach(id => {
      if (map.current?.getLayer(id))
        map.current.setLayoutProperty(id, 'visibility', showMonitoringRgb ? 'visible' : 'none');
    });
    raiseHistoricalOverlays();
  }, [showMonitoringRgb]);

  const statusLabel = selectedChange
    ? 'Seçilen değişim adayı'
    : selectedId
    ? 'Seçilen olayın konumu'
    : isZoomed
    ? 'Bölgesel görünüm'
    : 'Türkiye · ülke görünümü';

  const activeLayerCount = Number(showChanges) + Number(showMonitoringRgb) + Number(showLayers);

  return (
    <div className="country-map-shell">
      <div className="country-map-canvas" ref={element} role="region" aria-label="Türkiye genelindeki önemli doğa olayları haritası" />
      {!ready && !error && (
        <div className="country-map-loading" role="status">
          Türkiye haritası yükleniyor…
        </div>
      )}
      {error && (
        <p className="map-error" role="alert">
          {error}
        </p>
      )}
      <div className="country-map-toolbar">
        <span className="map-status">
          <i />
          {statusLabel}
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
          <button
            type="button"
            onClick={() => {
              if (selectedId || selectedChange) {
                onSelect(null);
              } else {
                fitCountry(420);
              }
            }}
            disabled={!ready}
          >
            Türkiye’yi göster ↗
          </button>
        </div>
      </div>
      <div className={`country-layer-control${layersPanelOpen ? '' : ' is-collapsed'}`}>
        <button
          type="button"
          className="map-legend-toggle"
          aria-expanded={layersPanelOpen}
          onClick={() => setLayersPanelOpen(prev => !prev)}
        >
          <span className="eyebrow">HARİTA KATMANLARI ({activeLayerCount}/3)</span>
          <span aria-hidden="true">{layersPanelOpen ? '▾' : '▴'}</span>
        </button>
        {layersPanelOpen && (
          <div className="country-layer-body">
            <label>
              <input
                type="checkbox"
                checked={showChanges}
                onChange={event => {
                  const next = event.target.checked;
                  setShowChanges(next);
                  onToggleChanges?.(next);
                }}
                disabled={!ready}
              />
              <span>Güncel değişim adayları · NDVI</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={showMonitoringRgb}
                onChange={event => setShowMonitoringRgb(event.target.checked)}
                disabled={!ready || Object.keys(monitoringSummaries).length === 0}
              />
              <span>Güncel Sentinel-2 görüntüleri · RGB</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={showLayers}
                onChange={event => setShowLayers(event.target.checked)}
                disabled={!ready || Object.keys(summaries).length === 0}
              />
              <span>Olay arşivi analizleri · dNBR</span>
            </label>
            <p>Otomatik işaretler inceleme adayıdır. Yakınlaştırmak için +/− veya Ctrl/⌘ + kaydırma kullanın.</p>
          </div>
        )}
      </div>
    </div>
  );
}
