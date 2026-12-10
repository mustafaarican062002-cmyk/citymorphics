import React, { useMemo, useRef, useState } from 'react';
import './OpportunityStudio.css';
import { fetchAreaContext } from './data/openstreetmap.js';
import { fetchTransitData } from './data/transit.js';
import { fetchWorldPopProfile, fetchWorldPopTrend } from './data/worldpop.js';
import { fetchHeatConditions } from './data/heat.js';
import {
  summarizeBuildingStock,
  summarizeFloodExposure,
  summarizeGreenContext,
  summarizeServiceAvailability,
} from './data/analysisRecipes.js';
import { calculateBuildingCoverage } from './core/coverage.js';
import { geometryIntersectsArea } from './core/analysis.js';

const CURRENT = [
  ['01', 'Building form', 'Footprint count, density and clipped coverage', 'Building layer + study boundary'],
  ['02', 'Population profile', 'Population density, age groups and age pyramid', 'WorldPop Global2 · 100 m'],
  ['03', 'Neighborhood context', 'Official population by Ankara neighborhood', 'TÜİK totals + available boundaries'],
  ['04', 'Terrain conditions', 'Elevation, slope, aspect and hillshade', 'Copernicus DEM GLO-90 samples'],
  ['05', 'Environmental context', 'Air quality estimate and impervious surface', 'CAMS model / Copernicus WMS'],
];
const RECIPES = [
  {
    id: 'heat',
    tag: 'A',
    title: 'Heat & shade screening',
    needs: 'WorldPop · current weather · mapped trees and green areas',
    summary: 'Current air-temperature context, mapped greenery and population indicators.',
    button: 'Run heat screening',
  },
  {
    id: 'flood',
    tag: 'B',
    title: 'Historical flood exposure',
    needs: 'Flood extent polygons · building footprints · WorldPop',
    summary:
      'Intersect imported observed flood polygons with buildings; estimate exposed population by affected area share.',
    button: 'Calculate exposure',
  },
  {
    id: 'stock',
    tag: 'C',
    title: 'Building stock & 3D form',
    needs: 'Building footprints · measured height or building levels',
    summary: 'Count buildings, summarize available heights and estimate built volume where inputs support it.',
    button: 'Analyze building stock',
  },
  {
    id: 'trend',
    tag: 'D',
    title: 'Population & urban change context',
    needs: 'WorldPop population · 2015, 2020 and 2025',
    summary: 'Compare modeled population totals across years; current building count is shown as a separate snapshot.',
    button: 'Calculate population trend',
  },
  {
    id: 'services',
    tag: 'E',
    title: 'Service availability & equity',
    needs: 'WorldPop age profile · OSM facilities · transit stops',
    summary: 'Compare mapped health, education and transit supply with estimated age groups and population.',
    button: 'Analyze local services',
  },
];
const SES_SOURCE = 'https://data.tuik.gov.tr/';
const fmt = (value, digits = 0) =>
  Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US', { maximumFractionDigits: digits }) : '—';
const areaFeature = (area) =>
  area?.feature ? { ...area.feature, properties: { ...area.feature.properties, areaKm2: area.areaKm2 } } : null;
const isPolygon = (feature) => ['Polygon', 'MultiPolygon'].includes(feature?.geometry?.type);

