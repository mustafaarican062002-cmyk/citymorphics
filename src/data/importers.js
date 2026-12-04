import { GeoPackageAPI } from '@ngageoint/geopackage';
import { featureCollection } from '../core/geo.js';
export async function readVectorFile(file){
  const lower=file.name.toLowerCase();
  if(lower.endsWith('.geojson')||lower.endsWith('.json')){const data=JSON.parse(await file.text());if(data.type==='Feature') return featureCollection([data]);if(data.type==='FeatureCollection')return data;throw new Error('GeoJSON, Feature veya FeatureCollection biçiminde olmalı.');}
  if(lower.endsWith('.gpkg')){
    const gpkg=await GeoPackageAPI.open(file);const names=gpkg.getFeatureTables();if(!names.length)throw new Error('GeoPackage içinde vektör katmanı bulunamadı.');
    const features=names.flatMap(name=>gpkg.queryForAllFeatures(name).map(f=>f.toGeoJSON()));return {data:featureCollection(features),tables:names};
  }
  throw new Error('Yalnızca .geojson, .json ve .gpkg dosyaları desteklenir.');
}
