const ARCHIVE_API = 'https://archive-api.open-meteo.com/v1/archive'; // CORS-enabled; called from the browser like airQuality.js
const RESOURCE_START_YEAR = 2021;
const RESOURCE_END_YEAR = 2025;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function areaCenter(feature) {
  const geometry = feature?.geometry || feature;
  const polygons =
    geometry?.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  const points = polygons
    .flatMap((polygon) => polygon?.[0] || [])
    .filter((point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (!points.length) throw new Error('Choose a valid polygon study area first.');
  const openPoints =
    points.length > 1 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]
      ? points.slice(0, -1)
      : points;
  const [longitude, latitude] = openPoints
    .reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0])
    .map((total) => total / openPoints.length);
  return { latitude, longitude };
}

function mean(values) {
  const valid = values.filter((value) => value != null && Number.isFinite(Number(value))).map(Number);
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
}

export async function fetchRenewableResourceProfile(feature) {
  const center = areaCenter(feature);
  const params = new URLSearchParams({
    latitude: center.latitude.toFixed(4),
    longitude: center.longitude.toFixed(4),
    start_date: `${RESOURCE_START_YEAR}-01-01`,
    end_date: `${RESOURCE_END_YEAR}-12-31`,
    models: 'era5',
    daily: 'shortwave_radiation_sum',
    hourly: 'wind_speed_100m',
    wind_speed_unit: 'ms',
    timezone: 'UTC',
  });
  const response = await fetch(`${ARCHIVE_API}?${params}`, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    throw new Error(`Open-Meteo historical resource query failed (${response.status})${detail ? `: ${detail}` : '.'}`);
  }
  const payload = await response.json();
  const dailyTimes = payload.daily?.time || [];
  const solarValues = payload.daily?.shortwave_radiation_sum || [];
  const hourlyTimes = payload.hourly?.time || [];
  const windValues = payload.hourly?.wind_speed_100m || [];
  if (!dailyTimes.length || !solarValues.length || !hourlyTimes.length || !windValues.length) {
    throw new Error('ERA5 did not return solar radiation and 100 m wind for this location.');
  }

  const solarByMonth = Array.from({ length: 12 }, () => []);
  const windByMonth = Array.from({ length: 12 }, () => []);
  dailyTimes.forEach((date, index) => {
    const month = Number(date.slice(5, 7)) - 1;
    const value = solarValues[index];
    if (month >= 0 && value != null && Number.isFinite(Number(value))) solarByMonth[month].push(Number(value) / 3.6);
  });
  hourlyTimes.forEach((date, index) => {
    const month = Number(date.slice(5, 7)) - 1;
    const value = windValues[index];
    if (month >= 0 && value != null && Number.isFinite(Number(value))) windByMonth[month].push(Number(value));
  });

  const monthly = MONTHS.map((month, index) => ({
    month,
    solarKwhM2Day: mean(solarByMonth[index]),
    wind100mMs: mean(windByMonth[index]),
  }));
  const ghiMeanDailyKwhM2 = mean(solarValues.map((value) => (value == null ? null : Number(value) / 3.6)));
  const windMean100mMs = mean(windValues);
  const windPowerDensityWm2 = mean(
    windValues.map((value) => (value == null ? null : 0.5 * 1.225 * Number(value) ** 3)),
  );
  if (ghiMeanDailyKwhM2 == null || windMean100mMs == null || windPowerDensityWm2 == null)
    throw new Error('The historical resource response did not contain enough valid data.');

  return {
    center: {
      latitude: Number(payload.latitude) || center.latitude,
      longitude: Number(payload.longitude) || center.longitude,
    },
    period: `${RESOURCE_START_YEAR}–${RESOURCE_END_YEAR}`,
    model: 'ERA5 reanalysis · ~25 km grid',
    ghiMeanDailyKwhM2,
    ghiAnnualKwhM2: ghiMeanDailyKwhM2 * 365.25,
    windMean100mMs,
    windPowerDensityWm2,
    monthly,
    source: 'Open-Meteo Historical Weather API · ERA5',
    license: 'CC BY 4.0 · attribution required',
  };
}
