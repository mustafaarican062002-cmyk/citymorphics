import React, { useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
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
  // Lowercase before stripping accents: tr-TR maps "I" to dotless "ı", which the strip below would drop.
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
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
export function parseSesCsv(text) {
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

function Stat({ label, value, note }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {note && <small>{note}</small>}
    </div>
  );
}

function Output({ recipe, result }) {
  if (!result) return null;
  if (recipe === 'heat')
    return (
      <>
        <dl className="stat-list">
          <Stat
            label="Air temperature"
            value={`${fmt(result.weather.temperatureC, 1)} °C`}
            note={`Feels like ${fmt(result.weather.apparentTemperatureC, 1)} °C · area centre · ${result.weather.time || 'current model'}`}
          />
          <Stat
            label="Population"
            value={fmt(result.population.totalPopulation)}
            note={`WorldPop estimate · ${result.population.year}`}
          />
          <Stat
            label="Mapped green"
            value={`${fmt(result.green.greenAreaPercent, 1)} %`}
            note={`${fmt(result.green.treeCount)} mapped trees · OpenStreetMap`}
          />
        </dl>
        <p className="hint">
          Screening proxy: centre-point weather and mapped green features, not a thermal satellite or street-shade
          measurement. OSM completeness varies.
        </p>
      </>
    );
  if (recipe === 'flood')
    return (
      <>
        <dl className="stat-list">
          <Stat
            label="Flooded area in boundary"
            value={`${fmt(result.flood.floodAreaKm2, 3)} km²`}
            note={`${fmt(result.flood.areaSharePercent, 1)} % of the study area`}
          />
          <Stat label="Buildings intersecting" value={fmt(result.flood.affectedBuildingCount)} />
          <Stat
            label="Population (area share)"
            value={fmt(result.flood.populationAreaShareEstimate)}
            note="WorldPop total × flooded share of the area"
          />
        </dl>
        <p className="hint">
          {result.layerName} · {result.flood.method} A historical extent is not a forecast or flood-risk model.
        </p>
      </>
    );
  if (recipe === 'stock')
    return (
      <>
        <dl className="stat-list">
          <Stat label="Building footprints" value={fmt(result.stock.buildingCount)} />
          <Stat
            label="With height data"
            value={fmt(result.stock.measuredHeightCount)}
            note={`${fmt(result.stock.inferredHeightCount)} more inferred from levels`}
          />
          <Stat
            label="Mean height"
            value={result.stock.meanHeightM == null ? '—' : `${fmt(result.stock.meanHeightM, 1)} m`}
          />
          <Stat label="Built volume" value={result.volumeM3 == null ? '—' : `${fmt(result.volumeM3)} m³`} />
        </dl>
        <p className="hint">
          Volume is clipped footprint area × mean available height. Level-based heights assume 3 m per floor. Year tags
          are sparse ({fmt(result.stock.yearTaggedCount)} buildings).
        </p>
      </>
    );
  if (recipe === 'trend')
    return (
      <>
        <dl className="stat-list">
          {result.trend.years.map((item, index) => (
            <Stat
              key={item.year}
              label={`${item.year}`}
              value={fmt(item.population)}
              note={
                index > 0
                  ? `${fmt((item.population / result.trend.years[index - 1].population - 1) * 100, 1)} % vs ${result.trend.years[index - 1].year}`
                  : null
              }
            />
          ))}
          <Stat
            label="Change 2015–2025"
            value={`${result.trend.change >= 0 ? '+' : ''}${fmt(result.trend.change)}`}
            note={`${fmt(result.trend.changePercent, 1)} %`}
          />
        </dl>
        <p className="hint">
          {result.trend.source}. Modelled totals; built-up surface and night lights are not part of this trend.
        </p>
      </>
    );
  return (
    <>
      <dl className="stat-list">
        <Stat
          label="Mapped facilities"
          value={fmt(result.services.health + result.services.education + result.services.green)}
          note={`${fmt(result.services.health)} health · ${fmt(result.services.education)} education · ${fmt(result.services.green)} green`}
        />
        <Stat label="Transit stops" value={fmt(result.services.transitStops)} />
        <Stat
          label="Age 65+ · age 0–19"
          value={`${fmt(result.services.olderPopulation)} · ${fmt(result.services.youthPopulation)}`}
        />
        <Stat
          label="Per 10,000 people"
          value={`${fmt(result.services.stopsPer10000, 1)} stops`}
          note={`${fmt(result.services.healthFacilitiesPer10000, 1)} health · ${fmt(result.services.schoolsPer10000, 1)} schools`}
        />
      </dl>
      <p className="hint">
        OSM counts and WorldPop age estimates describe mapped supply, not walking time, capacity or service quality.
      </p>
    </>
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
          floodLayers.find((item) => /\b(?:flood|inundation|taşkın|sel)\b/i.test(item.name)) ||
          (floodLayers.length === 1 ? floodLayers[0] : null);
        if (!layer) {
          setError((current) => ({
            ...current,
            flood:
              'Import an observed flood extent (polygon GeoJSON or GeoPackage) with Import, then choose it in the list.',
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

  const statusOf = (id) =>
    results[id]
      ? 'Calculated'
      : busy === id
        ? 'Loading…'
        : id === 'flood' && floodLayers.length
          ? 'Flood layer ready'
          : hasArea
            ? 'Ready'
            : 'Needs an area';
  return (
    <div className="studio">
      <div className="studio-head">
        <h3>Combined analyses</h3>
        <p className="hint">
          Each analysis loads the public sources it needs for this area and shows its method and limits with the result.
        </p>
      </div>
      {!hasArea && (
        <div className="notice">
          <p>Choose a study area in the Area panel to run these analyses.</p>
        </div>
      )}
      <div className="studio-grid">
        {RECIPES.map((recipe) => (
          <article className="source-card studio-card" key={recipe.id}>
            <div className="source-card-head">
              <h4>{recipe.title}</h4>
              <span className={'source-status' + (results[recipe.id] ? ' is-live' : '')}>{statusOf(recipe.id)}</span>
            </div>
            <p>{recipe.summary}</p>
            <small className="source-meta">Uses {recipe.needs}</small>
            {recipe.id === 'flood' && (
              <div className="field">
                <label className="field-label" htmlFor="flood-layer-select">
                  Observed flood extent
                </label>
                <div className="field-row">
                  <select
                    id="flood-layer-select"
                    className="input"
                    value={floodLayerId}
                    onChange={(event) => setFloodLayerId(event.target.value)}
                  >
                    <option value="">Choose an imported polygon layer…</option>
                    {floodLayers.map((layer) => (
                      <option value={layer.id} key={layer.id}>
                        {layer.name}
                      </option>
                    ))}
                  </select>
                  <button className="btn ghost" onClick={onImportData}>
                    <Icon name="upload" size={16} /> Import
                  </button>
                </div>
                <small className="source-meta">An observed flood polygon dataset, GeoJSON or GeoPackage.</small>
              </div>
            )}
            {error[recipe.id] && (
              <p className="account-error" role="alert">
                {error[recipe.id]}
              </p>
            )}
            {results[recipe.id] && <Output recipe={recipe.id} result={results[recipe.id]} />}
            <button className="btn secondary" disabled={!hasArea || Boolean(busy)} onClick={() => run(recipe.id)}>
              {busy === recipe.id ? 'Loading source data…' : recipe.button}
            </button>
          </article>
        ))}
        <article className="source-card studio-card">
          <div className="source-card-head">
            <h4>Socioeconomic level (TÜİK SES)</h4>
            <span className={'source-status' + (sesRows.length ? ' is-live' : '')}>
              {sesRows.length ? `${sesRows.length} districts` : 'CSV import'}
            </span>
          </div>
          <p>
            TÜİK combines household income, education and occupation into a district-level indicator. It does not
            describe neighbourhoods or households.
          </p>
          <small className="source-meta">
            Columns: İlçe (or District), optional İl, and any of SES Puan/Skor, Sınıf/Seviye, A+, A, B, C1, C2, D, E.
            UTF-8 CSV; the file stays on this device.
          </small>
          {sesError && (
            <p className="account-error" role="alert">
              {sesError}
            </p>
          )}
          {sesRows.length > 0 && (
            <div className="field">
              <label className="field-label" htmlFor="ses-district-select">
                District
              </label>
              <select
                id="ses-district-select"
                className="input"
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
            </div>
          )}
          {selectedSes && (
            <dl className="stat-list">
              {selectedSes.score != null && <Stat label="SES score" value={fmt(selectedSes.score, 1)} />}
              {selectedSes.level && <Stat label="Reported level" value={selectedSes.level} />}
              {Object.entries(selectedSes.shares)
                .filter(([, value]) => value != null)
                .map(([key, value]) => (
                  <Stat key={key} label={`Class ${key}`} value={`${fmt(value, 1)} %`} />
                ))}
            </dl>
          )}
          {selectedSes && (
            <p className="hint">{sesFileName} · TÜİK SES 2023 · district context, not joined to the study area.</p>
          )}
          <div className="button-row">
            <button className="btn secondary" onClick={() => sesInputRef.current?.click()}>
              <Icon name="upload" size={16} /> Import SES CSV
            </button>
            <a className="btn ghost" href={SES_SOURCE} target="_blank" rel="noreferrer">
              TÜİK data portal <Icon name="external" size={14} />
            </a>
            <input
              ref={sesInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              hidden
              onChange={importSesFile}
            />
          </div>
          <p className="hint">
            SES is a composite indicator, not an income figure. Without a district table the app does not estimate it.
          </p>
        </article>
      </div>
      <p className="hint">
        Methods: WorldPop is a modelled estimate and OSM coverage varies. Heat uses current model conditions and mapped
        greenery. Flood population is estimated by affected-area share. Heights inferred from floor counts are kept
        apart from measured heights.
      </p>
    </div>
  );
}
