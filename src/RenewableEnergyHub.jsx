import React, { useState } from 'react';
import { fetchRenewableInfrastructure } from './data/openstreetmap.js';
import { fetchRenewableResourceProfile } from './data/renewablePotential.js';
import { getSourceRecord } from './data/sourceCatalog.js';
import './RenewableEnergyHub.css';

const RESOURCE_CARDS = [
  {
    id: 'global-solar-atlas',
    code: '01 / SOLAR',
    title: 'Solar power',
    summary: 'Solar irradiation and PV output layers for preliminary area comparisons.',
    detail: 'GHI / DNI around 250 m; modeled PV output around 1 km. Solar resource is not roof-level yield.',
    analyses: 'Solar resource by study area · compare PV resource with built-up land and population.',
  },
  {
    id: 'global-wind-atlas',
    code: '02 / WIND',
    title: 'Wind power',
    summary: 'Wind speed, power density, turbine classes and terrain context.',
    detail: 'Global and country GIS downloads; exact layer, height and resolution vary by selected product.',
    analyses: 'Compare wind resource with terrain, settlements, protected land and grid access.',
  },
  {
    id: 'irena-global-atlas',
    code: '03 / HYDRO',
    title: 'Hydropower',
    summary: 'Explore hydropower resource layers alongside rivers, terrain and supporting infrastructure.',
    detail:
      'IRENA layers vary by country, provider, scale and method. River flow and ecological constraints need separate validation.',
    analyses: 'Preliminary river-corridor screening · not a dam or generation feasibility estimate.',
  },
  {
    id: 'irena-global-atlas',
    code: '04 / GEOTHERMAL',
    title: 'Geothermal',
    summary: 'Find geothermal resource and supporting geology layers where data is available.',
    detail: 'Coverage and evidence vary; resource maps do not replace local subsurface exploration.',
    analyses: 'Compare mapped resource areas with settlements, protected land and infrastructure.',
  },
  {
    id: 'gaez-v5-bioenergy',
    code: '05 / BIOENERGY',
    title: 'Bioenergy & biomass',
    summary: 'Review bioenergy crop suitability, yields, water and land constraints.',
    detail:
      'FAO GAEZ v5 includes bioenergy crops. Crop suitability is not available feedstock or an energy-output estimate.',
    analyses: 'Screen residues and crop areas while keeping food, water and biodiversity trade-offs visible.',
  },
  {
    id: 'irena-global-atlas',
    code: '06 / MARINE',
    title: 'Wave & marine energy',
    summary: 'Access wave and marine resource layers for coastal and offshore places.',
    detail: 'Regional coverage, input sources and licensing differ by layer; inland areas are not applicable.',
    analyses: 'Coastal resource screening · requires bathymetry, grid connection and marine-use constraints.',
  },
];

function ResourceCard({ item }) {
  const source = getSourceRecord(item.id);
  return (
    <article className="renewable-resource-card">
      <div className="renewable-card-code">
        {item.code}
        <span>CATALOGUE SOURCE</span>
      </div>
      <h5>{item.title}</h5>
      <p>{item.summary}</p>
      <div className="renewable-detail">
        <small>DATA & LIMITS</small>
        <span>{item.detail}</span>
      </div>
      <div className="renewable-detail">
        <small>ANALYSIS IT CAN SUPPORT</small>
        <span>{item.analyses}</span>
      </div>
      <a href={source?.url} target="_blank" rel="noreferrer">
        Open official source ↗
      </a>
    </article>
  );
}

function MonthlyResourceChart({ title, unit, values, property, digits = 1, color }) {
  const max = Math.max(0, ...values.map((item) => Number(item[property]) || 0));
  return (
    <article className="renewable-chart-card">
      <div className="renewable-chart-heading">
        <b>{title}</b>
        <span>{unit}</span>
      </div>
      <div className="renewable-month-chart" role="img" aria-label={`${title} monthly profile`}>
        {values.map((item) => {
          const value = item[property];
          const height = value == null || max === 0 ? 0 : Math.max(4, (Number(value) / max) * 100);
          return (
            <div
              className="renewable-month-column"
              key={item.month}
              title={`${item.month}: ${value == null ? 'unavailable' : `${Number(value).toFixed(digits)} ${unit}`}`}
            >
              <span className="renewable-month-value">{value == null ? '—' : Number(value).toFixed(digits)}</span>
              <div className="renewable-bar-track">
                <i style={{ height: `${height}%`, background: color }} />
              </div>
              <small>{item.month}</small>
            </div>
          );
        })}
      </div>
    </article>
  );
}

