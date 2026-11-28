'use client';
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { baseMapStyle, TURKEY_BOUNDS } from '@/lib/map-style';
import type { NatureEvent } from '@/lib/events';
import type { Summary } from '@/lib/data';
import type { ChangeFeatures } from '@/lib/monitoring';

type ChangeFeature = ChangeFeatures['features'][number];

maplibregl.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs',import.meta.url).toString());

interface Props {
  events: NatureEvent[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  summaries: Record<string, Summary>;
  changes: ChangeFeatures;
  selectedChange: ChangeFeature | null;
  onChangeSelect: (feature: ChangeFeature) => void;
  onToggleChanges?: (visible: boolean) => void;
}

function boundsPadding(container: HTMLElement | null) {
  const narrow = (container?.clientWidth ?? 900) < 540;
  return narrow
    ? { top: 58, bottom: 108, left: 38, right: 38 }
    : { top: 64, bottom: 96, left: 54, right: 60 };
}

export function CountryMap({
  events,
  selectedId,
  onSelect,
  summaries,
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
  const latest = useRef({events,selectedId,selectedChange,onSelect,changes,onChangeSelect});
  latest.current = {events,selectedId,selectedChange,onSelect,changes,onChangeSelect};

  const [ready,setReady] = useState(false);
  const [isZoomed,setIsZoomed] = useState(false);
  const [showLayers,setShowLayers] = useState(false);
  const [showChanges,setShowChanges] = useState(true);
  const [error,setError] = useState('');
  const overlays = useRef<string[]>([]);

  function fitCountry(duration = 400) {
    const current = map.current;
    if (!current) return;
    isCountryViewRef.current = true;
    setIsZoomed(false);
    current.fitBounds(TURKEY_BOUNDS, { padding: boundsPadding(element.current), duration });
    if (duration === 0) {
      countryZoomRef.current = current.getZoom();
    } else {
      current.once('moveend', () => {
        countryZoomRef.current = current.getZoom();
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
    const groups = new Map<string,ChangeFeature[]>();

    latest.current.changes.features.forEach(feature => {
      let key: string;
      if (feature.properties.id === activeChangeId || zoom >= 11.4) {
        key = `single:${feature.properties.id}`;
      } else if (zoom < 4.5) {
        key = 'national-candidates';
      } else if (zoom < 7.5) {
        const province = latest.current.events.find(event => event.id === feature.properties.eventId)?.province;
        key = `province:${province ?? feature.properties.regionId}`;
      } else {
        const cell = 0.28 / Math.pow(2, zoom - 7.5);
        const [lon, lat] = feature.geometry.coordinates;
        key = `grid:${feature.properties.regionId}:${Math.round(lon / cell)}:${Math.round(lat / cell)}`;
      }
      groups.set(key, [...(groups.get(key) ?? []), feature]);
    });

    groups.forEach(group => {
      const button = document.createElement('button');
      button.type = 'button';
      let center: [number,number];
      if (group.length > 1) {
        center = [
          group.reduce((sum,feature)=>sum+feature.geometry.coordinates[0],0)/group.length,
          group.reduce((sum,feature)=>sum+feature.geometry.coordinates[1],0)/group.length,
        ];
        button.className = 'change-cluster';
        button.textContent = narrow ? `${group.length} aday` : `${group.length} değişim adayı`;
        button.setAttribute('aria-label',`${group.length} otomatik değişim adayına yakınlaş`);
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
            group.forEach(feature => bounds.extend(feature.geometry.coordinates as [number,number]));
            current.fitBounds(bounds, { padding: 85, maxZoom: 13.2, duration: 450 });
          }
        };
      } else {
        const feature = group[0];
        const isSelected = feature.properties.id === activeChangeId;
        center = feature.geometry.coordinates as [number,number];
        button.className = `change-marker ${feature.properties.direction}${isSelected ? ' is-selected' : ''}`;
        button.textContent = feature.properties.direction === 'decrease' ? '↓' : '↑';
        button.setAttribute('aria-label',`Otomatik NDVI ${feature.properties.direction === 'decrease' ? 'azalış' : 'artış'} adayını incele`);
        button.setAttribute('aria-pressed', String(isSelected));
        button.title = `${feature.properties.beforeDate.slice(0,10)} → ${feature.properties.afterDate.slice(0,10)}`;
        button.onclick = () => latest.current.onChangeSelect(feature);
      }
      changeMarkers.current.push(
        new maplibregl.Marker({
          element: button,
          anchor: 'bottom',
          offset: group.length > 1 ? [0, -36] : [0, 0],
        }).setLngLat(center).addTo(current)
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
    if (zoom < 4.6) {
      // Screen-space clustering for narrow mobile national view so pills never collide.
      latest.current.events.forEach(event => {
        const pt = current.project(event.coordinates);
        const target = groups.find(group => {
          const cx = group.reduce((s, item) => s + current.project(item.coordinates).x, 0) / group.length;
          const cy = group.reduce((s, item) => s + current.project(item.coordinates).y, 0) / group.length;
          return Math.hypot(pt.x - cx, pt.y - cy) < 56;
        });
        if (target) target.push(event);
        else groups.push([event]);
      });
    } else {
      const byKey = new Map<string,NatureEvent[]>();
      latest.current.events.forEach(event => {
        const key = zoom < 7.5 ? event.province : event.id;
        byKey.set(key, [...(byKey.get(key) ?? []), event]);
      });
      groups.push(...byKey.values());
    }
    for (const group of groups) {
      const button = document.createElement('button');
      button.type = 'button';
      let coordinates: [number,number];
      if (group.length > 1) {
        coordinates = [
          group.reduce((sum,event)=>sum+event.coordinates[0],0)/group.length,
          group.reduce((sum,event)=>sum+event.coordinates[1],0)/group.length,
        ];
        const provinces = [...new Set(group.map(event => event.province))];
        const clusterLabel = provinces.length === 1 ? `${provinces[0]} · ${group.length}` : `${group.length} olay`;
        button.className = 'event-cluster';
        button.textContent = clusterLabel;
        button.setAttribute('aria-label', provinces.length === 1
          ? `${provinces[0]} ilindeki ${group.length} olaya yakınlaş`
          : `Bu bölgedeki ${group.length} olaya yakınlaş`);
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
        button.setAttribute('aria-label',`${event.title} olayını seç`);
        button.setAttribute('aria-pressed', String(isSelected));
        const dot = document.createElement('span');
        dot.className = 'event-marker-dot';
        dot.setAttribute('aria-hidden','true');
        const label = document.createElement('span');
        label.className = 'event-marker-label';
        label.textContent = zoom < 6.8 ? event.title.split(' · ')[0] : event.location;
        button.append(dot, label);
        button.onclick = () => latest.current.onSelect(event.id);
      }
      markers.current.push(new maplibregl.Marker({element:button,anchor:'bottom'}).setLngLat(coordinates).addTo(current));
    }
  }

  useEffect(()=>{
    if (!element.current) return;
    let current: maplibregl.Map | undefined;
    let observer: ResizeObserver | undefined;
    try {
      current = new maplibregl.Map({
        container: element.current,
        style: baseMapStyle(),
        bounds: TURKEY_BOUNDS,
        fitBoundsOptions: { padding: boundsPadding(element.current) },
        minZoom: 3,
        maxZoom: 16,
        attributionControl: { compact: false },
        locale: {
          'NavigationControl.ZoomIn': 'Yakınlaştır',
          'NavigationControl.ZoomOut': 'Uzaklaştır',
          'AttributionControl.ToggleAttribution': 'Harita kaynakları',
        },
      });
      map.current = current;
      current.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
      current.on('load',()=>{
        countryZoomRef.current = current!.getZoom();
        setReady(true);
        paintMarkers();
        paintChanges();
      });
      current.on('zoomend',()=>{
        if (!current) return;
        const zoomed = current.getZoom() > countryZoomRef.current + 0.45;
        isCountryViewRef.current = !zoomed && !latest.current.selectedId && !latest.current.selectedChange;
        setIsZoomed(zoomed);
        paintMarkers();
      });
      current.on('error',event=>{
        if (/WebGL|Worker failed/.test(event.error?.message ?? '')) {
          setError('Etkileşimli harita yüklenemedi. Tüm olaylara aşağıdaki listeden erişebilirsiniz.');
        }
      });
      observer = new ResizeObserver(()=>{
        current?.resize();
        if (!latest.current.selectedId && !latest.current.selectedChange && isCountryViewRef.current) {
          current?.fitBounds(TURKEY_BOUNDS, { padding: boundsPadding(element.current), duration: 0 });
          if (current) countryZoomRef.current = current.getZoom();
        }
      });
      observer.observe(element.current);
    } catch {
      setError('Harita bu tarayıcıda başlatılamadı. Tüm olaylara aşağıdaki listeden erişebilirsiniz.');
    }
    return ()=>{
      observer?.disconnect();
      markers.current.forEach(marker=>marker.remove());
      changeMarkers.current.forEach(marker=>marker.remove());
      current?.remove();
      map.current = null;
    };
  },[]);

  useEffect(()=>{
    if (!ready || !map.current) return;
    paintMarkers();
    const selected = events.find(event=>event.id===selectedId);
    if (selectedChange) {
      isCountryViewRef.current = false;
      setIsZoomed(true);
      map.current.flyTo({center:selectedChange.geometry.coordinates as [number,number],zoom:12.4,duration:500});
    } else if (selected) {
      isCountryViewRef.current = false;
      setIsZoomed(true);
      map.current.flyTo({center:selected.coordinates,zoom:10.2,duration:550});
    } else {
      fitCountry(400);
    }
  },[ready,events,selectedId,selectedChange]);

  useEffect(()=>{
    if (!ready || !map.current) return;
    const current = map.current;
    paintChanges();
    current.on('zoomend',paintChanges);
    return ()=>{current.off('zoomend',paintChanges)};
  },[ready,changes,showChanges,selectedChange]);

  useEffect(()=>{
    const current = map.current;
    if (!ready || !current) return;
    overlays.current.forEach(id=>{if(current.getLayer(id))current.removeLayer(id);if(current.getSource(id))current.removeSource(id)});
    overlays.current = [];
    const visible = new Set(events.map(event=>event.id));
    Object.entries(summaries).forEach(([eventId,summary])=>{
      if (!visible.has(eventId) || !summary.comparisons.fire) return;
      const id = `analysis-${eventId}`;
      const [w,s,e,n] = summary.bbox;
      current.addSource(id,{type:'image',url:summary.comparisons.fire.dnbrUrl,
        coordinates:(summary.assets.imageCoordinates ?? [[w,n],[e,n],[e,s],[w,s]]) as [[number,number],[number,number],[number,number],[number,number]]});
      current.addLayer({id,type:'raster',source:id,layout:{visibility:showLayers?'visible':'none'},
        paint:{'raster-opacity':.82,'raster-fade-duration':0}});
      overlays.current.push(id);
    });
  },[ready,summaries,events]);

  useEffect(()=>{
    overlays.current.forEach(id=>{if(map.current?.getLayer(id))map.current.setLayoutProperty(id,'visibility',showLayers?'visible':'none')});
  },[showLayers]);

  const statusLabel = selectedChange
    ? 'Seçilen değişim adayı'
    : selectedId
    ? 'Seçilen olayın konumu'
    : isZoomed
    ? 'Bölgesel görünüm'
    : 'Türkiye · ülke görünümü';

  return (
    <div className="country-map-shell">
      <div className="country-map-canvas" ref={element} role="region" aria-label="Türkiye genelindeki önemli doğa olayları haritası"/>
      {!ready && !error && <div className="country-map-loading" role="status">Türkiye haritası yükleniyor…</div>}
      {error && <p className="map-error" role="alert">{error}</p>}
      <div className="country-map-toolbar">
        <span className="map-status"><i/>{statusLabel}</span>
        <button
          type="button"
          onClick={()=>{onSelect(null);fitCountry(450)}}
          disabled={!ready}
        >
          Türkiye’yi göster ↗
        </button>
      </div>
      <div className="country-layer-control">
        <label>
          <input
            type="checkbox"
            checked={showChanges}
            onChange={event=>{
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
            checked={showLayers}
            onChange={event=>setShowLayers(event.target.checked)}
            disabled={!ready || Object.keys(summaries).length === 0}
          />
          <span>Olay arşivi analizleri · dNBR</span>
        </label>
        <p>Otomatik işaretler inceleme adayıdır. Yalnız taranan alanlar için sonuç bulunur.</p>
      </div>
    </div>
  );
}
