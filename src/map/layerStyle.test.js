import { describe, expect, it } from 'vitest';
import { decorate, decorationKey, layerColor, layerOpacity } from './layerStyle.js';

const square = {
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

describe('layer style', () => {
  it('copies style into plain properties and keeps the original index', () => {
    const layer = {
      kind: 'result',
      data: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: null, properties: {} },
          { type: 'Feature', geometry: square, properties: { building: 'yes' } },
        ],
      },
    };
    const out = decorate(layer);
    expect(out.features).toHaveLength(1); // features without geometry cannot be drawn
    expect(out.features[0].properties).toMatchObject({ _i: 1, _c: '#2f897f', _f: '#79c1ad', _fo: 0.62, _w: 1.5 });
  });

  it("shows the colour the map draws, and the user's colour once picked", () => {
    expect(layerColor({ kind: 'user' })).toBe('#294e70');
    expect(layerColor({ kind: 'platform', theme: 'transit' })).toBe('#2f897f');
    expect(layerColor({ kind: 'user', style: { color: '#123456' } })).toBe('#123456');
    expect(layerOpacity({ remoteLayer: {} })).toBe(0.92);
    expect(layerOpacity({ style: { opacity: 40 } })).toBe(0.4);
  });

  it('redraws terrain only when its view or palette changes', () => {
    const dem = { theme: 'dem-grid', style: { demView: 'slope' } };
    expect(decorationKey(dem)).toBe('slope/terrain');
    expect(decorationKey({ ...dem, style: { ...dem.style, opacity: 50 } })).toBe('slope/terrain');
    expect(decorationKey({ kind: 'user' })).toBe('');
  });
});