function parseDelimited(text) {
  const sample = text.split(/\r?\n/).filter(Boolean).slice(0, 5).join('\n');
  const delimiter = [';', '\t', ','].sort((a, b) => sample.split(b).length - sample.split(a).length)[0];
  const rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one data row.');
  return rows;
}
function normalizeHeader(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9+]/g, '');
}
function numberValue(value) {
  if (value == null || String(value).trim() === '') return null;
  let text = String(value).trim().replace(/[%\s]/g, '');
  if (text.includes(',') && text.includes('.')) text = text.replace(/\./g, '').replace(',', '.');
  else if (text.includes(',')) text = text.replace(',', '.');
  const result = Number(text);
  return Number.isFinite(result) ? result : null;
}
function parseSesCsv(text) {
  const [headers, ...rows] = parseDelimited(text),
    normalized = headers.map(normalizeHeader);
  const districtIndex = normalized.findIndex(
    (header) =>
      (header.includes('ilce') || header === 'district') && !header.includes('kod') && !header.includes('code'),
  );
  const provinceIndex = normalized.findIndex((header) => header === 'il' || header === 'province');
  const scoreIndex = normalized.findIndex(
    (header) => header.includes('puan') || header.includes('skor') || header === 'score',
  );
  const levelIndex = normalized.findIndex(
    (header) =>
      header.includes('sinif') || header.includes('seviye') || header.includes('kategori') || header === 'class',
  );
  const classIndexes = headers
    .map((header, index) => ({ header: String(header).trim(), index, key: normalizeHeader(header) }))
    .filter((item) => /^(?:a\+?|b|c1|c2|d|e)(?=$|ses|sinif|seviye|duzey|oran|hane|%)/.test(item.key));
  if (districtIndex < 0) throw new Error('No district column found. The CSV header needs “İlçe” or “District”.');
  const parsed = rows
    .map((cells) => {
      const district = cells[districtIndex] || '',
        province = provinceIndex >= 0 ? cells[provinceIndex] || '' : '';
      if (!district) return null;
      const shares = Object.fromEntries(classIndexes.map((item) => [item.header, numberValue(cells[item.index])]));
      const topClass =
        Object.entries(shares)
          .filter(([, value]) => value != null)
          .sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      return {
        district,
        province,
        score: scoreIndex >= 0 ? numberValue(cells[scoreIndex]) : null,
        level: levelIndex >= 0 ? cells[levelIndex] || '' : '',
        shares,
        topClass,
      };
    })
    .filter(Boolean);
  if (!parsed.length) throw new Error('The CSV has no usable district rows.');
  return parsed;
}

