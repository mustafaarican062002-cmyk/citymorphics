import { describe, expect, it } from 'vitest';
import { areaCenter } from './geo.js';

describe('areaCenter', () => {
  it('averages a closed ring without counting the closing point twice', () => {
    const square = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
          [0, 0],
        ],
      ],
    };
    expect(areaCenter({ geometry: square })).toEqual({ longitude: 1, latitude: 1 });
  });
  it('uses every outer ring of a MultiPolygon', () => {
    const multi = {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [0, 0],
            [2, 0],
            [2, 2],
            [0, 0],
          ],
        ],
        [
          [
            [10, 0],
            [12, 0],
            [12, 2],
            [10, 0],
          ],
        ],
      ],
    };
    expect(areaCenter(multi).longitude).toBeCloseTo(6.33, 2);
  });
  it('rejects a missing geometry', () => {
    expect(() => areaCenter(null)).toThrow();
  });
});
