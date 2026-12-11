import { describe, expect, it } from 'vitest';
import { analyzeBuildings } from './buildings.js';
import { polygonAreaKm2 } from '../core/geo.js';

const square = (x, y, size) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const boundary = square(0, 0, 0.01);
const area = {
  id: 'test',
  feature: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [boundary] } },
  areaKm2: polygonAreaKm2(boundary),
};
const footprint = (ring) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } });

describe('Building worker client', () => {
  it('runs inline without Worker and marks Microsoft footprints as buildings', async () => {
    expect(typeof Worker).toBe('undefined');
    const result = await analyzeBuildings(
      [footprint(square(0.002, 0.002, 0.002)), footprint(square(0.05, 0.05, 0.002))],
      area,
      { microsoft: true },
    );
    expect(result.features).toHaveLength(2);
    expect(result.features.every((f) => f.properties.building === 'yes')).toBe(true);
    expect(result.out.count).toBe(1);
    expect(result.inside).toHaveLength(1);
    expect(result.coverage.coveragePercent).toBeGreaterThan(0);
  });
});
