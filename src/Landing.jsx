import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { Icon } from './icons.jsx';
import { sourceCatalog } from './data/sourceCatalog.js';
import './style.css';
import './landing.css';

// Figures from real runs on the Kızılay demo window, 10 Dec 2026. Update them together with the date.
const SHEET = [
  { label: 'Building footprints', value: '475', note: 1 },
  { label: 'Mean height', value: '21.4 m', detail: '215 buildings with height data', note: 1 },
  { label: 'Residents, 2025 estimate', value: '8,946', note: 2 },
  { label: 'Change since 2015', value: '+10.1 %', detail: 'from 8,124', note: 2 },
  { label: 'Transit stops', value: '67', note: 1 },
  { label: 'Solar resource', value: '4.74 kWh/m²', detail: 'per day, ERA5 mean', note: 3 },
];
const NOTES = [
  'OpenStreetMap contributors, ODbL. Queried 10 Dec 2026; mapped coverage varies.',
  'WorldPop Global2, 100 m grid, CC BY 4.0. A modelled estimate, not a census count.',
  'ERA5 reanalysis via Open-Meteo, about 25 km grid, CC BY 4.0. Sampled at the area centre.',
];
const LEDGER = [
  'microsoft-buildings',
  'worldpop-profile',
  'openstreetmap-context',
  'tuik-neighborhoods',
  'dem-elevation',
  'cams-air-quality',
  'open-meteo-renewable-profile',
  'copernicus-imperviousness-2024',
];
const TOOLS = [
  {
    icon: 'area',
    name: 'Area',
    text: 'Draw a rectangle or polygon up to 25 km², or start from the Kızılay sample. Nothing is fetched before you choose an area.',
  },
  {
    icon: 'data',
    name: 'Data',
    text: 'Load building footprints, population, transit, terrain, air quality and energy resources for that area only, or import your own GeoJSON and GeoPackage files.',
  },
  {
    icon: 'analysis',
    name: 'Analysis',
    text: 'Building density and coverage, age profile, heat and flood screening, service availability per resident, each with its method and limits.',
  },
  {
    icon: 'compare',
    name: 'Compare',
    text: 'Every area you analyse becomes a six-axis signature, so neighbourhoods sit side by side on the same chart.',
  },
];

function Brand() {
  return (
    <a className="brand" href="/" aria-label="CityMorphics home">
      <span className="brandmark" aria-hidden="true">
        <svg viewBox="0 0 40 40">
          <path d="M5 7h12v12H5zM21 7h14v6H21zM21 17h6v16h-6zM11 23h8v10h-8zM30 17h5v16h-5z" />
          <circle cx="8" cy="31" r="3" />
        </svg>
      </span>
      <span className="brandname">CityMorphics</span>
    </a>
  );
}

function Plate() {
  return (
    <figure className="plate" aria-labelledby="plate-caption">
      <div className="plate-sheet">
        <img
          className="plate-base"
          src="/landing/kizilay-plate.svg"
          alt="Building footprints of central Kızılay, Ankara, with the study window outlined"
          width="1600"
          height="1138"
        />
        <img className="plate-inside" src="/landing/kizilay-window.svg" alt="" width="1600" height="1138" />
        <div className="plate-window" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <span className="plate-chip">Study window · 0.51 km²</span>
        </div>
        <div className="plate-scale" aria-hidden="true">
          <span className="scalebar">
            <i />
            <i />
            <i />
            <i />
          </span>
          500 m
        </div>
      </div>
      <figcaption id="plate-caption" className="plate-caption">
        Kızılay, Ankara · 3,751 footprints · © OpenStreetMap contributors
      </figcaption>
    </figure>
  );
}

