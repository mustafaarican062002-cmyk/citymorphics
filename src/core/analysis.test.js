import { describe, it, expect } from 'vitest';
import { countBuildings, geometryIntersectsArea, pointInRing } from './analysis.js';

const ring = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
];

describe('Building Density', () => {
  it('counts building-tagged features inside the study area', () => {
    const f = [
      { properties: { building: 'yes' }, geometry: { type: 'Point', coordinates: [0.5, 0.5] } },
      { properties: { building: 'apartments' }, geometry: { type: 'Point', coordinates: [2, 2] } },
      { properties: { highway: 'residential' }, geometry: { type: 'Point', coordinates: [0.5, 0.5] } },
    ];
    expect(countBuildings(f, { areaKm2: 2, feature: { geometry: { coordinates: [ring] } } })).toEqual({
      count: 1,
      densityKm2: 0.5,
    });
  });

  it('counts tagged buildings without an area and leaves density undefined', () => {
    expect(
      countBuildings([{ properties: { building: 'yes' }, geometry: { type: 'Point', coordinates: [0, 0] } }], null),
    ).toEqual({ count: 1, densityKm2: null });
  });

  it('uses a point-in-polygon test', () => {
    expect(pointInRing([0.5, 0.5], ring)).toBe(true);
    expect(pointInRing([2, 2], ring)).toBe(false);
  });

  it('detects polygons crossing the boundary with all vertices outside', () => {
    expect(
      geometryIntersectsArea(
        {
          type: 'Polygon',
          coordinates: [
            [
              [-1, 0.4],
              [-1, 0.6],
              [2, 0.6],
              [2, 0.4],
              [-1, 0.4],
            ],
          ],
        },
        [ring],
      ),
    ).toBe(true);
  });
});
