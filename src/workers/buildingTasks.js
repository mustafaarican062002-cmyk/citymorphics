// Building computations shared by the worker and the main-thread fallback in buildings.js.
import { countBuildings, geometryIntersectsArea } from '../core/analysis.js';
import { calculateBuildingCoverage } from '../core/coverage.js';
import { asBuildingFeature, fetchMicrosoftBuildings } from '../data/microsoftBuildings.js';

export async function loadMicrosoftBuildings(area) {
  const data = await fetchMicrosoftBuildings(area.feature);
  const out = countBuildings(data.features, area);
  const coverage = calculateBuildingCoverage(data.features, area);
  const rings = area.feature.geometry.coordinates;
  const inside = data.features.filter((f) => geometryIntersectsArea(f.geometry, rings));
  return { data, out, coverage, inside };
}

export async function analyzeBuildings(features, area, { microsoft } = {}) {
  if (microsoft) features = features.map(asBuildingFeature);
  const out = countBuildings(features, area);
  const coverage = calculateBuildingCoverage(features, area);
  const rings = area?.feature.geometry.coordinates || null;
  const inside = features.filter(
    (f) => f.properties?.building && (!rings || geometryIntersectsArea(f.geometry, rings)),
  );
  return { features, out, coverage, inside };
}

export const tasks = { loadMicrosoftBuildings, analyzeBuildings };
