// The MapLibre map: basemap, data layers kept in step with React state, the study area and the drawing preview.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { decorate, decorationKey, hasPopup, layerColor, layerOpacity, popupContent } from './layerStyle.js';

// OpenFreeMap: free vector tiles from OpenStreetMap data, no key, commercial use allowed with attribution.
export const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const EMPTY = { type: 'FeatureCollection', features: [] };
const STUDY = '#df805e';
const mounted = new WeakMap(); // map -> Map(layer id -> what is on the map for it)
const handles = new WeakMap(); // map -> corner markers of the study area

const absolute = (url) => (url.startsWith('/') ? location.origin + url : url); // tile URLs must be absolute; new URL() would escape {bbox-epsg-3857}

export function createMap(container) {
  const map = new maplibregl.Map({
    container,
    style: BASEMAP_STYLE,
    center: [32.854, 39.921],
    zoom: 14,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  mounted.set(map, new Map());
  map.on('load', () => {
    map.addSource('study-area', { type: 'geojson', data: EMPTY });
    map.addLayer({
      id: 'study-area-fill',
      type: 'fill',
      source: 'study-area',
      paint: { 'fill-color': '#f1b08a', 'fill-opacity': 0.08 },
    });
    map.addLayer({
      id: 'study-area-line',
      type: 'line',
      source: 'study-area',
      paint: { 'line-color': STUDY, 'line-width': 2, 'line-dasharray': [3, 2.5] },
    });
    map.addSource('draw-preview', { type: 'geojson', data: EMPTY });
    map.addLayer({
      id: 'draw-fill',
      type: 'fill',
      source: 'draw-preview',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': '#f1b08a', 'fill-opacity': 0.2 },
    });
    map.addLayer({
      id: 'draw-line',
      type: 'line',
      source: 'draw-preview',
      filter: ['!=', ['geometry-type'], 'Point'],
      paint: { 'line-color': STUDY, 'line-width': 2, 'line-dasharray': [3, 2] },
    });
    map.addLayer({
      id: 'draw-vertex',
      type: 'circle',
      source: 'draw-preview',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 5, 'circle-color': '#b86d38', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
    });
  });
  const popupLayers = () =>
    [...mounted.get(map).values()].flatMap((m) => (m.popup ? m.sublayers : [])).filter((id) => map.getLayer(id));
  const hit = (point) => {
    const ids = popupLayers();
    return ids.length
      ? map.queryRenderedFeatures(
          [
            [point.x - 4, point.y - 4],
            [point.x + 4, point.y + 4],
          ],
          { layers: ids },
        )[0]
      : null; // a few pixels of slack so thin streets can be clicked
  };
  map.on('click', (e) => {
    if (map.getContainer().classList.contains('drawing')) return;
    const feature = hit(e.point),
      entry = feature && mounted.get(map).get(feature.layer.metadata?.city);
    const node = entry && popupContent(entry.layer, entry.layer.data.features[feature.properties._i]);
    if (node) new maplibregl.Popup({ maxWidth: '280px' }).setLngLat(e.lngLat).setDOMContent(node).addTo(map);
  });
  map.on('mousemove', (e) => {
    map.getCanvas().style.cursor = !map.getContainer().classList.contains('drawing') && hit(e.point) ? 'pointer' : '';
  });
  return map;
}

export function boundsOf(geojson) {
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  const visit = (c) => {
    if (typeof c?.[0] === 'number') {
      w = Math.min(w, c[0]);
      e = Math.max(e, c[0]);
      s = Math.min(s, c[1]);
      n = Math.max(n, c[1]);
    } else if (Array.isArray(c)) c.forEach(visit);
  };
  const features = geojson?.type === 'FeatureCollection' ? geojson.features : [geojson];
  features.forEach((f) => visit((f?.geometry || f)?.coordinates));
  return w <= e && s <= n
    ? [
        [w, s],
        [e, n],
      ]
    : null;
}

export function fitTo(map, geojson) {
  const bounds = boundsOf(geojson);
  if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 17, duration: 600 });
}

// Ground length of `px` screen pixels across the middle of the map.
export function scaleMeters(map, px = 56) {
  const y = map.getContainer().clientHeight / 2;
  return map.unproject([0, y]).distanceTo(map.unproject([px, y]));
}

function wmsTiles(remote) {
  const version = remote.version || '1.1.1',
    base = absolute(remote.url);
  return [
    `${base}${base.includes('?') ? '&' : '?'}service=WMS&request=GetMap&version=${version}&layers=${encodeURIComponent(remote.layerName)}&styles=&format=image/png&transparent=true&width=256&height=256&${version === '1.3.0' ? 'crs' : 'srs'}=EPSG:3857&bbox={bbox-epsg-3857}`,
  ];
}

function unmount(map, id, entry) {
  entry.cleanup?.();
  entry.sublayers.forEach((sub) => map.getLayer(sub) && map.removeLayer(sub));
  if (map.getSource(id)) map.removeSource(id);
  mounted.get(map).delete(id);
}