export default function RenewableEnergyHub({ area, onAddLayer = () => {} }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [resourceBusy, setResourceBusy] = useState(false);
  const [resourceError, setResourceError] = useState('');
  const [resourceResult, setResourceResult] = useState(null);
  const canQuery = Boolean(area?.feature?.geometry) && area.areaKm2 <= 5;

  async function calculateResourceProfile() {
    if (!area?.feature?.geometry) return;
    setResourceBusy(true);
    setResourceError('');
    setResourceResult(null);
    try {
      setResourceResult(await fetchRenewableResourceProfile(area.feature));
    } catch (error) {
      setResourceError(error.message || 'Resource values could not be calculated.');
    } finally {
      setResourceBusy(false);
    }
  }

  async function loadAssets() {
    if (!canQuery) return;
    setBusy(true);
    setStatus('Querying mapped power assets and lines…');
    try {
      const feature = { ...area.feature, properties: { ...area.feature.properties, areaKm2: area.areaKm2 } };
      const data = await fetchRenewableInfrastructure(feature);
      onAddLayer({
        id: `osm-renewables-${area.id}`,
        areaId: area.id,
        name: 'OpenStreetMap · renewable assets & power network',
        source: 'OpenStreetMap via Overpass API',
        sourceId: 'osm-renewable-assets',
        theme: 'renewable-assets',
        visible: true,
        kind: 'platform',
        data,
        style: { color: '#d4aa52' },
      });
      setStatus(
        `${data.features.length.toLocaleString('en-US')} mapped features · ${data.metadata.timestamp || 'timestamp unavailable'}.`,
      );
    } catch (error) {
      setStatus(error.message || 'Power infrastructure could not be loaded.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="renewable-hub">
      <header className="renewable-hero">
        <div>
          <span className="renewable-kicker">ENERGY SYSTEMS / RESOURCE SCREENING</span>
          <h3>Renewable energy potential</h3>
          <p>Explore resource data, existing power assets and the constraints needed for responsible site screening.</p>
        </div>
        <div className="renewable-area">
          <small>STUDY AREA</small>
          <b>{area ? `${area.areaKm2.toFixed(2)} km²` : 'Not selected'}</b>
          <span>{area ? 'Source coverage still needs checking' : 'Choose an area for local asset data'}</span>
        </div>
      </header>

      <section className="renewable-section">
        <div className="renewable-section-head">
          <div>
            <span>01 / NUMERICAL RESOURCE CHECK</span>
            <h4>Solar & wind at the study-area centre</h4>
          </div>
          <span className="renewable-live-label">ERA5 · 2021–2025</span>
        </div>
        <div className="renewable-profile-card">
          <div className="renewable-profile-intro">
            <p>
              Get real historical values and monthly charts for global horizontal irradiation and 100 m wind speed. A
              0.25° ERA5 grid cell is sampled at the drawn boundary’s centre.
            </p>
            <button
              className="renewable-load-button"
              disabled={!area?.feature?.geometry || resourceBusy}
              onClick={calculateResourceProfile}
            >
              {resourceBusy ? 'Loading five-year history…' : 'Calculate solar & wind values'} <span>↗</span>
            </button>
          </div>
          {!area?.feature?.geometry && (
            <small className="renewable-profile-hint">Draw a study area to calculate its resource profile.</small>
          )}
          {resourceError && (
            <div className="renewable-query-status" role="alert">
              {resourceError}
            </div>
          )}
          {resourceResult && (
            <>
              <div className="renewable-metrics">
                <article>
                  <small>AVERAGE DAILY SOLAR IRRADIATION</small>
                  <b>
                    {resourceResult.ghiMeanDailyKwhM2.toFixed(2)} <i>kWh/m²/day</i>
                  </b>
                </article>
                <article>
                  <small>ANNUALIZED SOLAR IRRADIATION</small>
                  <b>
                    {Math.round(resourceResult.ghiAnnualKwhM2).toLocaleString('en-US')} <i>kWh/m²/year</i>
                  </b>
                </article>
                <article>
                  <small>AVERAGE WIND AT 100 m</small>
                  <b>
                    {resourceResult.windMean100mMs.toFixed(2)} <i>m/s</i>
                  </b>
                </article>
                <article>
                  <small>WIND POWER DENSITY PROXY</small>
                  <b>
                    {Math.round(resourceResult.windPowerDensityWm2).toLocaleString('en-US')} <i>W/m²</i>
                  </b>
                </article>
              </div>
              <div className="renewable-charts">
                <MonthlyResourceChart
                  title="Solar irradiation"
                  unit="kWh/m²/day"
                  values={resourceResult.monthly}
                  property="solarKwhM2Day"
                  color="#e9b858"
                />
                <MonthlyResourceChart
                  title="Wind speed at 100 m"
                  unit="m/s"
                  values={resourceResult.monthly}
                  property="wind100mMs"
                  color="#72bea8"
                />
              </div>
              <div className="renewable-profile-foot">
                <span>
                  {resourceResult.source} · {resourceResult.period} · {resourceResult.model}
                </span>
                <span>
                  Grid centre: {resourceResult.center.latitude.toFixed(3)}°,{' '}
                  {resourceResult.center.longitude.toFixed(3)}° · {resourceResult.license}
                </span>
              </div>
            </>
          )}
          <p className="renewable-profile-limit">
            These are modelled reanalysis values for one nearby grid cell, not a zonal average, measured site reading,
            rooftop yield, wind-turbine output or project feasibility result. Wind power density proxy uses ½ × 1.225
            kg/m³ × mean(hourly speed³); it is not turbine output.
          </p>
        </div>
      </section>

      <section className="renewable-section">
        <div className="renewable-section-head">
          <div>
            <span>02 / GENERATION RESOURCES</span>
            <h4>Explore by technology</h4>
          </div>
          <p>Global and regional source layers; raster map overlays and zonal statistics are still pending.</p>
        </div>
        <div className="renewable-resource-grid">
          {RESOURCE_CARDS.map((item) => (
            <ResourceCard key={`${item.id}-${item.code}`} item={item} />
          ))}
        </div>
      </section>

      <section className="renewable-section renewable-asset-section">
        <div className="renewable-section-head">
          <div>
            <span>03 / EXISTING ASSETS & NETWORK</span>
            <h4>What is already mapped here?</h4>
          </div>
          <span className="renewable-live-label">LIVE OSM QUERY</span>
        </div>
        <div className="renewable-asset-card">
          <div>
            <h5>Renewable plants, generators & power lines</h5>
            <p>
              Load mapped power plants, renewable generators, substations and transmission lines in the selected area.
              OpenStreetMap completeness varies by place; this shows recorded features, not a complete asset register or
              available grid capacity.
            </p>
            <small>Maximum query area: 5 km² · ODbL attribution applies</small>
            {status && (
              <div className="renewable-query-status" role="status">
                {status}
              </div>
            )}
          </div>
          <button className="renewable-load-button" disabled={!canQuery || busy} onClick={loadAssets}>
            {busy ? 'Loading…' : 'Add mapped assets to map'} <span>↗</span>
          </button>
        </div>
      </section>

      <section className="renewable-section">
        <div className="renewable-section-head">
          <div>
            <span>04 / SITE-SCREENING INPUTS</span>
            <h4>Resource is only one part of potential</h4>
          </div>
        </div>
        <div className="renewable-input-grid">
          <article>
            <b>RESOURCE</b>
            <span>Solar, wind, water, geothermal, biomass or marine layers</span>
          </article>
          <article>
            <b>LAND & ENVIRONMENT</b>
            <span>Land cover, slope, biodiversity, protected areas and water limits</span>
          </article>
          <article>
            <b>CONNECTION</b>
            <span>Power lines, substations, roads, settlements and grid distance</span>
          </article>
          <article>
            <b>PEOPLE & DEMAND</b>
            <span>WorldPop population and local energy-use data where available</span>
          </article>
        </div>
        <p className="renewable-method-note">
          A later suitability score must show its assumptions and exclusions. It cannot be presented as expected
          megawatts, project feasibility or a permit decision without engineering, grid, environmental and local
          validation.
        </p>
      </section>
    </div>
  );
}
