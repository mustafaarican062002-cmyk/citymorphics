const AIR_QUALITY_API = 'https://air-quality-api.open-meteo.com/v1/air-quality'; // CORS-enabled; hostlab cannot reach Open-Meteo, so no server proxy

function getRing(feature) {
  const geometry = feature?.geometry;
  const ring =
    geometry?.type === 'Polygon'
      ? geometry.coordinates?.[0]
      : geometry?.type === 'MultiPolygon'
        ? geometry.coordinates?.[0]?.[0]
        : null;
  if (!Array.isArray(ring) || ring.length < 4) {
    throw new Error('Select a valid study area before estimating air quality.');
  }
  return ring;
}

export async function fetchAirQualityEstimate(feature) {
  const ring = getRing(feature).slice(0, -1);
  const [longitude, latitude] = ring
    .reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0])
    .map((value) => value / ring.length);
  const params = new URLSearchParams({
    latitude: latitude.toFixed(5),
    longitude: longitude.toFixed(5),
    current: 'pm2_5,pm10,nitrogen_dioxide,ozone,european_aqi',
    timezone: 'auto',
  });
  const response = await fetch(`${AIR_QUALITY_API}?${params}`, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`The air quality service did not respond (${response.status}).`);
  const payload = await response.json();
  if (!payload.current) throw new Error('The service returned no current model data for this location.');

  const values = [
    ['European AQI', payload.current.european_aqi, 'index'],
    ['PM₂.₅', payload.current.pm2_5, payload.current_units?.pm2_5 || 'μg/m³'],
    ['PM₁₀', payload.current.pm10, payload.current_units?.pm10 || 'μg/m³'],
    ['NO₂', payload.current.nitrogen_dioxide, payload.current_units?.nitrogen_dioxide || 'μg/m³'],
    ['O₃', payload.current.ozone, payload.current_units?.ozone || 'μg/m³'],
  ]
    .filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)))
    .map(([parameter, value, unit]) => ({ parameter, value: Number(value), unit }));
  if (!values.length) throw new Error('The service returned no measurements.');

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: `air-quality-model-${latitude.toFixed(3)}-${longitude.toFixed(3)}`,
        properties: {
          name: 'Estimated air quality · study-area centre',
          provider: 'Open-Meteo · CAMS model estimate',
          source: 'Open-Meteo Air Quality API · CAMS',
          modelTime: payload.current.time || '',
          gridResolution: payload.generationtime_ms ? 'approximately 11 km (Europe)' : 'model grid',
          measurements: values,
        },
        geometry: { type: 'Point', coordinates: [longitude, latitude] },
      },
    ],
    metadata: { source: 'Open-Meteo Air Quality API · CAMS', modelTime: payload.current.time || '' },
  };
}
