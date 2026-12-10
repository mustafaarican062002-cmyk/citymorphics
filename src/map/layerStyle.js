// How each data layer is drawn: per-feature colours, the legend swatch and the click popup.
// Pure functions, so the map, the legend and the tests read the same rules.
import { getDensityBreaks, neighborhoodDensity } from '../data/neighborhoodPopulation.js';

const DENSITY_COLORS = ['#eef2cf', '#c8dc8e', '#88be87', '#49a88f', '#267078'];

export function demColor(properties = {}, summary = {}, mode = 'elevation', palette = 'terrain') {
  const p = properties || {};
  if (mode === 'hillshade') {
    const value = Math.round(Number(p.hillshade) || 0);
    return `rgb(${value},${value},${value})`;
  }
  if (mode === 'aspect') {
    const colors = ['#d84a4a', '#d68935', '#d8c947', '#6bb655', '#43aaa2', '#477fbd', '#8068b5', '#bd579e'];
    return colors[Math.floor((((Number(p.aspectDeg) || 0) + 22.5) % 360) / 45)];
  }
  if (mode === 'slope') {
    const value = Number(p.slopeDeg) || 0;
    return value < 5 ? '#2d8b70' : value < 15 ? '#b4cf65' : value < 30 ? '#f0bd55' : value < 45 ? '#e47f52' : '#b93f49';
  }
  const min = Number(summary.minElevation) || 0,
    max = Number(summary.maxElevation) || min + 1;
  const t = Math.max(0, Math.min(0.999, (Number(p.elevation) - min) / Math.max(1, max - min)));
  const colors =
    palette === 'viridis'
      ? ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']
      : ['#315b8a', '#58a5b0', '#d8df9a', '#e6a65a', '#a94d44'];
  return colors[Math.floor(t * (colors.length - 1))];
}

export const demView = (layer) => layer.style?.demView || layer.displayMode || 'elevation';

// The colour a layer is drawn in before the user picks one; the swatch and the colour input show it.
export function defaultColor(layer) {
  if (layer.kind === 'result') return '#2f897f';
  return (
    { 'population-density': '#49a88f', 'osm-context': '#316e85', transit: '#2f897f', 'air-quality': '#df805e' }[
      layer.theme
    ] || '#294e70'
  );
}
export const layerColor = (layer) => layer.style?.color || defaultColor(layer);
export const layerOpacity = (layer) => (layer.style?.opacity ?? (layer.remoteLayer ? 92 : 100)) / 100;

// Base style of one feature, before the user's colour and opacity are applied.
function styleFor(layer) {
  if (layer.theme === 'population-density') {
    const breaks = getDensityBreaks(layer.data.features);
    return (feature) => {
      const density = neighborhoodDensity(feature);
      let index = density === null ? 0 : breaks.findIndex((value) => density <= value);
      if (index < 0) index = 4;
      return { color: '#f7f5ec', fillColor: DENSITY_COLORS[index], fillOpacity: 0.76, weight: 0.8 };
    };
  }
  if (layer.theme === 'osm-context')
    return (feature) => {
      const p = feature.properties || {};
      if (p.highway) return { color: '#316e85', weight: p.highway === 'primary' ? 3 : 1.7, opacity: 0.82 };
      return { color: '#4a9782', fillColor: p.leisure ? '#78b77f' : '#75b5a7', fillOpacity: 0.32, weight: 1 };
    };
  if (layer.theme === 'transit')
    return (feature) => {
      const p = feature.properties || {};
      return p.kind === 'route'
        ? { color: p.colour || '#2f897f', weight: 3.2, opacity: 0.88 }
        : { color: '#fff', fillColor: '#df805e', fillOpacity: 0.98, weight: 2, radius: 7 };
    };
  if (layer.theme === 'air-quality')
    return () => ({ color: '#fff', fillColor: '#df805e', fillOpacity: 0.95, weight: 2, radius: 11 });
  if (layer.theme === 'dem-grid') {
    const mode = demView(layer),
      palette = layer.style?.palette || 'terrain';
    return (feature) => {
      const fill = demColor(feature.properties, layer.demSummary, mode, palette);
      return { color: fill, fillColor: fill, fillOpacity: 0.88, weight: 0.35 };
    };
  }
  const base =
    layer.kind === 'result'
      ? { color: '#2f897f', fillColor: '#79c1ad', fillOpacity: 0.62, weight: 1.5 }
      : { color: '#294e70', fillColor: '#91aaa7', fillOpacity: 0.5, weight: 1 };
  return () => base;
}