function Landing() {
  const [me, setMe] = useState(null);
  useEffect(() => {
    api('GET', '/me')
      .then(setMe)
      .catch(() => {});
  }, []);
  const live = Object.values(sourceCatalog).filter((s) => s.integration === 'connector').length;
  const listed = Object.keys(sourceCatalog).length;

  return (
    <div className="landing">
      <header className="lp-top">
        <Brand />
        <nav className="lp-nav" aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#sources">Sources</a>
          <a href="#accounts">Accounts</a>
        </nav>
        <div className="lp-top-actions">
          {me ? (
            <a className="btn ghost lp-dark-ghost" href="/app#/projects">
              My projects
            </a>
          ) : (
            <a className="btn ghost lp-dark-ghost" href="/app#/login">
              Sign in
            </a>
          )}
          <a className="btn primary" href="/app">
            Open the workspace
          </a>
        </div>
      </header>

      <main>
        <section className="sheet" aria-labelledby="lp-title">
          <Plate />
          <div className="titleblock">
            <h1 id="lp-title">Draw a study area. Get numbers you can source.</h1>
            <p className="lp-lede">
              CityMorphics loads open building, population, transit, terrain and climate data for the neighbourhood you
              outline, right in the browser, and says where every figure comes from and how far to trust it.
            </p>
            <div className="lp-cta">
              <a className="btn lp-solid" href="/app">
                Open the workspace <Icon name="arrowRight" size={16} />
              </a>
              {!me && (
                <a className="btn secondary" href="/app#/signup">
                  Create a free account
                </a>
              )}
            </div>
            <p className="lp-small">No account needed to explore. Sign up to save projects and share links.</p>

            <table className="tb-table">
              <caption>
                <div className="tb-cap">
                  <span>Sample sheet: Kızılay, Ankara</span>
                  <span>0.51 km² · run 10 Dec 2026</span>
                </div>
              </caption>
              <tbody>
                {SHEET.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">
                      {row.label}
                      {row.detail && <small>{row.detail}</small>}
                    </th>
                    <td>
                      {row.value}
                      <sup>{row.note}</sup>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ol className="tb-notes">
              {NOTES.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ol>
          </div>
        </section>

        <section id="how" className="lp-band lp-how" aria-labelledby="how-title">
          <div className="lp-wrap">
            <h2 id="how-title">One workspace, four tools, the map in the middle</h2>
            <p className="lp-section-lede">
              The tool rail on the left of the workspace is the whole method. Every step works on the area you drew.
            </p>
            <figure className="lp-shot">
              <img
                src="/landing/workspace.webp"
                alt="The CityMorphics workspace with the Kızılay study area, OpenStreetMap building footprints and the analysis panel open"
                width="1568"
                height="705"
                loading="lazy"
              />
            </figure>
            <ul className="lp-tools">
              {TOOLS.map((tool) => (
                <li key={tool.name}>
                  <span className="lp-tool-icon" aria-hidden="true">
                    <Icon name={tool.icon} size={20} />
                  </span>
                  <h3>{tool.name}</h3>
                  <p>{tool.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="sources" className="lp-band" aria-labelledby="sources-title">
          <div className="lp-wrap">
            <h2 id="sources-title">Every number names its source</h2>
            <p className="lp-section-lede">
              {live} open sources are connected and {listed} are documented in the in-app catalogue, each with its
              coverage, resolution, licence and caveat. A source that is not connected is never shown as data.
            </p>
            <div className="lp-ledger-scroll">
              <table className="lp-ledger">
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col">What you get</th>
                    <th scope="col">Coverage</th>
                    <th scope="col">Licence</th>
                  </tr>
                </thead>
                <tbody>
                  {LEDGER.map((id) => {
                    const s = sourceCatalog[id];
                    return (
                      <tr key={id}>
                        <th scope="row">
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {s.provider}
                          </a>
                        </th>
                        <td>{s.resolution}</td>
                        <td>{s.coverage}</td>
                        <td>{s.license}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section id="accounts" className="lp-band lp-accounts" aria-labelledby="accounts-title">
          <div className="lp-wrap lp-split">
            <div>
              <h2 id="accounts-title">Free accounts, private by default</h2>
              <p className="lp-section-lede">
                There is no paywall. An account keeps your studies in one place and lets you hand them to colleagues.
              </p>
            </div>
            <dl className="lp-facts">
              <div>
                <dt>Save projects</dt>
                <dd>Study areas, loaded layers and your own imported GeoJSON or GeoPackage files.</dd>
              </div>
              <div>
                <dt>Share a read-only link</dt>
                <dd>Anyone with the link can view the study; turn the link off at any time.</dd>
              </div>
              <div>
                <dt>Your data stays yours</dt>
                <dd>Projects are visible only to you unless you share them. Deleting the account deletes them.</dd>
              </div>
              <div>
                <dt>Hosted by RustAPI Cloud</dt>
                <dd>
                  Data providers are asked only about the area you load. <a href="/app#/privacy">Privacy note</a>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="lp-close" aria-labelledby="close-title">
          <div className="lp-wrap">
            <h2 id="close-title">Start with Kızılay, then draw your own area.</h2>
            <div className="lp-cta">
              <a className="btn primary" href="/app">
                Open the workspace <Icon name="arrowRight" size={16} />
              </a>
              {!me && (
                <a className="btn ghost lp-dark-ghost" href="/app#/signup">
                  Create a free account
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <span>CityMorphics · hosted by RustAPI Cloud</span>
          <a href="/app#/privacy">Privacy note</a>
          <span>Map data © OpenStreetMap contributors</span>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Landing />);
