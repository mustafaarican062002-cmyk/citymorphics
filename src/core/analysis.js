export function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    const intersects = yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function geometryIntersectsArea(geometry, areaRings) {
  if (!geometry) return false;
  if (!Array.isArray(areaRings)) areaRings = areaRings?.feature?.geometry?.coordinates;
  if (!Array.isArray(areaRings)) return false;
  const coords = geometry.coordinates;
  const points =
    geometry.type === 'Point'
      ? [coords]
      : geometry.type === 'MultiPoint'
        ? coords
        : geometry.type === 'LineString'
          ? coords
          : geometry.type === 'MultiLineString'
            ? coords.flat()
            : geometry.type === 'Polygon'
              ? coords.flat()
              : geometry.type === 'MultiPolygon'
                ? coords.flat(2)
                : [];
  const isPair = (p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number';
  if (points.some((p) => isPair(p) && areaRings.some((r) => pointInRing(p, r)))) return true;
  const ringEdges = (r) => r.slice(0, -1).map((p, i) => [p, r[i + 1]]);
  const edges =
    geometry.type === 'Polygon'
      ? coords.flatMap(ringEdges)
      : geometry.type === 'MultiPolygon'
        ? coords.flat(1).flatMap(ringEdges)
        : [];
  const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const crosses = (a, b, c, d) => orient(a, b, c) * orient(a, b, d) <= 0 && orient(c, d, a) * orient(c, d, b) <= 0;
  return edges.some(([a, b]) => areaRings.some((r) => r.slice(0, -1).some((c, i) => crosses(a, b, c, r[i + 1]))));
}

export function countBuildings(features, area) {
  const buildingFeatures = features.filter((f) => {
    const p = f.properties || {};
    return p.building !== undefined && p.building !== null && p.building !== 'no';
  });
  const count = area
    ? buildingFeatures.filter((f) => geometryIntersectsArea(f.geometry, area)).length
    : buildingFeatures.length;
  return { count, densityKm2: area?.areaKm2 ? count / area.areaKm2 : null };
}
