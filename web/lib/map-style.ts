import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

export type BasemapId = 'osm' | 'satellite' | 'topo';

export const TURKEY_BOUNDS: [[number, number], [number, number]] = [[25.8, 35.8], [44.8, 42.2]];

export const BASEMAP_OPTIONS: { id: BasemapId; label: string; title: string }[] = [
  { id: 'osm', label: 'Harita', title: 'OpenStreetMap sade harita altlığı' },
  { id: 'satellite', label: 'Uydu', title: 'Esri World Imagery yüksek çözünürlüklü uydu altlığı' },
  { id: 'topo', label: 'Arazi', title: 'OpenTopoMap eşyükselti ve topoğrafik arazi altlığı' },
];

export const MAP_LOCALE_TR: Record<string, string> = {
  'NavigationControl.ZoomIn': 'Yakınlaştır',
  'NavigationControl.ZoomOut': 'Uzaklaştır',
  'AttributionControl.ToggleAttribution': 'Harita kaynakları',
  'CooperativeGesturesHandler.WindowsHelpText': 'Haritayı yakınlaştırmak için Ctrl + kaydırma kullanın',
  'CooperativeGesturesHandler.MacHelpText': 'Haritayı yakınlaştırmak için ⌘ + kaydırma kullanın',
  'CooperativeGesturesHandler.MobileHelpText': 'Haritayı kaydırmak için iki parmak kullanın',
};

export function baseMapStyle(initial: BasemapId = 'osm'): StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıcıları',
      },
      satellite: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 18,
        attribution: 'Uydu altlığı: © Esri, Maxar, Earthstar Geographics',
      },
      topo: {
        type: 'raster',
        tiles: ['https://tile.opentopomap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 17,
        attribution: 'Arazi: © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
      },
    },
    layers: [
      {
        id: 'base-osm',
        type: 'raster',
        source: 'osm',
        layout: { visibility: initial === 'osm' ? 'visible' : 'none' },
        paint: { 'raster-saturation': -0.65, 'raster-opacity': 0.82 },
      },
      {
        id: 'base-satellite',
        type: 'raster',
        source: 'satellite',
        layout: { visibility: initial === 'satellite' ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.96 },
      },
      {
        id: 'base-topo',
        type: 'raster',
        source: 'topo',
        layout: { visibility: initial === 'topo' ? 'visible' : 'none' },
        paint: { 'raster-opacity': 0.9 },
      },
    ],
  };
}

export function applyBasemap(map: MapLibreMap | null, basemap: BasemapId) {
  if (!map) return;
  for (const id of ['osm', 'satellite', 'topo'] as const) {
    const layerId = `base-${id}`;
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, 'visibility', id === basemap ? 'visible' : 'none');
    }
  }
}
