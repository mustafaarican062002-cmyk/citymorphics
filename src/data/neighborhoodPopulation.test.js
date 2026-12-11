import { describe, expect, it } from 'vitest';
import { getDensityBreaks, neighborhoodDensity } from './neighborhoodPopulation.js';

describe('TÜİK neighborhood population layer', () => {
  it('calculates density only when a mapped area is available', () => {
    expect(neighborhoodDensity({ properties: { n: 1200, km2: 2 } })).toBe(600);
    expect(neighborhoodDensity({ properties: { n: 1200 } })).toBeNull();
  });

  it('creates quantile breaks from valid neighborhood densities', () => {
    const features = [1, 2, 3, 4, 5].map((km2) => ({ properties: { n: km2 * km2 * 100, km2 } }));
    expect(getDensityBreaks(features)).toEqual([100, 200, 300, 400]);
  });
});
