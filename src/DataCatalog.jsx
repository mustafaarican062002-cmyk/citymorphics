import React, { useMemo, useState } from 'react';
import { sourceCatalog, sourceIntegrationLabels } from './data/sourceCatalog.js';
import './DataCatalog.css';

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
      <div className="catalog-overview">
        <div>
          <span className="catalog-kicker">SOURCE REGISTER / ONE VIEW</span>
          <h3>Every dataset, in context.</h3>
          <p>
            Live connectors, documented sources and unverified ideas are shown together, with their status made clear.
          </p>
        </div>
        <div className="catalog-counts">
          <span>
            <b>{counts.connector || 0}</b> live
          </span>
          <span>
            <b>{counts.catalog || 0}</b> identified
          </span>
          <span>
            <b>{counts.planned || 0}</b> to verify
          </span>
        </div>
      </div>
      <div className="catalog-toolbar">
        <label className="catalog-search">
          <span>⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search provider, theme, coverage…"
            aria-label="Search all data sources"
          />
        </label>
        <div className="catalog-filters" role="group" aria-label="Filter sources by status">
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
          <article className={`catalog-item status-${source.integration}`} key={id}>
            <div className="catalog-item-top">
              <span className="catalog-kind">{source.resolution.split(/[;·]/)[0]}</span>
              <span className={`catalog-badge ${source.integration}`}>{statusLabel[source.integration]}</span>
            </div>
            <h4>{source.provider}</h4>
            <p className="catalog-coverage">{source.coverage}</p>
            <div className="catalog-facts">
              <span>{source.reference}</span>
              <span>{source.access}</span>
            </div>
            <p className="catalog-limit">{source.caveat}</p>
            <details>
              <summary>Attribution & integration details</summary>
              <div>
                <b>License:</b> {source.license}
                <br />
                <b>Resolution:</b> {source.resolution}
                <br />
                <b>Status:</b> {sourceIntegrationLabels[source.integration]}
              </div>
            </details>
            <a href={source.url} target="_blank" rel="noreferrer">
              Open source <span>↗</span>
            </a>
          </article>
        ))}
      </div>
      {!entries.length && <p className="catalog-empty">No source matches. Try a different term or status filter.</p>}
    </div>
  );
}
