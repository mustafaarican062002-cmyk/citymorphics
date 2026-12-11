import { featureCollection } from '../core/geo.js';

export async function readVectorFile(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
    const data = JSON.parse(await file.text());
    if (data.type === 'Feature') return featureCollection([data]);
    if (data.type === 'FeatureCollection') return data;
    throw new Error('GeoJSON must be a Feature or a FeatureCollection.');
  }
  if (lower.endsWith('.gpkg')) {
    const { GeoPackageAPI } = await import('@ngageoint/geopackage'); // ~1.5 MB with sql.js: load only for .gpkg files
    const gpkg = await GeoPackageAPI.open(file);
    const names = gpkg.getFeatureTables();
    if (!names.length) throw new Error('No vector layer found in the GeoPackage.');
    const features = names.flatMap((name) => gpkg.queryForAllFeatures(name).map((f) => f.toGeoJSON()));
    return { data: featureCollection(features), tables: names };
  }
  throw new Error('Only .geojson, .json and .gpkg files are supported.');
}
