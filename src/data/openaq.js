const API_ROOT = '/openaq';
const EARTH_RADIUS_KM = 6371.0088;

function ringOf(feature) {
  const ring =
    feature?.geometry?.type === 'Polygon'
      ? feature.geometry.coordinates?.[0]
      : feature?.geometry?.type === 'MultiPolygon'
        ? feature.geometry.coordinates?.[0]?.[0]
        : null;
  if (!Array.isArray(ring) || ring.length < 4) throw new Error('Air quality search needs a valid area.');
  return ring;
}

function distanceKm(a, b) {
  const rad = (value) => (value * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]),
    dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

async function request(path, apiKey) {
  const response = await fetch(`${API_ROOT}${path}`, {
    headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(25000),
  });
  if (response.status === 401)
    throw new Error('The OpenAQ API key is invalid or missing. Get a new key from OpenAQ Explorer.');
  if (response.status === 429) throw new Error('OpenAQ rate limit reached. Try again in a moment.');
  if (!response.ok) throw new Error(`OpenAQ did not respond (${response.status}).`);
  return response.json();
}

export async function fetchOpenAqStations(feature, apiKey) {
  if (!apiKey?.trim()) throw new Error('An OpenAQ API key is required.');
  const ring = ringOf(feature);
  const center = ring
    .slice(0, -1)
    .reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0])
    .map((value) => value / (ring.length - 1));
  const radius = Math.min(
    25000,
    Math.max(1000, Math.ceil(Math.max(...ring.map((point) => distanceKm(center, point))) * 1000 + 500)),
  );
  const locations = await request(
    `/locations?coordinates=${center[1].toFixed(4)},${center[0].toFixed(4)}&radius=${radius}&iso=TR&limit=100&page=1`,
    apiKey.trim(),
  );
  const results = Array.isArray(locations.results) ? locations.results : [];
  if (!results.length) throw new Error(`No OpenAQ stations within ${Math.round(radius / 1000)} km of this area.`);

  const stations = await Promise.all(
    results.slice(0, 12).map(async (location) => {
      const coords = location.coordinates;
      if (!Number.isFinite(Number(coords?.latitude)) || !Number.isFinite(Number(coords?.longitude))) return null;
      const point = [Number(coords.longitude), Number(coords.latitude)];
      let measurements = [];
      try {
        const latest = await request(`/locations/${location.id}/latest?limit=100`, apiKey.trim());
        measurements = (latest.results || [])
          .map((item) => ({
            parameter: item.parameter?.name || item.parameter?.displayName || 'measurement',
            value: Number(item.value),
            unit: item.parameter?.units || item.unit || '',
            datetime: item.datetime?.local || item.datetime?.utc || '',
          }))
          .filter((item) => Number.isFinite(item.value));
      } catch {
        // Keep the station location even when its latest readings are temporarily unavailable.
      }
      return {
        type: 'Feature',
        id: `openaq-${location.id}`,
        properties: {
          name: location.name || location.locality || `Station ${location.id}`,
          locationId: location.id,
          provider: location.provider?.name || location.owner?.name || 'OpenAQ contributor',
          distanceKm: Number(distanceKm(center, point).toFixed(2)),
          measurements,
          source: 'OpenAQ API v3',
        },
        geometry: { type: 'Point', coordinates: point },
      };
    }),
  );
  const features = stations.filter(Boolean);
  return {
    type: 'FeatureCollection',
    features,
    metadata: {
      source: 'OpenAQ API v3',
      radiusM: radius,
      stationsWithMeasurements: features.filter((feature) => feature.properties.measurements.length).length,
    },
  };
}