// Copies the features with their style as plain properties (_c line, _f fill, _o/_fo opacity, _w width, _r radius)
// and _i, the index of the original feature, so a click can find its full properties.
export function decorate(layer) {
  const style = styleFor(layer),
    features = [];
  layer.data.features.forEach((feature, index) => {
    if (!feature?.geometry) return;
    const s = style(feature);
    features.push({
      type: 'Feature',
      geometry: feature.geometry,
      properties: {
        _i: index,
        _c: s.color,
        _f: s.fillColor ?? s.color,
        _o: s.opacity ?? 1,
        _fo: s.fillOpacity ?? 0.5,
        _w: s.weight ?? 1,
        _r: s.radius ?? 5,
      },
    });
  });
  return { type: 'FeatureCollection', features };
}

// Key of everything decorate() depends on besides the data itself.
export const decorationKey = (layer) =>
  layer.theme === 'dem-grid' ? demView(layer) + '/' + (layer.style?.palette || 'terrain') : '';

const POPUP_THEMES = new Set(['population-density', 'air-quality', 'transit', 'osm-context']);
export const hasPopup = (layer) => POPUP_THEMES.has(layer.theme);

function box(title, ...lines) {
  const node = document.createElement('div'),
    head = document.createElement('strong');
  head.textContent = title;
  node.append(head);
  for (const line of lines) {
    const row = document.createElement('div');
    row.textContent = line;
    node.append(row);
  }
  return node;
}

export function popupContent(layer, feature) {
  const p = feature?.properties || {};
  if (layer.theme === 'population-density') {
    const people = Number(p.n),
      km2 = Number(p.km2);
    return box(
      p.a || 'Neighborhood',
      'TÜİK population (2025): ' + (Number.isFinite(people) ? people.toLocaleString('en-US') : 'no data'),
      Number.isFinite(people) && Number.isFinite(km2) && km2 > 0
        ? 'Approx. density: ' + Math.round(people / km2).toLocaleString('en-US') + ' people/km²'
        : 'No boundary geometry, so density cannot be calculated.',
    );
  }
  if (layer.theme === 'air-quality')
    return box(
      p.name || 'OpenAQ station',
      p.measurements?.length
        ? p.measurements
            .map((item) => item.parameter + ': ' + item.value + (item.unit ? ' ' + item.unit : ''))
            .join(' · ')
        : 'Latest readings are not available for this station.',
      p.distanceKm !== undefined
        ? 'Approx. ' + p.distanceKm + ' km from study-area centre · ' + p.provider
        : p.provider + ' · model grid approximately 11 km · ' + (p.modelTime || ''),
    );
  if (layer.theme === 'transit')
    return box(
      p.name || 'Transit feature',
      p.kind === 'route'
        ? ['OpenStreetMap route', p.route, p.ref, p.network, p.operator].filter(Boolean).join(' · ')
        : [
            'OpenStreetMap stop',
            p.ref ? 'Ref ' + p.ref : '',
            p.routeRef ? 'Routes ' + p.routeRef : '',
            p.network,
            p.operator,
          ]
            .filter(Boolean)
            .join(' · '),
    );
  if (layer.theme === 'osm-context')
    return box(
      p.name || p.amenity || p.leisure || p.highway || 'OpenStreetMap feature',
      'OpenStreetMap · ' + (p.highway ? 'street network' : p.amenity || p.leisure || 'mapped place'),
    );
  return null;
}
