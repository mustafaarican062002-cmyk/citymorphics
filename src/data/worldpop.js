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
    throw new Error(`WorldPop yanıt vermedi (${response.status})${detail ? `: ${detail.slice(0, 180)}` : '.'}`);
  }
  return response.json();
}

export async function fetchWorldPopProfile(feature, year = 2025) {
  const geometry = feature?.geometry || feature;
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) {
    throw new Error('WorldPop için geçerli bir çalışma alanı poligonu gerekli.');
  }

  const response = await postWorldPop('agesex', geometry, year);
  const totalPopulation = Number(response.total_population_all ?? response.total_population);
  const bands = response.bands || {};
  const pyramid = response.agesex_pyramid || [];
  const bandPopulation = band => {
    if (Number.isFinite(Number(bands[`f_${band}`])) && Number.isFinite(Number(bands[`m_${band}`]))) {
      return Number(bands[`f_${band}`]) + Number(bands[`m_${band}`]);
    }
    const row = pyramid.find(item => String(item.class).padStart(2, '0') === band);
    return row ? Number(row.female || 0) + Number(row.male || 0) : 0;
  };

  if (!Number.isFinite(totalPopulation) || totalPopulation < 0 || (!Object.keys(bands).length && !pyramid.length)) {
    throw new Error('WorldPop yanıtında nüfus veya yaş grubu değerleri bulunamadı.');
  }

  const youthPopulation = YOUTH_BANDS.reduce((sum, band) => sum + bandPopulation(band), 0);
  const olderPopulation = OLDER_BANDS.reduce((sum, band) => sum + bandPopulation(band), 0);
  const areaKm2 = Number(response.area_km2);

  return {
    totalPopulation,
    populationDensity: Number.isFinite(Number(response.population_density))
      ? Number(response.population_density)
      : areaKm2 > 0 ? totalPopulation / areaKm2 : null,
    youthShare: totalPopulation > 0 ? youthPopulation / totalPopulation * 100 : null,
    olderShare: totalPopulation > 0 ? olderPopulation / totalPopulation * 100 : null,
    year: Number(response.data_year) || year,
    source: response.data_source || `WorldPop Global2 R2025A, 100 m · ${year}`,
    areaKm2: Number.isFinite(areaKm2) ? areaKm2 : null,
  };
}
