import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWorldPopProfile, fetchWorldPopTrend } from './worldpop.js';

const polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('WorldPop age profile', () => {
  it('builds age-pyramid rows from the API band fields', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          total_population_all: 150,
          area_km2: 1,
          population_density: 150,
          data_year: 2025,
          bands: { f_00: 4, m_00: 6, f_01: 10, m_01: 12, f_65: 3, m_65: 2 },
        }),
      }),
    );
    const result = await fetchWorldPopProfile(polygon);
    expect(result.agePyramid.slice(0, 2)).toEqual([
      { age: 'Under 1', female: 4, male: 6 },
      { age: '1–4', female: 10, male: 12 },
    ]);
    expect(result.agePyramid).toHaveLength(3);
  });
});

describe('WorldPop multi-year population trend', () => {
  it('requests annual series and selects requested comparison years', async () => {
    const rows = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map((year) => ({
      data_year: year,
      total_population: year * 100,
      population_density: year,
    }));
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ years: rows, change: { absolute: 1000, percent: 10 } }) });
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchWorldPopTrend(polygon, [2015, 2020, 2025]);
    expect(fetchMock.mock.calls[0][0]).toBe('/worldpop/trend');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ from_year: 2015, to_year: 2025 });
    expect(result.years.map((item) => item.year)).toEqual([2015, 2020, 2025]);
    expect(result.change).toBe(1000);
  });
});
