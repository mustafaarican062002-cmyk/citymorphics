// Public Overpass servers are often at capacity, so keep fallbacks. In Dec 2026 the VK mirror answered 504
// to every query, overpass-api.de swung between 502 and 40 s replies, and Kumi sometimes hung for 60 s.
export const OVERPASS_ENDPOINTS = ['/overpass-kumi', '/overpass-coffee', '/overpass-alt', '/overpass'];
let preferredEndpoint = 0; // the endpoint that answered last is tried first next time
const MAX_OSM_AREA_KM2 = 5;

function boundsOf(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) throw new Error('Select a valid study area first.');
  const lons = ring.map((point) => point[0]);
  const lats = ring.map((point) => point[1]);
  return { south: Math.min(...lats), west: Math.min(...lons), north: Math.max(...lats), east: Math.max(...lons) };
}

function toFeature(element) {
  const properties = { ...(element.tags || {}), osm_id: element.id, source: 'OpenStreetMap' };
  if (element.type === 'node' && Number.isFinite(element.lat) && Number.isFinite(element.lon)) {
    return {
      type: 'Feature',
      id: `osm-node-${element.id}`,
      properties,
      geometry: { type: 'Point', coordinates: [element.lon, element.lat] },
    };
  }
  if (!Array.isArray(element.geometry) || element.geometry.length < 2) return null;
  const coordinates = element.geometry.map((point) => [point.lon, point.lat]);
  const first = coordinates[0],
    last = coordinates.at(-1);
  const closed = coordinates.length >= 4 && first[0] === last[0] && first[1] === last[1];
  const isArea =
    closed &&
    ((properties.building && properties.building !== 'no') ||
      properties.amenity ||
      properties.leisure ||
      properties.landuse ||
      properties.natural ||
      properties.power === 'plant' ||
      properties.power === 'substation');
  return {
    type: 'Feature',
    id: `osm-way-${element.id}`,
    properties,
    geometry: isArea ? { type: 'Polygon', coordinates: [coordinates] } : { type: 'LineString', coordinates },
  };
}

/** A readable error for a failed Overpass response: busy/timeout statuses get a retry hint, HTML pages are stripped. */
export async function overpassError(response, what = 'OpenStreetMap query') {
  if ([429, 502, 503, 504].includes(response.status))
    return new Error(
      `The OpenStreetMap query service is busy or timed out (${response.status}). Try again in a minute.`,
    );
  const detail = (await response.text().catch(() => ''))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return new Error(`${what} failed (${response.status})${detail ? `: ${detail}` : '.'}`);
}

/** POSTs an Overpass QL query, trying each endpoint until one answers; returns the parsed JSON payload. */
export async function overpassQuery(query, { what = 'OpenStreetMap query', timeoutMs = 45000 } = {}) {
  let lastError;
  for (let step = 0; step < OVERPASS_ENDPOINTS.length; step++) {
    const index = (preferredEndpoint + step) % OVERPASS_ENDPOINTS.length;
    try {
      const response = await fetch(OVERPASS_ENDPOINTS[index], {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw await overpassError(response, what);
      // Some mirrors answer 200 with an HTML error page when their database is down.
      const payload = await response.json().catch(() => {
        throw new Error('The OpenStreetMap query service returned an error page. Try again in a minute.');
      });
      preferredEndpoint = index;
      return payload;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Could not reach the OpenStreetMap service.');
}

export async function fetchAreaContext(feature, { includeBuildings = false } = {}) {
  const bounds = boundsOf(feature);
  const areaKm2 = Number(feature?.properties?.areaKm2);
  if (Number.isFinite(areaKm2) && areaKm2 > MAX_OSM_AREA_KM2) {
    throw new Error(`OpenStreetMap queries are limited to ${MAX_OSM_AREA_KM2} km². Select a smaller study area.`);
  }
  const bbox = `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
  const buildingQuery = includeBuildings ? `way["building"](${bbox});` : '';
  const query = `[out:json][timeout:35];(${buildingQuery}way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|footway|path|cycleway|service)$"](${bbox});node["amenity"~"^(school|university|college|hospital|clinic|doctors|pharmacy|library|community_centre|marketplace|place_of_worship)$"](${bbox});way["amenity"~"^(school|university|college|hospital|clinic|doctors|pharmacy|library|community_centre|marketplace|place_of_worship)$"](${bbox});node["leisure"~"^(park|garden|playground|sports_centre)$"](${bbox});way["leisure"~"^(park|garden|playground|sports_centre)$"](${bbox});node["natural"="tree"](${bbox});way["natural"~"^(wood|scrub|tree_row)$"](${bbox});way["landuse"~"^(forest|grass|allotments)$"](${bbox}););out body geom 12000;`;
  const payload = await overpassQuery(query, { what: 'OpenStreetMap query' });
  const features = (payload.elements || []).map(toFeature).filter(Boolean);
  if (!features.length) throw new Error('No OSM roads or services found in this area.');
  return {
    type: 'FeatureCollection',
    features,
    metadata: { source: 'OpenStreetMap', timestamp: payload.osm3s?.timestamp_osm_base || null },
  };
}

export async function fetchRenewableInfrastructure(feature) {
  const bounds = boundsOf(feature);
  const areaKm2 = Number(feature?.properties?.areaKm2);
  if (Number.isFinite(areaKm2) && areaKm2 > MAX_OSM_AREA_KM2) {
    throw new Error(
      `The OpenStreetMap power-infrastructure query is limited to ${MAX_OSM_AREA_KM2} km². Choose a smaller study area.`,
    );
  }
  const bbox = `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
  const query = `[out:json][timeout:35];(node["power"~"^(plant|generator|substation)$"](${bbox});way["power"~"^(plant|generator|substation|line|minor_line|cable)$"](${bbox});node["generator:source"~"^(solar|wind|hydro|biomass|biogas|geothermal|tidal|wave)$"](${bbox});way["generator:source"~"^(solar|wind|hydro|biomass|biogas|geothermal|tidal|wave)$"](${bbox}););out body geom 12000;`;
  const payload = await overpassQuery(query, { what: 'OpenStreetMap power query' });
  const features = (payload.elements || []).map(toFeature).filter(Boolean);
  if (!features.length)
    throw new Error('No renewable plants or power lines are mapped in this area. OSM data may be incomplete.');
  return {
    type: 'FeatureCollection',
    features,
    metadata: { source: 'OpenStreetMap', timestamp: payload.osm3s?.timestamp_osm_base || null },
  };
}
