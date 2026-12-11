import polygonClipping from 'polygon-clipping';
import { polygonAreaKm2 } from '../core/geo.js';

const METERS_PER_DEGREE = 111_320;
const MAX_SAMPLES = 2_500;

function polygonParts(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}

function pointInGeometry(point, geometry) {
  return polygonParts(geometry).some(
    ([outer, ...holes]) => pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole)),
  );
}

function makeGrid(feature, areaKm2) {
  const geometry = feature?.geometry;
  const parts = polygonParts(geometry);
  if (!parts.length) throw new Error('The study area must be a polygon.');
  const coords = parts.flat(2);
  const minLng = Math.min(...coords.map((point) => point[0]));
  const maxLng = Math.max(...coords.map((point) => point[0]));
  const minLat = Math.min(...coords.map((point) => point[1]));
  const maxLat = Math.max(...coords.map((point) => point[1]));
  const midLat = (minLat + maxLat) / 2;
  let stepMeters = 90;
  let points = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const latStep = stepMeters / METERS_PER_DEGREE;
    const lonStep = latStep / Math.max(0.1, Math.cos((midLat * Math.PI) / 180));
    points = [];
    let iy = 0;
    for (let lat = minLat + latStep / 2; lat <= maxLat; lat += latStep, iy++) {
      let ix = 0;
      for (let lng = minLng + lonStep / 2; lng <= maxLng; lng += lonStep, ix++) {
        if (pointInGeometry([lng, lat], geometry)) points.push({ lng, lat, ix, iy });
      }
    }
    if (points.length <= MAX_SAMPLES) return { points, stepMeters };
    stepMeters *= Math.sqrt(points.length / MAX_SAMPLES) * 1.05;
  }
  if (points.length > MAX_SAMPLES)
    throw new Error('The study area exceeds the safe elevation sampling limit. Select a smaller area.');
  return { points, stepMeters };
}

async function queryElevations(points, signal) {
  const values = [];
  const batches = [];
  for (let start = 0; start < points.length; start += 100) batches.push(points.slice(start, start + 100));
  for (let start = 0; start < batches.length; start += 4) {
    const wave = await Promise.all(
      batches.slice(start, start + 4).map(async (batch) => {
        const params = new URLSearchParams({
          latitude: batch.map((point) => point.lat.toFixed(6)).join(','),
          longitude: batch.map((point) => point.lng.toFixed(6)).join(','),
        });
        const response = await fetch(`https://api.open-meteo.com/v1/elevation?${params}`, { signal });
        if (!response.ok) throw new Error(`The elevation service did not respond (${response.status}).`);
        const result = await response.json();
        if (!Array.isArray(result.elevation) || result.elevation.length !== batch.length) {
          throw new Error('The elevation service did not return the expected samples.');
        }
        return result.elevation;
      }),
    );
    values.push(...wave.flat());
  }
  return values;
}

function terrainMetrics(samples, stepMeters) {
  const byPosition = new Map(samples.map((sample) => [`${sample.ix}:${sample.iy}`, sample]));
  for (const sample of samples) {
    const left = byPosition.get(`${sample.ix - 1}:${sample.iy}`);
    const right = byPosition.get(`${sample.ix + 1}:${sample.iy}`);
    const up = byPosition.get(`${sample.ix}:${sample.iy - 1}`);
    const down = byPosition.get(`${sample.ix}:${sample.iy + 1}`);
    const dx =
      left && right
        ? (right.elevation - left.elevation) / (2 * stepMeters)
        : right
          ? (right.elevation - sample.elevation) / stepMeters
          : left
            ? (sample.elevation - left.elevation) / stepMeters
            : 0;
    const dy =
      up && down
        ? (down.elevation - up.elevation) / (2 * stepMeters)
        : down
          ? (down.elevation - sample.elevation) / stepMeters
          : up
            ? (sample.elevation - up.elevation) / stepMeters
            : 0;
    sample.slopeDeg = (Math.atan(Math.hypot(dx, dy)) * 180) / Math.PI;
    sample.aspectDeg = ((Math.atan2(-dx, -dy) * 180) / Math.PI + 360) % 360;
    const azimuth = (315 * Math.PI) / 180,
      altitude = (45 * Math.PI) / 180,
      slope = Math.atan(Math.hypot(dx, dy));
    const aspect = (sample.aspectDeg * Math.PI) / 180;
    sample.hillshade = Math.max(
      0,
      Math.min(
        255,
        255 *
          (Math.cos(altitude) * Math.cos(slope) + Math.sin(altitude) * Math.sin(slope) * Math.cos(azimuth - aspect)),
      ),
    );
  }
}

function cellFeatures(samples, geometry, stepMeters) {
  const features = [];
  for (const sample of samples) {
    const latStep = stepMeters / METERS_PER_DEGREE;
    const lngStep = latStep / Math.max(0.1, Math.cos((sample.lat * Math.PI) / 180));
    const ring = [
      [sample.lng - lngStep / 2, sample.lat - latStep / 2],
      [sample.lng + lngStep / 2, sample.lat - latStep / 2],
      [sample.lng + lngStep / 2, sample.lat + latStep / 2],
      [sample.lng - lngStep / 2, sample.lat + latStep / 2],
      [sample.lng - lngStep / 2, sample.lat - latStep / 2],
    ];
    try {
      const clipped = polygonClipping.intersection([[ring]], polygonParts(geometry));
      for (const polygon of clipped || []) {
        const [outer, ...holes] = polygon;
        if (!outer?.length) continue;
        features.push({
          type: 'Feature',
          properties: {
            elevation: sample.elevation,
            slopeDeg: sample.slopeDeg,
            aspectDeg: sample.aspectDeg,
            hillshade: sample.hillshade,
          },
          geometry: holes.length
            ? { type: 'Polygon', coordinates: [outer, ...holes] }
            : { type: 'Polygon', coordinates: [outer] },
        });
      }
    } catch {
      /* Skip an individual malformed raster cell. */
    }
  }
  return features;
}

export async function fetchElevationGrid(feature, areaKm2, { signal } = {}) {
  const { points, stepMeters } = makeGrid(feature, areaKm2);
  if (!points.length) throw new Error('No land cells to sample in this study area.');
  const elevations = await queryElevations(points, signal);
  const samples = points
    .map((point, index) => ({ ...point, elevation: elevations[index] }))
    .filter((point) => Number.isFinite(point.elevation));
  if (!samples.length) throw new Error('Could not get elevation data.');
  terrainMetrics(samples, stepMeters);
  const features = cellFeatures(samples, feature.geometry, stepMeters);
  const slopes = samples.map((sample) => sample.slopeDeg);
  return {
    data: { type: 'FeatureCollection', features },
    summary: {
      minElevation: Math.min(...samples.map((sample) => sample.elevation)),
      maxElevation: Math.max(...samples.map((sample) => sample.elevation)),
      meanElevation: samples.reduce((sum, sample) => sum + sample.elevation, 0) / samples.length,
      meanSlope: slopes.reduce((sum, value) => sum + value, 0) / slopes.length,
      sampleCount: samples.length,
      sampleSpacingMeters: Math.round(stepMeters),
      areaKm2: areaKm2 || features.reduce((sum, feature) => sum + polygonAreaKm2(feature.geometry.coordinates[0]), 0),
      source: 'Copernicus DEM GLO-90 via Open-Meteo Elevation API',
    },
  };
}
