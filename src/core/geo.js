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
