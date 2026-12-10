import React, { useMemo, useState } from 'react';
import { sourceCatalog, sourceIntegrationLabels } from './data/sourceCatalog.js';
import { Icon } from './icons.jsx';

const statusLabel = { connector: 'Live in map', catalog: 'Source identified', planned: 'Needs verification' };

export default function DataCatalog() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const entries = useMemo(
    () =>
      Object.entries(sourceCatalog).filter(([id, source]) => {
        const matchesFilter = filter === 'all' || source.integration === filter;
        const text = `${id} ${source.provider} ${source.coverage} ${source.resolution} ${source.caveat}`.toLowerCase();
        return matchesFilter && text.includes(query.trim().toLowerCase());
      }),
    [filter, query],
  );
  const counts = useMemo(
    () =>
      Object.keys(sourceCatalog).reduce((result, id) => {
        const status = sourceCatalog[id].integration;
        result[status] = (result[status] || 0) + 1;
        return result;
      }, {}),
    [],
  );

  return (
    <div className="data-catalog-view">
      <p className="lead">
        Every source the app knows about: live connectors, documented sources and ideas still to verify, each with its
        coverage, licence and limits.
      </p>
      <dl className="stat-list catalog-counts">
        <div>
          <dt>Live in the app</dt>
          <dd>{counts.connector || 0}</dd>
        </div>
        <div>
          <dt>Identified</dt>
          <dd>{counts.catalog || 0}</dd>
        </div>
        <div>
          <dt>To verify</dt>
          <dd>{counts.planned || 0}</dd>
        </div>
      </dl>
      <div className="catalog-toolbar">
        <input
          className="input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search provider, theme, coverage…"
          aria-label="Search all data sources"
        />
        <div className="segmented" role="group" aria-label="Filter sources by status">
          {[
            ['all', 'All'],
            ['connector', 'Live'],
            ['catalog', 'Identified'],
            ['planned', 'To verify'],
          ].map(([value, label]) => (
            <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="catalog-grid">
        {entries.map(([id, source]) => (
          <article className="source-card" key={id}>
            <div className="source-card-head">
              <h4>{source.provider}</h4>
              <span className={`source-status status-${source.integration}`}>{statusLabel[source.integration]}</span>
            </div>
            <span className="source-provider">{source.coverage}</span>
            <p>{source.caveat}</p>
            <small className="source-meta">
              {source.resolution} · {source.access}
            </small>
            <details className="catalog-details">
              <summary>Licence & reference</summary>
              <p>
                {source.license}
                <br />
                {source.reference}
                <br />
                {sourceIntegrationLabels[source.integration]}
              </p>
            </details>
            <a className="btn ghost" href={source.url} target="_blank" rel="noreferrer">
              Open source <Icon name="external" size={14} />
            </a>
          </article>
        ))}
      </div>
      {!entries.length && <p className="empty">No source matches. Try another term or status.</p>}
    </div>
  );
}