function mountRemote(map, layer, onRemote) {
  const id = layer.id,
    key = wmsTiles(layer.remoteLayer)[0];
  map.addSource(id, {
    type: 'raster',
    tiles: [key],
    tileSize: 256,
    attribution: layer.remoteLayer.attribution || layer.source,
  });
  map.addLayer({ id: id + '-raster', type: 'raster', source: id, metadata: { city: id } });
  let done = false;
  const finish = (status) => {
    if (done) return;
    done = true;
    cleanup();
    onRemote(layer, status);
  };
  const onError = (e) => e.sourceId === id && finish('failed');
  const onData = (e) => e.sourceId === id && e.tile && finish('loaded');
  const timer = setTimeout(() => finish('failed'), 1e4);
  const cleanup = () => {
    clearTimeout(timer);
    map.off('error', onError);
    map.off('data', onData);
  };
  map.on('error', onError);
  map.on('data', onData);
  return {
    key,
    sublayers: [id + '-raster'],
    cleanup: () => {
      done = true;
      cleanup();
    },
  };
}

function mountVector(map, layer) {
  const id = layer.id;
  map.addSource(id, { type: 'geojson', data: decorate(layer) });
  const metadata = { city: id };
  map.addLayer({ id: id + '-fill', type: 'fill', source: id, metadata, filter: ['==', ['geometry-type'], 'Polygon'] });
  map.addLayer({
    id: id + '-line',
    type: 'line',
    source: id,
    metadata,
    filter: ['!=', ['geometry-type'], 'Point'],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
  });
  map.addLayer({
    id: id + '-circle',
    type: 'circle',
    source: id,
    metadata,
    filter: ['==', ['geometry-type'], 'Point'],
  });
  return {
    data: layer.data,
    decoration: decorationKey(layer),
    popup: hasPopup(layer),
    sublayers: [id + '-fill', id + '-line', id + '-circle'],
  };
}

function paintVector(map, layer) {
  const id = layer.id,
    opacity = layerOpacity(layer),
    color = layer.style?.color;
  const pick = (prop) => (color ? color : ['get', prop]);
  map.setPaintProperty(id + '-fill', 'fill-color', pick('_f'));
  map.setPaintProperty(id + '-fill', 'fill-opacity', ['*', ['get', '_fo'], opacity]);
  map.setPaintProperty(id + '-line', 'line-color', pick('_c'));
  map.setPaintProperty(id + '-line', 'line-opacity', ['*', ['get', '_o'], opacity]);
  map.setPaintProperty(id + '-line', 'line-width', ['get', '_w']);
  map.setPaintProperty(id + '-circle', 'circle-color', pick('_f'));
  map.setPaintProperty(id + '-circle', 'circle-opacity', ['*', ['get', '_fo'], opacity]);
  map.setPaintProperty(id + '-circle', 'circle-radius', ['get', '_r']);
  map.setPaintProperty(id + '-circle', 'circle-stroke-color', ['get', '_c']);
  map.setPaintProperty(id + '-circle', 'circle-stroke-width', ['get', '_w']);
  map.setPaintProperty(id + '-circle', 'circle-stroke-opacity', opacity);
}

// Brings the map in line with `layers`: adds, updates and removes only what changed, then restacks them in list order
// under the study area. onRemote(layer, "loaded" | "failed") reports the first answer of a map-image service.
export function syncLayers(map, layers, onRemote) {
  const state = mounted.get(map),
    visible = layers.filter((layer) => layer.visible);
  const wanted = new Set(visible.map((layer) => layer.id));
  for (const [id, entry] of state)
    if (!wanted.has(id) || !!entry.key !== !!layers.find((l) => l.id === id)?.remoteLayer) unmount(map, id, entry);
  for (const layer of visible) {
    let entry = state.get(layer.id);
    if (layer.remoteLayer) {
      if (entry && entry.key !== wmsTiles(layer.remoteLayer)[0]) {
        unmount(map, layer.id, entry);
        entry = null;
      }
      if (!entry) state.set(layer.id, (entry = mountRemote(map, layer, onRemote)));
      map.setPaintProperty(layer.id + '-raster', 'raster-opacity', layerOpacity(layer));
    } else {
      if (!entry) state.set(layer.id, (entry = mountVector(map, layer)));
      else if (entry.data !== layer.data || entry.decoration !== decorationKey(layer)) {
        map.getSource(layer.id).setData(decorate(layer));
        Object.assign(entry, { data: layer.data, decoration: decorationKey(layer) });
      }
      paintVector(map, layer);
    }
    entry.layer = layer;
  }
  for (const layer of visible) state.get(layer.id).sublayers.forEach((sub) => map.moveLayer(sub, 'study-area-fill'));
}

// Shows the study area with a draggable handle on each corner. onCorner(index, lngLat, marker) runs after a drag.
export function syncArea(map, area, onCorner) {
  map.getSource('study-area').setData(area ? area.feature : EMPTY);
  (handles.get(map) || []).forEach((marker) => marker.remove());
  const corners = area ? area.feature.geometry.coordinates[0].slice(0, -1) : [];
  handles.set(
    map,
    corners.map((point, index) => {
      const element = document.createElement('div'),
        dot = document.createElement('div');
      element.className = 'study-edit-target';
      dot.className = 'study-edit-handle';
      element.append(dot);
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(point).addTo(map);
      marker.on('dragend', () => onCorner(index, marker.getLngLat(), marker));
      return marker;
    }),
  );
}

// Preview while drawing: a closed ring, or the corners clicked so far with the lines between them.
export function setDrawPreview(map, { ring = null, points = [] } = {}) {
  const features = [];
  if (ring) features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: {} });
  else if (points.length >= 3)
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[...points, points[0]]] },
      properties: {},
    });
  else if (points.length === 2)
    features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: points }, properties: {} });
  points.forEach((point) =>
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: {} }),
  );
  map.getSource('draw-preview')?.setData({ type: 'FeatureCollection', features });
}
