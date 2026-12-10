// Panel building blocks: the comparison chart, source cards, layer rows and the air-quality readout.
import React from 'react';
import { Icon } from './icons.jsx';
import { getSourceRecord, sourceIntegrationLabels } from './data/sourceCatalog.js';
import { layerColor, layerOpacity } from './map/layerStyle.js';
const PROFILE_AXES = [
  { key: 'densityKm2', label: 'BLDG DENSITY', angle: -90 },
  { key: 'populationDensity', label: 'POP. DENSITY', angle: -30 },
  { key: 'coveragePercent', label: 'COVERAGE', angle: 30 },
  { key: 'olderShare', label: 'AGE 65+', angle: 90 },
  { key: 'count', label: 'BUILDINGS', angle: 150 },
  { key: 'youthShare', label: 'AGE 0\u201319', angle: 210 },
];
const PROFILE_COLORS = ['#c6df65', '#58b7a2', '#e98668', '#7e9fe0', '#d4a762', '#9b82c6'];
export function UrbanProfileChart({ items }) {
  const maxValues = Object.fromEntries(
    PROFILE_AXES.map((axis) => [axis.key, Math.max(1, ...items.map((item) => Number(item[axis.key]) || 0))]),
  );
  const point = (axis, value) => {
    const radius = 150 * Math.max(0, Math.min(1, (Number(value) || 0) / maxValues[axis.key])),
      radians = (axis.angle * Math.PI) / 180;
    return [210 + Math.cos(radians) * radius, 210 + Math.sin(radians) * radius];
  };
  const points = items.map((item) =>
    PROFILE_AXES.map((axis) => point(axis, item[axis.key]))
      .map(([x, y]) => x + ',' + y)
      .join(' '),
  );
  return (
    <div className="profile-visual">
      <div className="profile-chart-shell">
        <svg
          className="profile-chart"
          viewBox="-70 -6 560 432"
          role="img"
          aria-label="Six-indicator comparison: building density, population density, coverage, age profile and building count"
        >
          <defs></defs>
          {[37.5, 75, 112.5, 150].map((r, index) => (
            <circle key={r} cx="210" cy="210" r={r} className={'profile-grid-ring ring-' + (index + 1)} />
          ))}
          {PROFILE_AXES.map((axis) => {
            const radians = (axis.angle * Math.PI) / 180,
              x = 210 + Math.cos(radians) * 150,
              y = 210 + Math.sin(radians) * 150,
              labelX = 210 + Math.cos(radians) * 188,
              labelY = 210 + Math.sin(radians) * 188,
              anchor = Math.abs(Math.cos(radians)) < 0.25 ? 'middle' : Math.cos(radians) > 0 ? 'start' : 'end';
            return (
              <g key={axis.key}>
                <line x1="210" y1="210" x2={x} y2={y} className="profile-spoke" />
                <text x={labelX} y={labelY} textAnchor={anchor} className="profile-axis-label">
                  {axis.label}
                </text>
              </g>
            );
          })}
          {items.map((item, index) => (
            <polygon
              key={item.id || index}
              points={points[index]}
              className="profile-shape"
              style={{ '--profile-color': PROFILE_COLORS[index % PROFILE_COLORS.length] }}
            />
          ))}
          <circle cx="210" cy="210" r="43" className="profile-core" />
        </svg>
        <div className="profile-ring-caption">Relative scale · outer ring = highest saved value per indicator</div>
      </div>
      <div className="profile-readout">
        <div className="profile-readout-head">
          <span>Areas</span>
          <span>Measured values</span>
        </div>
        {items.map((item, index) => (
          <div className="profile-area-row" key={item.id || index}>
            <span
              className="profile-area-dot"
              style={{ '--profile-color': PROFILE_COLORS[index % PROFILE_COLORS.length] }}
            />
            <div className="profile-area-name">
              {item.name}
              <small>{Number(item.areaKm2 || 0).toFixed(2)} km² study area</small>
            </div>
            <div className="profile-values">
              <b>
                {item.densityKm2 == null ? '\u2014' : Math.round(item.densityKm2).toLocaleString('en-US')}
                <small> /km²</small>
              </b>
              <b>
                {item.populationDensity == null ? '\u2014' : Math.round(item.populationDensity).toLocaleString('en-US')}
                <small> /km²</small>
              </b>
              <b>
                {item.coveragePercent == null ? '\u2014' : item.coveragePercent.toFixed(2)}
                <small> %</small>
              </b>
              <b>
                {item.olderShare == null ? '\u2014' : item.olderShare.toFixed(1)}
                <small> %</small>
              </b>
              <b>
                {item.count == null ? '\u2014' : Number(item.count).toLocaleString('en-US')}
                <small> bldgs</small>
              </b>
              <b>
                {item.youthShare == null ? '\u2014' : item.youthShare.toFixed(1)}
                <small> %</small>
              </b>
            </div>
          </div>
        ))}
        <div className="profile-value-labels">
          <span>Building density</span>
          <span>Population density</span>
          <span>Coverage</span>
          <span>Age 65+</span>
          <span>Buildings</span>
          <span>Age 0–19</span>
        </div>
        <p>
          Demographic values are WorldPop model estimates at roughly 100 m resolution. Chart axes compare saved areas;
          values retain their original units.
        </p>
      </div>
    </div>
  );
}
export function DataSourceCard({
  number,
  title,
  provider,
  description,
  meta,
  status,
  action,
  sourceId,
  disabled = false,
  available = false,
  children,
}) {
  const record = getSourceRecord(sourceId);
  return (
    <article className={`source-card${available ? ' source-card-live' : ''}`}>
      <div className="source-card-head">
        <h4>{title}</h4>
        <span className={`source-status${available ? ' is-live' : ''}`}>{status}</span>
      </div>
      <div className="source-provider">{provider}</div>
      <p>{description}</p>
      {meta && <div className="source-meta">{meta}</div>}
      {children && <div className="source-extra">{children}</div>}
      {record && (
        <details className="source-citation">
          <summary>
            Source details{' '}
            <span>
              {record.integration === 'connector'
                ? 'Connector in app'
                : record.integration === 'catalog'
                  ? 'Catalogue only'
                  : 'Planned'}
            </span>
          </summary>
          <div className="source-citation-grid">
            <div>
              <small>Coverage</small>
              <b>{record.coverage}</b>
            </div>
            <div>
              <small>Reference</small>
              <b>{record.reference}</b>
            </div>
            <div>
              <small>Resolution</small>
              <b>{record.resolution}</b>
            </div>
            <div>
              <small>Access</small>
              <b>{record.access}</b>
            </div>
            <div>
              <small>License</small>
              <b>{record.license}</b>
            </div>
            <div>
              <small>Connection</small>
              <b>{sourceIntegrationLabels[record.integration]}</b>
            </div>
          </div>
          <p className="source-caveat">{record.caveat}</p>
          <a href={record.url} target="_blank" rel="noreferrer">
            Open source record <Icon name="external" size={13} />
          </a>
        </details>
      )}
      {action && (
        <div className="source-action">
          {React.cloneElement(action, action.type === 'button' ? { disabled: disabled || action.props.disabled } : {})}
        </div>
      )}
    </article>
  );
}
export function LayerControls({ layer, expanded, onExpand, onToggle, onRemove, onUpdate, onMove }) {
  const color = layerColor(layer),
    opacity = Math.round(layerOpacity(layer) * 100),
    source = getSourceRecord(layer.sourceId);
  return (
    <>
      <div className="layerrow">
        <button
          className={'eye ' + (layer.visible ? 'on' : '')}
          onClick={() => onToggle(layer.id)}
          aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
        >
          <Icon name={layer.visible ? 'eye' : 'eyeOff'} size={16} />
        </button>
        <span className="layer-swatch" style={{ '--layer-color': color }} />
        <button className="layername layername-button" onClick={() => onExpand(layer.id)} aria-expanded={expanded}>
          <b>{layer.name}</b>
          <small>{layer.source}</small>
        </button>
        <button
          className="layer-tool"
          onClick={() => onExpand(layer.id)}
          aria-label="Layer style"
          aria-expanded={expanded}
        >
          <Icon name={expanded ? 'chevronUp' : 'sliders'} size={16} />
        </button>
        <button className="remove" onClick={() => onRemove(layer.id)} aria-label="Remove layer">
          <Icon name="close" size={16} />
        </button>
      </div>
      {expanded && (
        <div className="layer-editor">
          <div className="layer-editor-top">
            <b>Layer style</b>
            <div>
              <button onClick={() => onMove(layer.id, -1)} aria-label="Move down">
                <Icon name="chevronDown" size={14} />
              </button>
              <button onClick={() => onMove(layer.id, 1)} aria-label="Move up">
                <Icon name="chevronUp" size={14} />
              </button>
            </div>
          </div>
          {layer.theme === 'dem-grid' ? (
            <>
              <label>
                Map view{' '}
                <select
                  value={layer.style?.demView || layer.displayMode || 'elevation'}
                  onChange={(event) => onUpdate(layer.id, { demView: event.target.value })}
                >
                  <option value="elevation">Elevation</option>
                  <option value="slope">Slope</option>
                  <option value="aspect">Aspect</option>
                  <option value="hillshade">Hillshade</option>
                </select>
              </label>
              <label>
                Palette{' '}
                <select
                  value={layer.style?.palette || 'terrain'}
                  onChange={(event) => onUpdate(layer.id, { palette: event.target.value })}
                >
                  <option value="terrain">Terrain</option>
                  <option value="viridis">Viridis</option>
                </select>
              </label>
            </>
          ) : (
            <label>
              Color{' '}
              <input
                type="color"
                disabled={!!layer.remoteLayer}
                value={color}
                onChange={(event) => onUpdate(layer.id, { color: event.target.value })}
              />
            </label>
          )}
          <label>
            Opacity <span>{opacity}%</span>
            <input
              type="range"
              min="10"
              max="100"
              value={opacity}
              onChange={(event) => onUpdate(layer.id, { opacity: Number(event.target.value) })}
            />
          </label>
          {source && (
            <div className="layer-provenance">
              <b>Data provenance</b>
              <span>{source.provider}</span>
              <span>
                {source.reference} · {source.resolution}
              </span>
              <span>{source.coverage}</span>
              <a href={source.url} target="_blank" rel="noreferrer">
                Source and license <Icon name="external" size={13} />
              </a>
            </div>
          )}
        </div>
      )}
    </>
  );
}
export function AirQualityReadout({ layer }) {
  const p = layer?.data?.features?.[0]?.properties;
  if (!p) return null;
  return (
    <div className="air-quality-readout">
      <b>Current model estimate</b>
      <small>{p.modelTime || 'Latest available'} · CAMS</small>
      <div className="air-quality-values">
        {(p.measurements || []).map((item) => (
          <span key={item.parameter}>
            <small>{item.parameter}</small>
            <strong>
              {item.value.toLocaleString('en-US', { maximumFractionDigits: 1 })} <i>{item.unit}</i>
            </strong>
          </span>
        ))}
      </div>
      <small>Grid cell near the study area centre · approximately 11 km</small>
    </div>
  );
}
