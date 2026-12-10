import { afterEach, describe, expect, it, vi } from 'vitest';
import { OVERPASS_ENDPOINTS, fetchAreaContext, overpassError, overpassQuery } from './openstreetmap.js';

describe('overpassError', () => {
  it('turns gateway timeouts into a retry hint instead of an HTML page', async () => {
    const error = await overpassError(
      new Response('<html><body><h1>504 Gateway Time-out</h1></body></html>', { status: 504 }),
    );
    expect(error.message).toMatch(/busy or timed out \(504\)/);
    expect(error.message).not.toMatch(/</);
  });
  it('keeps a stripped detail for other failures', async () => {
    const error = await overpassError(
      new Response('<p>runtime error: query too large</p>', { status: 400 }),
      'Overpass query',
    );
    expect(error.message).toBe('Overpass query failed (400): runtime error: query too large');
  });
});

describe('overpassQuery', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('falls back past a failing endpoint and tries the one that answered first next time', async () => {
    const calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        calls.push(url);
        return url === OVERPASS_ENDPOINTS[1]
          ? new Response('{"elements":[]}', { status: 200 })
          : new Response('busy', { status: 504 });
      }),
    );
    await overpassQuery('[out:json];');
    expect(calls).toEqual(OVERPASS_ENDPOINTS.slice(0, 2));
    calls.length = 0;
    await overpassQuery('[out:json];');
    expect(calls).toEqual([OVERPASS_ENDPOINTS[1]]);
  });
});

describe('fetchAreaContext', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('returns closed building ways as polygons so they can be intersected', async () => {
    const ring = [
      { lat: 39.92, lon: 32.85 },
      { lat: 39.92, lon: 32.851 },
      { lat: 39.921, lon: 32.851 },
      { lat: 39.92, lon: 32.85 },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ elements: [{ type: 'way', id: 1, tags: { building: 'yes' }, geometry: ring }] }),
      ),
    );
    const area = {
      type: 'Feature',
      properties: { areaKm2: 1 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.84, 39.91],
            [32.86, 39.91],
            [32.86, 39.93],
            [32.84, 39.91],
          ],
        ],
      },
    };
    const data = await fetchAreaContext(area, { includeBuildings: true });
    expect(data.features[0].geometry.type).toBe('Polygon');
  });
});

describe('overpassQuery errors', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reports a readable error when every server answers 200 with an HTML page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>runtime error: open64</html>', { status: 200 })),
    );
    await expect(overpassQuery('[out:json];')).rejects.toThrow(/returned an error page/);
  });
});
