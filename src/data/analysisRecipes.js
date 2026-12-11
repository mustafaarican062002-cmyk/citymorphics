import polygonClipping from 'polygon-clipping';
import { polygonAreaKm2 } from '../core/geo.js';
import { geometryIntersectsArea } from '../core/analysis.js';

const toMultiPolygon = (geometry) =>
  geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
function setArea(polygons) {
  return polygons.reduce((sum, polygon) => {
    const [outer, ...holes] = polygon;
    if (!outer) return sum;
    return sum + Math.max(0, polygonAreaKm2(outer) - holes.reduce((n, ring) => n + polygonAreaKm2(ring), 0));
  }, 0);
}
function polygonArea(geometry) {
  return setArea(toMultiPolygon(geometry));
}
function isGreen(properties = {}) {
  return (
    properties.natural === 'tree' ||
    properties.natural === 'tree_row' ||
    properties.natural === 'wood' ||
    properties.natural === 'scrub' ||
    properties.landuse === 'forest' ||
    properties.landuse === 'grass' ||
    properties.leisure === 'park' ||
    properties.leisure === 'garden'
  );
}
export function summarizeGreenContext(features, area) {
  const green = features.filter((f) => isGreen(f.properties));
  let trees = 0,
    polygons = [];
  for (const feature of green) {
    if (feature.properties?.natural === 'tree' || feature.geometry?.type === 'Point') trees++;
    polygons.push(...toMultiPolygon(feature.geometry));
  }
  let greenAreaKm2 = 0;
  try {
    const study = toMultiPolygon(area?.feature?.geometry);
    if (polygons.length && study.length) greenAreaKm2 = setArea(polygonClipping.intersection(polygons, study) || []);
  } catch {}
  return {
    treeCount: trees,
    greenAreaKm2,
    greenAreaPercent: area?.areaKm2 ? (greenAreaKm2 / area.areaKm2) * 100 : null,
    greenFeatureCount: green.length,
  };
}
function parseNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number.parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}
export function summarizeBuildingStock(features, area) {
  const building = features.filter((f) => {
    const p = f.properties || {};
    return (
      p.building && p.building !== 'no' && geometryIntersectsArea(f.geometry, area?.feature?.geometry?.coordinates)
    );
  });
  let measured = [],
    inferred = [],
    useCounts = {};
  for (const f of building) {
    const p = f.properties || {};
    let h = parseNumber(p.height ?? p['height_m'] ?? p['building:height']);
    if (h && /ft|feet/i.test(String(p.height))) h *= 0.3048;
    if (h > 0) measured.push(h);
    else {
      const floors = parseNumber(p['building:levels'] ?? p.levels);
      if (floors > 0) inferred.push(floors * 3);
    }
    const use = p.building || p['building:use'] || 'unknown';
    useCounts[use] = (useCounts[use] || 0) + 1;
  }
  const all = [...measured, ...inferred];
  return {
    buildingCount: building.length,
    measuredHeightCount: measured.length,
    inferredHeightCount: inferred.length,
    meanHeightM: all.length ? all.reduce((a, b) => a + b, 0) / all.length : null,
    measuredMeanHeightM: measured.length ? measured.reduce((a, b) => a + b, 0) / measured.length : null,
    estimatedVolumeM3: null,
    useCounts,
    yearTaggedCount: building.filter(
      (f) => f.properties?.start_date || f.properties?.['building:year'] || f.properties?.year_built,
    ).length,
  };
}
export function summarizeFloodExposure(floodFeatures, buildingFeatures, area, population) {
  const areaGeometry = area?.feature?.geometry,
    study = toMultiPolygon(areaGeometry),
    flood = floodFeatures.filter((f) => toMultiPolygon(f.geometry).length);
  if (!study.length || !flood.length) throw new Error('A study area and a polygon flood extent are required.');
  const clipped = [];
  for (const f of flood) {
    try {
      const out = polygonClipping.intersection(toMultiPolygon(f.geometry), study);
      if (out?.length) clipped.push(...out);
    } catch {}
  }
  if (!clipped.length) throw new Error('The flood layer does not intersect the study area.');
  let merged = [];
  try {
    merged = polygonClipping.union(...clipped) || [];
  } catch {
    merged = clipped;
  }
  const floodAreaKm2 = Math.min(area.areaKm2, setArea(merged));
  const affectedBuildings = buildingFeatures.filter((b) => {
    const geom = toMultiPolygon(b.geometry);
    return geom.length && merged.some((poly) => geometryIntersectsArea(b.geometry, poly));
  }).length;
  const areaShare = area.areaKm2 ? floodAreaKm2 / area.areaKm2 : 0;
  return {
    floodAreaKm2,
    areaSharePercent: areaShare * 100,
    affectedBuildingCount: affectedBuildings,
    populationAreaShareEstimate: Number.isFinite(population) ? population * areaShare : null,
    method: 'Area-share population estimate; not cell-level zonal statistics.',
  };
}
export function summarizeServiceAvailability(features, transitFeatures, populationProfile) {
  const n = populationProfile?.totalPopulation || 0;
  const counts = { health: 0, education: 0, green: 0 };
  for (const f of features) {
    const p = f.properties || {};
    if (['hospital', 'clinic', 'doctors', 'pharmacy', 'dentist'].includes(p.amenity)) counts.health++;
    if (['school', 'university', 'college', 'kindergarten'].includes(p.amenity)) counts.education++;
    if (['park', 'garden', 'playground'].includes(p.leisure)) counts.green++;
  }
  const stops = transitFeatures.filter((f) => f.properties?.kind === 'stop').length;
  return {
    ...counts,
    transitStops: stops,
    olderPopulation: populationProfile?.olderShare != null ? (n * populationProfile.olderShare) / 100 : null,
    youthPopulation: populationProfile?.youthShare != null ? (n * populationProfile.youthShare) / 100 : null,
    healthFacilitiesPer10000: n ? (counts.health / n) * 10000 : null,
    schoolsPer10000: n ? (counts.education / n) * 10000 : null,
    stopsPer10000: n ? (stops / n) * 10000 : null,
    sourceTimestamp: features[0]?.properties?.timestamp || null,
  };
}
