const DATA_ROOT = '/neighborhood-data';

async function fetchJson(url, label) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Could not open the ' + label + ' (' + response.status + ').');
  return response.json();
}

export async function fetchAnkaraDistricts() {
  const index = await fetchJson(DATA_ROOT + '/ozet.json', 'neighborhood data catalog');
  const province = index.iller?.find((item) => String(item.kod).padStart(2, '0') === '06');
  if (!province?.ilceler?.length) throw new Error('Ankara district list not found.');
  return {
    districts: province.ilceler,
    release: index.tuik || 'TÜİK ADNKS 2025',
    boundaryDate: index.osm_tarihi || 'unknown',
  };
}

export async function fetchDistrictNeighborhoods(osmId) {
  if (!/^\d+$/.test(String(osmId))) throw new Error('Invalid district code.');
  const data = await fetchJson(DATA_ROOT + '/06/' + osmId + '.geojson', 'neighborhood population layer');
  if (data.type !== 'FeatureCollection' || !Array.isArray(data.features))
    throw new Error('The neighborhood data has an unexpected format.');
  return data;
}

export function neighborhoodDensity(feature) {
  const population = Number(feature?.properties?.n);
  const areaKm2 = Number(feature?.properties?.km2);
  return Number.isFinite(population) && Number.isFinite(areaKm2) && areaKm2 > 0 ? population / areaKm2 : null;
}

export function getDensityBreaks(features) {
  const values = features
    .map(neighborhoodDensity)
    .filter((value) => value !== null)
    .sort((a, b) => a - b);
  if (!values.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map((q) => values[Math.floor((values.length - 1) * q)]);
}
