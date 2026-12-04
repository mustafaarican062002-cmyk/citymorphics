import polygonClipping from 'polygon-clipping';
import { polygonAreaKm2 } from './geo.js';

function asMultiPolygon(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function polygonSetAreaKm2(polygons) {
  return polygons.reduce((total, polygon) => {
    const [outer, ...holes] = polygon;
    if (!outer) return total;
    const polygonArea = polygonAreaKm2(outer) - holes.reduce((sum, ring) => sum + polygonAreaKm2(ring), 0);
    return total + Math.max(0, polygonArea);
  }, 0);
}

export function calculateBuildingCoverage(features, area) {
  if (!area?.areaKm2 || !area.feature?.geometry) return { footprintAreaKm2: null, coveragePercent: null };
  const studyArea = asMultiPolygon(area.feature.geometry);
  if (!studyArea.length) return { footprintAreaKm2: null, coveragePercent: null };

  let footprintAreaKm2 = 0;
  for (const feature of features) {
    const properties = feature.properties || {};
    if (properties.building === undefined || properties.building === null || properties.building === 'no') continue;
    const footprint = asMultiPolygon(feature.geometry);
    if (!footprint.length) continue;
    try {
      const clipped = polygonClipping.intersection(footprint, studyArea);
      if (clipped) footprintAreaKm2 += polygonSetAreaKm2(clipped);
    } catch {
      // Ignore malformed individual geometries so one bad feature cannot stop the analysis.
    }
  }

  return {
    footprintAreaKm2,
    coveragePercent: area.areaKm2 > 0 ? (footprintAreaKm2 / area.areaKm2) * 100 : null,
  };
}
