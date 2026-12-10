// Tried in order; public Overpass servers are often at capacity, so keep more than one fallback.
export const OVERPASS_ENDPOINTS = ['/overpass', '/overpass-alt', '/overpass-kumi'];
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
    (properties.amenity ||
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

export async function fetchAreaContext(feature, { includeBuildings = false } = {}) {
  const bounds = boundsOf(feature);
  const areaKm2 = Number(feature?.properties?.areaKm2);
  if (Number.isFinite(areaKm2) && areaKm2 > MAX_OSM_AREA_KM2) {
    throw new Error(`OpenStreetMap queries are limited to ${MAX_OSM_AREA_KM2} km². Select a smaller study area.`);
  }
  const bbox = `${bounds.south},${bounds.west},${bounds.north},${bounds.east}`;
  const buildingQuery = includeBuildings ? `way["building"](${bbox});` : '';
  const query = `[out:json][timeout:35];(${buildingQuery}way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|footway|path|cycleway|service)$"](${bbox});node["amenity"~"^(school|university|college|hospital|clinic|doctors|pharmacy|library|community_centre|marketplace|place_of_worship)$"](${bbox});way["amenity"~"^(school|university|college|hospital|clinic|doctors|pharmacy|library|community_centre|marketplace|place_of_worship)$"](${bbox});node["leisure"~"^(park|garden|playground|sports_centre)$"](${bbox});way["leisure"~"^(park|garden|playground|sports_centre)$"](${bbox});node["natural"="tree"](${bbox});way["natural"~"^(wood|scrub|tree_row)$"](${bbox});way["landuse"~"^(forest|grass|allotments)$"](${bbox}););out body geom 12000;`;
  let lastError;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) {
        throw await overpassError(response, 'OpenStreetMap query');
      }
      const payload = await response.json();
      const features = (payload.elements || []).map(toFeature).filter(Boolean);
      if (!features.length) throw new Error('No OSM roads or services found in this area.');
      return {
        type: 'FeatureCollection',
        features,
        metadata: { source: 'OpenStreetMap', timestamp: payload.osm3s?.timestamp_osm_base || null },
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Could not reach the OpenStreetMap service.');
}

export async function fetchBuildingsForArea(feature) {
  const data = await fetchAreaContext(feature, { includeBuildings: true });
  const features = data.features.filter((feature) => feature.properties?.building);
  return { ...data, features };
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
  let lastError;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(45000),
      });
      if (!response.ok) {
        throw await overpassError(response, 'OpenStreetMap power query');
      }
      const payload = await response.json();
      const features = (payload.elements || []).map(toFeature).filter(Boolean);
      if (!features.length)
        throw new Error('No renewable plants or power lines are mapped in this area. OSM data may be incomplete.');
      return {
        type: 'FeatureCollection',
        features,
        metadata: { source: 'OpenStreetMap', timestamp: payload.osm3s?.timestamp_osm_base || null },
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Could not reach the OpenStreetMap service.');
}