function Output({ recipe, result }) {
  if (!result) return null;
  if (recipe === 'heat')
    return (
      <div className="recipe-result">
        <div>
          <small>AREA CENTRE · {result.weather.time || 'CURRENT MODEL'}</small>
          <strong>
            {fmt(result.weather.temperatureC, 1)}°C <i>feels {fmt(result.weather.apparentTemperatureC, 1)}°C</i>
          </strong>
        </div>
        <div>
          <small>WORLDPOP ESTIMATE · {result.population.year}</small>
          <strong>{fmt(result.population.totalPopulation)} people</strong>
        </div>
        <div>
          <small>GREEN MAPPING · OSM</small>
          <strong>
            {fmt(result.green.treeCount)} trees · {fmt(result.green.greenAreaPercent, 1)}% mapped green area
          </strong>
        </div>
        <p>
          Screening proxy only: centre-point weather and mapped green features. Not a thermal satellite or street-shade
          measurement; OSM completeness varies.
        </p>
      </div>
    );
  if (recipe === 'flood')
    return (
      <div className="recipe-result">
        <div>
          <small>FLOOD AREA INSIDE STUDY BOUNDARY</small>
          <strong>
            {fmt(result.flood.floodAreaKm2, 3)} km² <i>· {fmt(result.flood.areaSharePercent, 1)}%</i>
          </strong>
        </div>
        <div>
          <small>INTERSECTING BUILDING FOOTPRINTS</small>
          <strong>{fmt(result.flood.affectedBuildingCount)}</strong>
        </div>
        <div>
          <small>AREA-SHARE POPULATION ESTIMATE</small>
          <strong>{fmt(result.flood.populationAreaShareEstimate)}</strong>
        </div>
        <p>
          {result.layerName} · {result.flood.method} Historical extent is not a forecast or future flood-risk model.
        </p>
      </div>
    );
  if (recipe === 'stock')
    return (
      <div className="recipe-result">
        <div>
          <small>BUILDING FOOTPRINTS</small>
          <strong>{fmt(result.stock.buildingCount)}</strong>
        </div>
        <div>
          <small>HEIGHT DATA COVERAGE</small>
          <strong>
            {fmt(result.stock.measuredHeightCount)} measured{' '}
            <i>· {fmt(result.stock.inferredHeightCount)} from levels</i>
          </strong>
        </div>
        <div>
          <small>MEAN AVAILABLE HEIGHT</small>
          <strong>{result.stock.meanHeightM == null ? '—' : `${fmt(result.stock.meanHeightM, 1)} m`}</strong>
        </div>
        <div>
          <small>APPROXIMATE BUILT VOLUME</small>
          <strong>{result.volumeM3 == null ? '—' : `${fmt(result.volumeM3)} m³`}</strong>
        </div>
        <p>
          Volume uses clipped footprint area × mean available height; level-based heights assume 3 m per floor and are
          reported separately from measured heights. Year/use tags are sparse ({fmt(result.stock.yearTaggedCount)}{' '}
          buildings with year data).
        </p>
      </div>
    );
  if (recipe === 'trend')
    return (
      <div className="recipe-result">
        <div className="trend-series">
          {result.trend.years.map((item, index) => (
            <div key={item.year}>
              <small>{item.year} · MODELED</small>
              <strong>{fmt(item.population)}</strong>
              {index > 0 && (
                <i>{fmt((item.population / result.trend.years[index - 1].population - 1) * 100, 1)}% vs prior point</i>
              )}
            </div>
          ))}
        </div>
        <div>
          <small>2015–2025 POPULATION CHANGE</small>
          <strong>
            {result.trend.change >= 0 ? '+' : ''}
            {fmt(result.trend.change)} <i>({fmt(result.trend.changePercent, 1)}%)</i>
          </strong>
        </div>
        <p>
          {result.trend.source}. Population trend is available now; GHSL built-up surface and nighttime lights are not
          yet part of this calculation.
        </p>
      </div>
    );
  return (
    <div className="recipe-result">
      <div>
        <small>MAPPED FACILITIES</small>
        <strong>
          {fmt(result.services.health)} health{' '}
          <i>
            · {fmt(result.services.education)} education · {fmt(result.services.green)} green
          </i>
        </strong>
      </div>
      <div>
        <small>TRANSIT STOPS</small>
        <strong>{fmt(result.services.transitStops)}</strong>
      </div>
      <div>
        <small>ESTIMATED GROUPS</small>
        <strong>
          {fmt(result.services.olderPopulation)} age 65+ <i>· {fmt(result.services.youthPopulation)} age 0–19</i>
        </strong>
      </div>
      <div>
        <small>SUPPLY PER 10,000 PEOPLE</small>
        <strong>
          {fmt(result.services.healthFacilitiesPer10000, 1)} health · {fmt(result.services.schoolsPer10000, 1)} schools
          · {fmt(result.services.stopsPer10000, 1)} stops
        </strong>
      </div>
      <p>
        OSM counts and WorldPop age estimates describe mapped supply, not walking time, capacity, service quality or
        complete access.
      </p>
    </div>
  );
}

