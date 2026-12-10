import React, { useState } from 'react';
import { fetchRenewableInfrastructure } from './data/openstreetmap.js';
import { fetchRenewableResourceProfile } from './data/renewablePotential.js';
import { getSourceRecord } from './data/sourceCatalog.js';
import { Icon } from './icons.jsx';

const RESOURCE_CARDS = [
  {
    id: 'global-solar-atlas',
    title: 'Solar power',
    summary: 'Solar irradiation and PV output layers for preliminary area comparisons.',
    detail: 'GHI / DNI around 250 m; modeled PV output around 1 km. Solar resource is not roof-level yield.',
    analyses: 'Solar resource by study area · compare PV resource with built-up land and population.',
  },
  {
    id: 'global-wind-atlas',
    title: 'Wind power',
    summary: 'Wind speed, power density, turbine classes and terrain context.',
    detail: 'Global and country GIS downloads; exact layer, height and resolution vary by selected product.',
    analyses: 'Compare wind resource with terrain, settlements, protected land and grid access.',
  },
  {
    id: 'irena-global-atlas',
    title: 'Hydropower',
    summary: 'Explore hydropower resource layers alongside rivers, terrain and supporting infrastructure.',
    detail:
      'IRENA layers vary by country, provider, scale and method. River flow and ecological constraints need separate validation.',
    analyses: 'Preliminary river-corridor screening · not a dam or generation feasibility estimate.',
  },
  {
    id: 'irena-global-atlas',
    title: 'Geothermal',
    summary: 'Find geothermal resource and supporting geology layers where data is available.',
    detail: 'Coverage and evidence vary; resource maps do not replace local subsurface exploration.',
    analyses: 'Compare mapped resource areas with settlements, protected land and infrastructure.',
  },
  {
    id: 'gaez-v5-bioenergy',
    title: 'Bioenergy & biomass',
    summary: 'Review bioenergy crop suitability, yields, water and land constraints.',
    detail:
      'FAO GAEZ v5 includes bioenergy crops. Crop suitability is not available feedstock or an energy-output estimate.',
    analyses: 'Screen residues and crop areas while keeping food, water and biodiversity trade-offs visible.',
  },
  {
    id: 'irena-global-atlas',
    title: 'Wave & marine energy',
    summary: 'Access wave and marine resource layers for coastal and offshore places.',
    detail: 'Regional coverage, input sources and licensing differ by layer; inland areas are not applicable.',
    analyses: 'Coastal resource screening · requires bathymetry, grid connection and marine-use constraints.',
  },
];

function ResourceCard({ item }) {
  const source = getSourceRecord(item.id);
  return (
    <article className="source-card">
      <div className="source-card-head">
        <h4>{item.title}</h4>
        <span className="source-status">Catalogue</span>
      </div>
      <p>{item.summary}</p>
      <small className="source-meta">{item.detail}</small>
      <small className="source-meta">Supports: {item.analyses}</small>
      <a className="btn ghost" href={source?.url} target="_blank" rel="noreferrer">
        Official source <Icon name="external" size={14} />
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
      <section className="source-card">
        <div className="source-card-head">
          <h4>Solar & wind at the area centre</h4>
          <span className="source-status is-live">ERA5 · 2021–2025</span>
        </div>
        <p>
          Historical global horizontal irradiation and 100 m wind speed, with monthly profiles, from the 0.25° ERA5 grid
          cell at the centre of the boundary.
        </p>
        <button
          className="btn primary"
          disabled={!area?.feature?.geometry || resourceBusy}
          onClick={calculateResourceProfile}
        >
          {resourceBusy ? 'Loading five-year history…' : 'Calculate solar & wind values'}
        </button>
        {!area?.feature?.geometry && <small className="source-meta">Choose a study area first.</small>}
        {resourceError && (
          <p className="account-error" role="alert">
            {resourceError}
          </p>
        )}
        {resourceResult && (
          <>
            <dl className="stat-list">
              <div>
                <dt>Daily solar irradiation</dt>
                <dd>{resourceResult.ghiMeanDailyKwhM2.toFixed(2)} kWh/m²</dd>
                <small>{Math.round(resourceResult.ghiAnnualKwhM2).toLocaleString('en-US')} kWh/m² a year</small>
              </div>
              <div>
                <dt>Wind at 100 m</dt>
                <dd>{resourceResult.windMean100mMs.toFixed(2)} m/s</dd>
                <small>
                  Power density proxy {Math.round(resourceResult.windPowerDensityWm2).toLocaleString('en-US')} W/m²
                </small>
              </div>
            </dl>
            <div className="renewable-charts">
              <MonthlyResourceChart
                title="Solar irradiation"
                unit="kWh/m²/day"
                values={resourceResult.monthly}
                property="solarKwhM2Day"
                color="#d9a441"
              />
              <MonthlyResourceChart
                title="Wind speed at 100 m"
                unit="m/s"
                values={resourceResult.monthly}
                property="wind100mMs"
                color="#2f897f"
              />
            </div>
            <small className="source-meta">
              {resourceResult.source} · {resourceResult.model} · grid centre {resourceResult.center.latitude.toFixed(3)}
              °, {resourceResult.center.longitude.toFixed(3)}° · {resourceResult.license}
            </small>
          </>
        )}
        <p className="hint">
          Modelled reanalysis values for one grid cell: not a zonal average, a site measurement, rooftop yield or
          turbine output. The wind power density proxy is ½ × 1.225 kg/m³ × mean(hourly speed³).
        </p>
      </section>

      <section className="source-card">
        <div className="source-card-head">
          <h4>Mapped plants & power lines</h4>
          <span className="source-status is-live">OpenStreetMap</span>
        </div>
        <p>
          Power plants, renewable generators, substations and transmission lines recorded in OpenStreetMap for this
          area. Not a complete asset register or a measure of grid capacity.
        </p>
        <small className="source-meta">Up to 5 km² per query · ODbL attribution applies</small>
        <button className="btn primary" disabled={!canQuery || busy} onClick={loadAssets}>
          {busy ? 'Loading power assets…' : 'Add mapped assets to map'}
        </button>
        {status && (
          <small className="source-meta" role="status">
            {status}
          </small>
        )}
      </section>

      <div className="theme-head">
        <h3>Resources by technology</h3>
        <span className="count">{RESOURCE_CARDS.length} sources</span>
      </div>
      <div className="renewable-grid">
        {RESOURCE_CARDS.map((item) => (
          <ResourceCard key={`${item.id}-${item.title}`} item={item} />
        ))}
      </div>
      <p className="hint">
        Resource is one input to potential. Site screening also needs land and environmental limits, grid connection and
        demand, and a later suitability score must show its assumptions. None of this is expected megawatts or a permit
        decision.
      </p>
    </div>
  );
}
