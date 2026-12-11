import { describe, expect, it } from 'vitest';
import {
  summarizeBuildingStock,
  summarizeFloodExposure,
  summarizeGreenContext,
  summarizeServiceAvailability,
} from './analysisRecipes.js';

const studyRing = [
  [0, 0],
  [0.02, 0],
  [0.02, 0.02],
  [0, 0.02],
  [0, 0],
];
const area = {
  areaKm2: 5,
  feature: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [studyRing] } },
};
const polygon = (coordinates, properties = {}) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Polygon', coordinates: [coordinates] },
});

describe('combined urban analysis inputs', () => {
  it('separates measured and inferred building heights', () => {
    const buildings = [
      polygon(
        [
          [0.001, 0.001],
          [0.002, 0.001],
          [0.002, 0.002],
          [0.001, 0.002],
          [0.001, 0.001],
        ],
        { building: 'residential', height: '12 m' },
      ),
      polygon(
        [
          [0.003, 0.001],
          [0.004, 0.001],
          [0.004, 0.002],
          [0.003, 0.002],
          [0.003, 0.001],
        ],
        { building: 'commercial', 'building:levels': '2' },
      ),
    ];
    const result = summarizeBuildingStock(buildings, area);
    expect(result).toMatchObject({
      buildingCount: 2,
      measuredHeightCount: 1,
      inferredHeightCount: 1,
      meanHeightM: 9,
      yearTaggedCount: 0,
    });
  });
  it('summarizes mapped green area and trees', () => {
    const features = [
      polygon(
        [
          [0, 0],
          [0.01, 0],
          [0.01, 0.02],
          [0, 0.02],
          [0, 0],
        ],
        { leisure: 'park' },
      ),
      { type: 'Feature', properties: { natural: 'tree' }, geometry: { type: 'Point', coordinates: [0.005, 0.005] } },
    ];
    const result = summarizeGreenContext(features, area);
    expect(result.treeCount).toBe(1);
    expect(result.greenAreaPercent).toBeGreaterThan(45);
    expect(result.greenAreaPercent).toBeLessThan(55);
  });
  it('overlays imported flood extents with buildings and area-share population estimates', () => {
    const flood = polygon(
      [
        [0, 0],
        [0.01, 0],
        [0.01, 0.02],
        [0, 0.02],
        [0, 0],
      ],
      { event: 'historic' },
    );
    const buildings = [
      polygon(
        [
          [0.001, 0.001],
          [0.002, 0.001],
          [0.002, 0.002],
          [0.001, 0.002],
          [0.001, 0.001],
        ],
        { building: 'yes' },
      ),
      polygon(
        [
          [0.015, 0.01],
          [0.016, 0.01],
          [0.016, 0.011],
          [0.015, 0.011],
          [0.015, 0.01],
        ],
        { building: 'yes' },
      ),
    ];
    const result = summarizeFloodExposure([flood], buildings, area, 1000);
    expect(result.affectedBuildingCount).toBe(1);
    expect(result.populationAreaShareEstimate).toBeCloseTo(495, 0);
  });
  it('compares mapped services with modeled age cohorts', () => {
    const facilities = [
      { properties: { amenity: 'hospital' } },
      { properties: { amenity: 'school' } },
      { properties: { leisure: 'park' } },
    ];
    const transit = [{ properties: { kind: 'stop' } }, { properties: { kind: 'stop' } }];
    expect(
      summarizeServiceAvailability(facilities, transit, { totalPopulation: 1000, olderShare: 10, youthShare: 20 }),
    ).toMatchObject({
      health: 1,
      education: 1,
      green: 1,
      transitStops: 2,
      olderPopulation: 100,
      youthPopulation: 200,
      healthFacilitiesPer10000: 10,
    });
  });
});
