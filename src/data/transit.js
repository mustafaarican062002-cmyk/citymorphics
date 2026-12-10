const TRANSIT_ENDPOINTS = ['/overpass', '/overpass-alt'];
const MAX_TRANSIT_AREA_KM2 = 5;
const ROUTE_TYPES = new Set(['bus', 'tram', 'trolleybus', 'subway', 'train', 'light_rail']);

function boundsOf(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) throw new Error('Select a valid study area first.');
  const longitudes = ring.map((point) => point[0]);
  const latitudes = ring.map((point) => point[1]);
  return {
    south: Math.min(...latitudes),
    west: Math.min(...longitudes),
    north: Math.max(...latitudes),
    east: Math.max(...longitudes),
  };
}

export function buildTransitQueries(bounds) {
  const bbox = `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
  return {
    stops: `[out:json][timeout:20];(node["highway"="bus_stop"](${bbox});node["public_transport"~"^(platform|stop_position)$"](${bbox});node["railway"~"^(tram_stop|station|halt)$"](${bbox});way["public_transport"="platform"](${bbox});way["railway"="platform"](${bbox}););out body geom 4000;`,
    bbox,
  };
}

export function buildTransitRouteQuery(bounds, stopElements = []) {
  const nodeIds = [
    ...new Set(stopElements.filter((item) => item.type === 'node' && Number.isInteger(item.id)).map((item) => item.id)),
  ];
  const wayIds = [
    ...new Set(stopElements.filter((item) => item.type === 'way' && Number.isInteger(item.id)).map((item) => item.id)),
  ];
  const routeFilter = '["type"="route"]["route"~"^(bus|tram|trolleybus|subway|train|light_rail)$"]';
  const queries = [];
  if (nodeIds.length) queries.push(`rel(bn.stopNodes)${routeFilter};`);
  if (wayIds.length) queries.push(`rel(bw.stopWays)${routeFilter};`);
  if (!queries.length) return '';
  const statements = [
    nodeIds.length ? `node(id:${nodeIds.join(',')})->.stopNodes;` : '',
    wayIds.length ? `way(id:${wayIds.join(',')})->.stopWays;` : '',
  ]
    .filter(Boolean)
    .join('');
  return `[out:json][timeout:20];${statements}(${queries.join('')});out geom(${bounds.south},${bounds.west},${bounds.north},${bounds.east}) 500;`;
}

function routeProperties(tags = {}) {
  return {
    name: tags.name || tags.ref || `${tags.route || 'Transit'} route`,
    ref: tags.ref || '',
    route: tags.route || '',
    network: tags.network || '',
    operator: tags.operator || '',
    colour: /^#[0-9a-f]{6}$/i.test(tags.colour || '') ? tags.colour : null,
    source: 'OpenStreetMap',
  };
}

export function transitElementsToFeatures(elements = []) {
  const features = [];
  const routeIds = new Set();
  for (const element of elements) {
    const tags = element.tags || {};
    if (element.type === 'relation' && tags.type === 'route' && ROUTE_TYPES.has(tags.route)) {
      const properties = routeProperties(tags);
      for (const member of element.members || []) {
        if (member.type !== 'way' || !Array.isArray(member.geometry) || member.geometry.length < 2) continue;
        const id = `${element.id}-${member.ref}`;
        if (routeIds.has(id)) continue;
        routeIds.add(id);
        features.push({
          type: 'Feature',
          id: `osm-transit-route-${id}`,
          properties: { ...properties, kind: 'route', relationId: element.id, memberRole: member.role || '' },
          geometry: { type: 'LineString', coordinates: member.geometry.map((point) => [point.lon, point.lat]) },
        });
      }
      continue;
    }
    const isStop =
      (element.type === 'node' &&
        (tags.highway === 'bus_stop' ||
          tags.public_transport === 'platform' ||
          tags.public_transport === 'stop_position' ||
          ['tram_stop', 'station', 'halt'].includes(tags.railway))) ||
      (element.type === 'way' && (tags.public_transport === 'platform' || tags.railway === 'platform'));
    if (!isStop) continue;
    const coordinates =
      element.type === 'node' && Number.isFinite(element.lon) && Number.isFinite(element.lat)
        ? { type: 'Point', coordinates: [element.lon, element.lat] }
        : Array.isArray(element.geometry) && element.geometry.length >= 2
          ? { type: 'LineString', coordinates: element.geometry.map((point) => [point.lon, point.lat]) }
          : null;
    if (!coordinates) continue;
    features.push({
      type: 'Feature',
      id: `osm-transit-stop-${element.type}-${element.id}`,
      properties: {
        name: tags.name || tags.ref || 'Unnamed transit stop',
        ref: tags.ref || '',
        routeRef: tags.route_ref || '',
        network: tags.network || '',
        operator: tags.operator || '',
        kind: 'stop',
        source: 'OpenStreetMap',
      },
      geometry: coordinates,
    });
  }
  return features;
}

export async function fetchTransitData(feature) {
  const bounds = boundsOf(feature);
  const areaKm2 = Number(feature?.properties?.areaKm2);
  if (Number.isFinite(areaKm2) && areaKm2 > MAX_TRANSIT_AREA_KM2) {
    throw new Error(`Transit queries are limited to ${MAX_TRANSIT_AREA_KM2} km². Select a smaller area.`);
  }
  const queries = buildTransitQueries(bounds);
  async function request(query) {
    let lastError;
    for (const endpoint of TRANSIT_ENDPOINTS) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: `data=${encodeURIComponent(query)}`,
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) {
          const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 180);
          throw new Error(
            response.status === 429
              ? 'The Overpass query service is busy (429). Try again in a moment.'
              : `Overpass query failed (${response.status})${detail ? `: ${detail}` : ''}`,
          );
        }
        return await response.json();
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('Could not reach the Overpass service.');
  }

  const stopPayload = await request(queries.stops);
  const stopFeatures = transitElementsToFeatures(stopPayload.elements || []);
  let routeFeatures = [];
  let routeWarning = '';
  let routeTimestamp = null;
  const routeQuery = buildTransitRouteQuery(bounds, stopPayload.elements || []);
  if (routeQuery) {
    try {
      const routePayload = await request(routeQuery);
      if (routePayload.remark) throw new Error(routePayload.remark);
      routeFeatures = transitElementsToFeatures(routePayload.elements || []);
      routeTimestamp = routePayload.osm3s?.timestamp_osm_base || null;
    } catch (error) {
      routeWarning = error.message;
    }
  }
  const features = [...stopFeatures, ...routeFeatures];
  if (!features.length) {
    if (routeWarning) throw new Error(`No stops found, and the route query failed too: ${routeWarning}`);
    throw new Error('No OSM transit stops or routes found in this area.');
  }
  return {
    type: 'FeatureCollection',
    features,
    metadata: {
      source: 'OpenStreetMap via Overpass API',
      timestamp: stopPayload.osm3s?.timestamp_osm_base || routeTimestamp,
      stopCount: stopFeatures.length,
      routeSegmentCount: routeFeatures.length,
      routeWarning,
    },
  };
}
