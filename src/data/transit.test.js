import { describe, expect, it } from 'vitest';
import { buildTransitQueries, buildTransitRouteQuery, transitElementsToFeatures } from './transit.js';

describe('OpenStreetMap transit data', () => {
  it('builds a bounded query for stops and mapped transit route relations', () => {
    const queries = buildTransitQueries({ south: 39.9, west: 32.8, north: 39.92, east: 32.83 });
    expect(queries.stops).toContain('node["highway"="bus_stop"](39.9,32.8,39.92,32.83)');
    expect(queries.stops).toContain('out body geom 4000');
    expect(queries.bbox).toBe('39.9,32.8,39.92,32.83');
  });

  it('queries route relations through only the stops found in the area', () => {
    const bounds = { south: 39.9, west: 32.8, north: 39.92, east: 32.83 };
    const query = buildTransitRouteQuery(bounds, [
      { type: 'node', id: 123 },
      { type: 'way', id: 456 },
    ]);
    expect(query).toContain('node(id:123)->.stopNodes;');
    expect(query).toContain('way(id:456)->.stopWays;');
    expect(query).toContain('rel(bn.stopNodes)["type"="route"]');
    expect(query).toContain('rel(bw.stopWays)["type"="route"]');
    expect(query).toContain('out geom(39.9,32.8,39.92,32.83) 500');
    expect(buildTransitRouteQuery(bounds, [])).toBe('');
  });

  it('converts stop nodes and route relation member geometries into map features', () => {
    const features = transitElementsToFeatures([
      { type: 'node', id: 1, lat: 39.91, lon: 32.85, tags: { highway: 'bus_stop', name: 'Kızılay' } },
      {
        type: 'relation',
        id: 77,
        tags: { type: 'route', route: 'bus', ref: '413', name: 'Kızılay – ODTÜ' },
        members: [
          {
            type: 'way',
            ref: 88,
            role: '',
            geometry: [
              { lat: 39.91, lon: 32.85 },
              { lat: 39.9, lon: 32.84 },
            ],
          },
        ],
      },
    ]);
    expect(features).toHaveLength(2);
    expect(features[0]).toMatchObject({
      geometry: { type: 'Point', coordinates: [32.85, 39.91] },
      properties: { kind: 'stop', name: 'Kızılay' },
    });
    expect(features[1]).toMatchObject({
      geometry: {
        type: 'LineString',
        coordinates: [
          [32.85, 39.91],
          [32.84, 39.9],
        ],
      },
      properties: { kind: 'route', route: 'bus', ref: '413' },
    });
  });

  it('ignores non-transit relations and malformed members', () => {
    const features = transitElementsToFeatures([
      {
        type: 'relation',
        id: 1,
        tags: { type: 'route', route: 'road' },
        members: [
          {
            type: 'way',
            ref: 1,
            geometry: [
              { lat: 1, lon: 1 },
              { lat: 2, lon: 2 },
            ],
          },
        ],
      },
      {
        type: 'relation',
        id: 2,
        tags: { type: 'route', route: 'bus' },
        members: [
          { type: 'node', ref: 3 },
          { type: 'way', ref: 4, geometry: [{ lat: 1, lon: 1 }] },
        ],
      },
    ]);
    expect(features).toEqual([]);
  });
});
