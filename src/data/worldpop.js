const WORLDPOP_API = '/worldpop';
const YOUTH_BANDS = ['00', '01', '05', '10', '15'];
const OLDER_BANDS = ['65', '70', '75', '80', '85', '90'];

async function postWorldPop(endpoint, geometry, year) {
  const response = await fetch(`${WORLDPOP_API}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ geojson: geometry, year }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`WorldPop did not respond (${response.status})${detail ? `: ${detail.slice(0, 180)}` : '.'}`);
  }
  return response.json();
}

function geometryOf(value) {
  return value?.geometry || value;
}

export async function fetchWorldPopProfile(feature, year = 2025) {
  const geometry = geometryOf(feature);
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type))
    throw new Error('WorldPop needs a valid study area polygon.');
  const response = await postWorldPop('agesex', geometry, year);
  const totalPopulation = Number(response.total_population_all ?? response.total_population);
  const bands = response.bands || {},
    pyramid = response.agesex_pyramid || [];
  const bandPopulation = (band) => {
    if (Number.isFinite(Number(bands[`f_${band}`])) && Number.isFinite(Number(bands[`m_${band}`])))
      return Number(bands[`f_${band}`]) + Number(bands[`m_${band}`]);
    const row = pyramid.find((item) => String(item.class).padStart(2, '0') === band);
    return row ? Number(row.female || 0) + Number(row.male || 0) : 0;
  };
  if (!Number.isFinite(totalPopulation) || totalPopulation < 0 || (!Object.keys(bands).length && !pyramid.length))
    throw new Error('The WorldPop response has no population or age group values.');
  const youthPopulation = YOUTH_BANDS.reduce((sum, band) => sum + bandPopulation(band), 0);
  const olderPopulation = OLDER_BANDS.reduce((sum, band) => sum + bandPopulation(band), 0);
  const ageClasses = [
    '00',
    '01',
    '05',
    '10',
    '15',
    '20',
    '25',
    '30',
    '35',
    '40',
    '45',
    '50',
    '55',
    '60',
    '65',
    '70',
    '75',
    '80',
    '85',
    '90',
  ];
  const agePyramid = pyramid.length
    ? pyramid.map((row) => ({
        age: String(row.age || row.class),
        female: Number(row.female) || 0,
        male: Number(row.male) || 0,
      }))
    : ageClasses
        .filter((age) => Number.isFinite(Number(bands[`f_${age}`])) || Number.isFinite(Number(bands[`m_${age}`])))
        .map((age) => ({
          age:
            age === '00'
              ? 'Under 1'
              : age === '01'
                ? '1–4'
                : age === '90'
                  ? '90+'
                  : `${age}–${String(Number(age) + 4).padStart(2, '0')}`,
          female: Number(bands[`f_${age}`]) || 0,
          male: Number(bands[`m_${age}`]) || 0,
        }));
  const areaKm2 = Number(response.area_km2);
  return {
    totalPopulation,
    populationDensity: Number.isFinite(Number(response.population_density))
      ? Number(response.population_density)
      : areaKm2 > 0
        ? totalPopulation / areaKm2
        : null,
    youthShare: totalPopulation > 0 ? (youthPopulation / totalPopulation) * 100 : null,
    olderShare: totalPopulation > 0 ? (olderPopulation / totalPopulation) * 100 : null,
    agePyramid,
    year: Number(response.data_year) || year,
    source: response.data_source || `WorldPop Global2 R2025A, 100 m · ${year}`,
    areaKm2: Number.isFinite(areaKm2) ? areaKm2 : null,
  };
}

export async function fetchWorldPopTrend(feature, years = [2015, 2020, 2025]) {
  const geometry = geometryOf(feature);
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type))
    throw new Error('WorldPop trend needs a valid study area polygon.');
  const response = await fetch(`${WORLDPOP_API}/trend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ geojson: geometry, from_year: Math.min(...years), to_year: Math.max(...years) }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`WorldPop trend data could not be loaded (${response.status}).`);
  const payload = await response.json();
  const rows = Array.isArray(payload.years) ? payload.years : [];
  const values = years.map((year) => {
    const row = rows.find((item) => Number(item.data_year ?? item.year) === Number(year));
    const population = Number(row?.total_population ?? row?.total_population_all ?? row?.population);
    if (!Number.isFinite(population)) throw new Error(`The WorldPop response has no population value for ${year}.`);
    return {
      year: Number(year),
      population,
      source: row?.data_source || payload.data_source || 'WorldPop Global2 · 100 m',
    };
  });
  return {
    years: values,
    change: values.at(-1).population - values[0].population,
    changePercent: values[0].population ? (values.at(-1).population / values[0].population - 1) * 100 : null,
    source: values.at(-1).source,
    providerChange: payload.change || null,
  };
}
