export function polygonAreaKm2(ring) {
  const radius = 6371008.8;
  const pts = ring.map(([lon, lat]) => [(lon * Math.PI) / 180, (lat * Math.PI) / 180]);
  let sum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    sum += (pts[i + 1][0] - pts[i][0]) * (2 + Math.sin(pts[i][1]) + Math.sin(pts[i + 1][1]));
  }
  return Math.abs((sum * radius * radius) / 2) / 1e6;
}

export function featureCollection(features) {
  return { type: 'FeatureCollection', features };
}

/** Mean of the outer-ring vertices of a Polygon/MultiPolygon (feature or geometry), each ring without its closing point. */
export function areaCenter(feature) {
  const geometry = feature?.geometry || feature;
  const polygons =
    geometry?.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry?.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  const points = polygons.flatMap((polygon) => {
    const ring = (polygon?.[0] || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    const closed = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
    return closed ? ring.slice(0, -1) : ring;
  });
  if (!points.length) throw new Error('Choose a valid polygon study area first.');
  const [longitude, latitude] = points
    .reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1]], [0, 0])
    .map((total) => total / points.length);
  return { longitude, latitude };
}
