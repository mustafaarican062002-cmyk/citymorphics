import { describe, expect, it } from 'vitest';
import { calculateBuildingCoverage } from './coverage.js';
import { polygonAreaKm2 } from './geo.js';

const boundary = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];
const area = {
  feature: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [boundary] } },
  areaKm2: polygonAreaKm2(boundary),
};

function building(coordinates, properties = { building: 'yes' }) {
  return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [coordinates] } };
}

describe('Building Coverage Ratio', () => {
  it('clips a building footprint to the study area before calculating coverage', () => {
    const crossing = building([
      [-0.5, 0],
      [0.5, 0],
      [0.5, 1],
      [-0.5, 1],
      [-0.5, 0],
    ]);
    const result = calculateBuildingCoverage([crossing], area);
    expect(result.footprintAreaKm2).toBeGreaterThan(0);
    expect(result.coveragePercent).toBeCloseTo(50, 1);
  });

  it('ignores features without a building tag and point geometries', () => {
    const result = calculateBuildingCoverage(
      [
        building(boundary, { highway: 'residential' }),
        { type: 'Feature', properties: { building: 'yes' }, geometry: { type: 'Point', coordinates: [0.5, 0.5] } },
      ],
      area,
    );
    expect(result).toEqual({ footprintAreaKm2: 0, coveragePercent: 0 });
  });

  it('returns undefined metrics without a study area', () => {
    expect(calculateBuildingCoverage([], null)).toEqual({ footprintAreaKm2: null, coveragePercent: null });
  });
});
