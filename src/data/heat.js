const WEATHER_API='/open-meteo-weather';

function centerOf(feature) {
  const geometry=feature?.geometry||feature;
  const rings=geometry?.type==='Polygon'?[geometry.coordinates?.[0]]:geometry?.type==='MultiPolygon'?geometry.coordinates.map(polygon=>polygon[0]):[];
  const points=rings.flatMap(ring=>ring||[]).filter(point=>Array.isArray(point)&&Number.isFinite(point[0])&&Number.isFinite(point[1]));
  if(!points.length)throw new Error('Hava durumu için çalışma alanı merkezi belirlenemedi.');
  const [longitude,latitude]=points.reduce((sum,p)=>[sum[0]+p[0],sum[1]+p[1]],[0,0]).map(value=>value/points.length);
  return {longitude,latitude};
}

export async function fetchHeatConditions(feature) {
  const {longitude,latitude}=centerOf(feature);
  const params=new URLSearchParams({latitude:latitude.toFixed(5),longitude:longitude.toFixed(5),current:'temperature_2m,relative_humidity_2m,apparent_temperature',timezone:'auto'});
  const response=await fetch(`${WEATHER_API}?${params}`,{signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw new Error(`Open-Meteo hava servisi yanıt vermedi (${response.status}).`);
  const payload=await response.json(),current=payload.current;
  if(!current||!Number.isFinite(Number(current.temperature_2m)))throw new Error('Bu merkez konumu için güncel sıcaklık tahmini bulunamadı.');
  return {temperatureC:Number(current.temperature_2m),apparentTemperatureC:Number(current.apparent_temperature),relativeHumidity:Number(current.relative_humidity_2m),time:current.time,timezone:payload.timezone,coordinates:[longitude,latitude],source:'Open-Meteo · current model estimate'};
}
