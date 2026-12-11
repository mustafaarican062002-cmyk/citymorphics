import { describe, expect, it } from 'vitest';
import { asBuildingFeature } from './microsoftBuildings.js';

describe('Microsoft building footprint adapter', () => {
  it('marks dataset footprints as buildings while preserving source properties', () => {
    const feature = asBuildingFeature({
      type: 'Feature',
      properties: { confidence: 0.87 },
      geometry: { type: 'Polygon', coordinates: [] },
    });
    expect(feature.properties).toMatchObject({
      building: 'yes',
      building_source: 'Microsoft Global ML Building Footprints',
      confidence: 0.87,
    });
  });
});
