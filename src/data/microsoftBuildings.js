const INDEX_URL = '/microsoft-data/$web/2026-11-12/dataset-links.csv';

function parseCsvLine(line) {
  const cells = [];
  let cell = '',
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && quoted && line[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (c === '"') {
      quoted = !quoted;
    } else if (c === ',' && !quoted) {
      cells.push(cell);
      cell = '';
    } else {
      cell += c;
    }
  }
  cells.push(cell);
  return cells;
}

function tileXY(lon, lat, z = 9) {
  const n = 2 ** z;
  const x = Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
  const rad = (Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180;
  const y = Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)));
  return { x, y };
}

function quadkey(x, y, z = 9) {
  let key = '';
  for (let i = z; i > 0; i--) {
    let digit = 0;
    const mask = 1 << (i - 1);
    if ((x & mask) !== 0) digit++;
    if ((y & mask) !== 0) digit += 2;
    key += digit;
  }
  return key;
}

function coordinatePairs(value, out = []) {
  if (!Array.isArray(value)) return out;
  if (typeof value[0] === 'number' && typeof value[1] === 'number') {
    out.push(value);
    return out;
  }
  for (const child of value) coordinatePairs(child, out);
  return out;
}

export function asBuildingFeature(feature) {
  return {
    ...feature,
    properties: {
      ...(feature.properties || {}),
      building: 'yes',
      building_source: 'Microsoft Global ML Building Footprints',
    },
  };
}

function intersectsArea(feature, ring) {
  const [minLon, maxLon] = [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0]))];
  const [minLat, maxLat] = [Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];
  const coords = coordinatePairs(feature.geometry?.coordinates);
  return coords.some((p) => p[0] >= minLon && p[0] <= maxLon && p[1] >= minLat && p[1] <= maxLat);
}

function microsoftUrls(raw) {
  const url = new URL(raw);
  const routes = {
    'bfppub.blob.core.windows.net': '/microsoft-data',
    'bfppub.z5.web.core.windows.net': '/microsoft-data-bfppub-z5',
    'minedbuildings.z5.web.core.windows.net': '/microsoft-data-legacy',
    'minedbuildings.blob.core.windows.net': '/microsoft-data-archive',
  };
  const prefix = routes[url.hostname];
  if (!prefix) throw new Error(`The Microsoft catalog points to an unsupported download host (${url.hostname}).`);
  const pathname =
    url.hostname === 'bfppub.z5.web.core.windows.net' ? url.pathname.replace(/^\/\$web(?=\/)/, '') : url.pathname;
  const urls = [`${prefix}${pathname}${url.search}`];
  if (url.hostname === 'bfppub.z5.web.core.windows.net') urls.push(`/microsoft-data/$web${pathname}${url.search}`);
  return urls;
}

async function getGeoJsonl(url) {
  let response;
  for (const localUrl of microsoftUrls(url)) {
    response = await fetch(localUrl, { signal: AbortSignal.timeout(45000) });
    if (response.ok) break;
    if (response.status !== 400) break;
  }
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 360);
    throw new Error(`Could not download the building file (${response.status})${detail ? `: ${detail}` : ''}.`);
  }
  let bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    // globalThis, not window: this module also runs inside a Web Worker.
    if (!('DecompressionStream' in globalThis)) throw new Error('This browser cannot decompress gzip files.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return new TextDecoder()
    .decode(bytes)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((f) => f.type === 'Feature' && f.geometry);
}

export async function fetchMicrosoftBuildings(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!ring?.length) throw new Error('Select a study area first.');
  if (ring.length > 21) throw new Error('The study area can have at most 20 corners.');
  const indexResponse = await fetch(INDEX_URL, { signal: AbortSignal.timeout(45000) });
  if (!indexResponse.ok) throw new Error(`Could not open the Microsoft data catalog (${indexResponse.status}).`);
  const rows = (await indexResponse.text()).trim().split(/\r?\n/);
  const headers = parseCsvLine(rows.shift()).map((h) => h.trim().toLowerCase());
  const locationIndex = headers.indexOf('location');
  const quadIndex = headers.indexOf('quadkey');
  const urlIndex = headers.indexOf('url');
  if ([locationIndex, quadIndex, urlIndex].some((i) => i < 0))
    throw new Error('The Microsoft data catalog format has changed.');
  const links = rows
    .map(parseCsvLine)
    .map((c) => ({ location: c[locationIndex], quadkey: c[quadIndex], url: c[urlIndex] }));
  const lons = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  const nw = tileXY(Math.min(...lons), Math.max(...lats));
  const se = tileXY(Math.max(...lons), Math.min(...lats));
  const wanted = new Set();
  for (let x = nw.x; x <= se.x; x++) {
    for (let y = nw.y; y <= se.y; y++) wanted.add(quadkey(x, y));
  }
  const matching = links.filter((r) => r.location?.toLowerCase() === 'turkey' && wanted.has(r.quadkey));
  if (!matching.length) throw new Error('This study area does not match any tile covered by Microsoft building data.');
  if (matching.length > 4) throw new Error('This area spans more than 4 data tiles. Shrink it to 25 km² or less.');
  const features = [];
  for (let i = 0; i < matching.length; i += 3) {
    const batch = await Promise.all(matching.slice(i, i + 3).map((r) => getGeoJsonl(r.url)));
    // A z9 tile holds hundreds of thousands of buildings: keep only the area's, and never spread them into push() (stack overflow).
    for (const tile of batch) for (const f of tile) if (intersectsArea(f, ring)) features.push(asBuildingFeature(f));
  }
  return {
    type: 'FeatureCollection',
    features,
    metadata: { source: 'Microsoft Global ML Building Footprints', tiles: matching.length },
  };
}