export default function OpportunityStudio({ area, layers = [], onAddLayer = () => {}, onImportData = () => {} }) {
  const [busy, setBusy] = useState(''),
    [error, setError] = useState({}),
    [results, setResults] = useState({}),
    [floodLayerId, setFloodLayerId] = useState('');
  const [sesRows, setSesRows] = useState([]),
    [sesSelection, setSesSelection] = useState(''),
    [sesError, setSesError] = useState(''),
    [sesFileName, setSesFileName] = useState('');
  const sesInputRef = useRef(null);
  const floodLayers = useMemo(
    () => layers.filter((layer) => layer.kind === 'user' && layer.data?.features?.some(isPolygon)),
    [layers],
  );
  const buildingLayer = useMemo(
    () =>
      layers.find((layer) =>
        layer.data?.features?.some(
          (feature) =>
            feature.properties?.building &&
            feature.properties.building !== 'no' &&
            geometryIntersectsArea(feature.geometry, area?.feature?.geometry?.coordinates),
        ),
      ),
    [layers, area],
  );
  const hasArea = Boolean(area?.feature?.geometry);
  const selectedSes = sesRows.find((row) => `${row.province}|${row.district}` === sesSelection) || null;

  async function importSesFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = parseSesCsv(await file.text());
      setSesRows(parsed);
      setSesSelection(`${parsed[0].province}|${parsed[0].district}`);
      setSesFileName(file.name);
      setSesError('');
    } catch (err) {
      setSesRows([]);
      setSesSelection('');
      setSesError(err.message || 'The SES table could not be read.');
    }
  }

  function saveLayer({ id, name, source, sourceId, theme, data, kind = 'platform' }) {
    onAddLayer({ id, name, source, sourceId, theme, areaId: area?.id, visible: true, data, kind });
  }
  async function getContext(includeBuildings = false) {
    if (!hasArea) throw new Error('Draw a study area first.');
    if (area.areaKm2 > 5) throw new Error('Reduce the area to 5 km² or less for OpenStreetMap queries.');
    const data = await fetchAreaContext(areaFeature(area), { includeBuildings });
    saveLayer({
      id: `analysis-context-${area.id}`,
      name: 'OpenStreetMap · services & green cover',
      source: 'OpenStreetMap via Overpass API',
      sourceId: 'openstreetmap-context',
      theme: 'osm-context',
      data,
    });
    const buildingFeatures = data.features.filter(
      (feature) => feature.properties?.building && feature.properties.building !== 'no',
    );
    if (buildingFeatures.length)
      saveLayer({
        id: `analysis-buildings-${area.id}`,
        name: 'OpenStreetMap · building footprints',
        source: 'OpenStreetMap via Overpass API',
        sourceId: 'openstreetmap-context',
        theme: 'buildings',
        data: { type: 'FeatureCollection', features: buildingFeatures },
      });
    return data;
  }
  async function getBuildings() {
    if (buildingLayer) return buildingLayer.data.features;
    const data = await getContext(true),
      features = data.features.filter(
        (feature) => feature.properties?.building && feature.properties.building !== 'no',
      );
    if (!features.length)
      throw new Error(
        'No OSM building footprints in this area. Add buildings from the map or import a GeoJSON/GeoPackage.',
      );
    return features;
  }
  async function getPopulation(year = 2025) {
    if (!hasArea) throw new Error('Draw a study area first.');
    return fetchWorldPopProfile(area.feature, year);
  }
  async function getTransit() {
    if (!hasArea) throw new Error('Draw a study area first.');
    if (area.areaKm2 > 5) throw new Error('Reduce the area to 5 km² or less for the transit query.');
    const data = await fetchTransitData(areaFeature(area));
    saveLayer({
      id: `analysis-transit-${area.id}`,
      name: 'OpenStreetMap · transit stops',
      source: 'OpenStreetMap via Overpass API',
      sourceId: 'osm-transit',
      theme: 'transit',
      data,
    });
    return data;
  }
  async function run(recipe) {
    if (!hasArea) {
      setError((current) => ({ ...current, [recipe]: 'Draw a study area first.' }));
      return;
    }
    setBusy(recipe);
    setError((current) => ({ ...current, [recipe]: '' }));
    try {
      let result;
      if (recipe === 'heat') {
        const [weather, population, context] = await Promise.all([
          fetchHeatConditions(area.feature),
          getPopulation(),
          getContext(false),
        ]);
        result = { weather, population, green: summarizeGreenContext(context.features, area) };
      }
      if (recipe === 'flood') {
        const layer =
          floodLayers.find((item) => item.id === floodLayerId) ||
          floodLayers.find((item) => /flood|inundation|taşkın|sel/i.test(item.name));
        if (!layer) {
          setError((current) => ({
            ...current,
            flood: 'Önce “Taşkın izi içe aktar” ile gözlenmiş flood extent poligon dosyası ekleyin.',
          }));
          return;
        }
        const [buildings, population] = await Promise.all([getBuildings(), getPopulation()]);
        const flood = summarizeFloodExposure(layer.data.features, buildings, area, population.totalPopulation);
        result = { flood, population, layerName: layer.name };
      }
      if (recipe === 'stock') {
        const buildings = await getBuildings(),
          stock = summarizeBuildingStock(buildings, area),
          coverage = calculateBuildingCoverage(buildings, area);
        result = {
          stock,
          volumeM3:
            stock.meanHeightM != null && coverage.footprintAreaKm2 != null
              ? coverage.footprintAreaKm2 * 1e6 * stock.meanHeightM
              : null,
          coverage,
        };
      }
      if (recipe === 'trend') {
        const trend = await fetchWorldPopTrend(area.feature, [2015, 2020, 2025]);
        result = { trend, buildings: buildingLayer?.data?.features?.length ?? null };
      }
      if (recipe === 'services') {
        const [population, context, transit] = await Promise.all([getPopulation(), getContext(false), getTransit()]);
        result = { population, services: summarizeServiceAvailability(context.features, transit.features, population) };
      }
      if (result) setResults((current) => ({ ...current, [recipe]: result }));
    } catch (err) {
      setError((current) => ({ ...current, [recipe]: err.message || 'The analysis could not be calculated.' }));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="opportunity-studio">
      <header className="op-hero">
        <div>
          <span className="op-kicker">ANALYSIS WORKBENCH / ACTIVE INPUTS</span>
          <h3>Run a city analysis.</h3>
          <p>
            Each recipe loads the public sources it can access and shows its method and limits alongside the result.
          </p>
        </div>
        <div className="op-count">
          <b>05</b>
          <span>runnable analyses</span>
          <i>{hasArea ? `${fmt(area.areaKm2, 2)} km² selected` : 'study area required'}</i>
        </div>
      </header>
      {!hasArea && (
        <div className="recipe-prerequisite">
          <b>Study boundary required</b>
          <span>Draw a boundary in the top toolbar before running these analyses.</span>
        </div>
      )}
      <section className="op-section">
        <div className="op-section-head">
          <div>
            <span className="op-kicker">01 / CURRENTLY SUPPORTED</span>
            <h4>Existing analysis tools</h4>
          </div>
          <span className="op-note">Available in Map & Layers and result panel</span>
        </div>
        <div className="op-active-grid">
          {CURRENT.map(([number, title, result, inputs]) => (
            <article className="op-active" key={number}>
              <div className="op-active-top">
                <span>{number}</span>
                <b>AVAILABLE</b>
              </div>
              <h4>{title}</h4>
              <p>{result}</p>
              <small>{inputs}</small>
            </article>
          ))}
        </div>
      </section>
      <section className="op-section op-recipes">
        <div className="op-section-head">
          <div>
            <span className="op-kicker">02 / RUNNABLE RECIPES</span>
            <h4>New combinations with live inputs</h4>
          </div>
          <span className="op-note">Source timestamps, estimates and limitations stay visible</span>
        </div>
        <div className="op-recipe-grid">
          {RECIPES.map((recipe) => (
            <article className={`op-recipe ${results[recipe.id] ? 'has-result' : ''}`} key={recipe.id}>
              <div className="op-recipe-top">
                <span>{recipe.tag}</span>
                <small>
                  {results[recipe.id]
                    ? 'Calculated'
                    : floodLayers.length && recipe.id === 'flood'
                      ? 'Flood layer ready'
                      : hasArea
                        ? 'Ready to run'
                        : 'Needs study area'}
                </small>
              </div>
              <h4>{recipe.title}</h4>
              <p>{recipe.needs}</p>
              <div className="recipe-description">{recipe.summary}</div>
              {recipe.id === 'flood' && (
                <div className="flood-input">
                  <label htmlFor="flood-layer-select">Observed flood extent</label>
                  <div>
                    <select
                      id="flood-layer-select"
                      value={floodLayerId}
                      onChange={(event) => setFloodLayerId(event.target.value)}
                    >
                      <option value="">Choose imported polygon layer…</option>
                      {floodLayers.map((layer) => (
                        <option value={layer.id} key={layer.id}>
                          {layer.name}
                        </option>
                      ))}
                    </select>
                    <button onClick={onImportData}>＋ Import</button>
                  </div>
                  <small>Use an observed flood polygon dataset in GeoJSON or GeoPackage.</small>
                </div>
              )}
              {error[recipe.id] && (
                <p className="recipe-error" role="alert">
                  {error[recipe.id]}
                </p>
              )}
              {results[recipe.id] && <Output recipe={recipe.id} result={results[recipe.id]} />}
              <button
                className="recipe-run"
                disabled={!hasArea || busy === recipe.id || Boolean(busy)}
                onClick={() => run(recipe.id)}
              >
                {busy === recipe.id ? 'Loading source data…' : recipe.button}
                <span>↗</span>
              </button>
            </article>
          ))}
        </div>
      </section>
      <section className="op-section op-ses">
        <div className="op-section-head">
          <div>
            <span className="op-kicker">03 / SOCIOECONOMIC PROFILE</span>
            <h4>TÜİK district SES · Türkiye</h4>
          </div>
          <span className="op-note">SES 2023 · district scale</span>
        </div>
        <article className="op-recipe ses-card">
          <div className="op-recipe-top">
            <span>F</span>
            <small>{sesRows.length ? `${sesRows.length} districts loaded` : 'Official data import available'}</small>
          </div>
          <h4>Socioeconomic level</h4>
          <p>
            TÜİK combines household income, education and occupation into a district-level indicator. It does not
            represent neighborhood or household SES.
          </p>
          <div className="ses-actions">
            <button className="recipe-run" onClick={() => sesInputRef.current?.click()}>
              ＋ Import TÜİK SES CSV <span>↗</span>
            </button>
            <a href={SES_SOURCE} target="_blank" rel="noreferrer">
              Open TÜİK data portal ↗
            </a>
            <input
              ref={sesInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              hidden
              onChange={importSesFile}
            />
          </div>
          <small className="ses-format">
            Expected columns: İlçe (or District), optional İl (Province), and any available SES Puan/Skor, Sınıf/Seviye,
            A+, A, B, C1, C2, D or E fields. Use UTF-8 CSV; values remain on this device.
          </small>
          {sesError && (
            <p className="recipe-error" role="alert">
              {sesError}
            </p>
          )}
          {sesRows.length > 0 && (
            <div className="ses-results">
              <label htmlFor="ses-district-select">District record</label>
              <select
                id="ses-district-select"
                value={sesSelection}
                onChange={(event) => setSesSelection(event.target.value)}
              >
                {sesRows.map((row, index) => (
                  <option key={`${row.province}-${row.district}-${index}`} value={`${row.province}|${row.district}`}>
                    {row.province ? `${row.province} · ` : ''}
                    {row.district}
                  </option>
                ))}
              </select>
              {selectedSes && (
                <div className="ses-metrics">
                  {selectedSes.score != null && (
                    <div>
                      <small>TÜİK SES SCORE</small>
                      <strong>{fmt(selectedSes.score, 1)}</strong>
                    </div>
                  )}
                  {selectedSes.level && (
                    <div>
                      <small>REPORTED LEVEL</small>
                      <strong>{selectedSes.level}</strong>
                    </div>
                  )}
                  {selectedSes.topClass && (
                    <div>
                      <small>LARGEST CLASS SHARE</small>
                      <strong>
                        {selectedSes.topClass}
                        {selectedSes.shares[selectedSes.topClass] != null
                          ? ` · ${fmt(selectedSes.shares[selectedSes.topClass], 1)}%`
                          : ''}
                      </strong>
                    </div>
                  )}
                  {Object.entries(selectedSes.shares).filter(([, value]) => value != null).length > 0 && (
                    <div className="ses-share-list">
                      {Object.entries(selectedSes.shares)
                        .filter(([, value]) => value != null)
                        .map(([key, value]) => (
                          <span key={key}>
                            {key}
                            <b>{fmt(value, 1)}%</b>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}
              <small>
                {sesFileName} · TÜİK SES 2023 · official district context; not joined to a neighborhood or study
                polygon.
              </small>
            </div>
          )}
          <p className="ses-caveat">
            SES is a composite indicator, not an income figure. If a district table is unavailable for the selected
            place, the panel does not estimate SES from population or services.
          </p>
        </article>
      </section>
      <footer className="op-foot">
        <b>Data methods</b>
        <p>
          WorldPop is a modeled estimate; OSM coverage varies. Heat uses current model conditions and mapped greenery.
          Flood population is estimated by affected-area share. Building heights inferred from floor counts are kept
          distinct. GHSL built-up and night-light change are not included in the population trend.
        </p>
      </footer>
    </div>
  );
}
