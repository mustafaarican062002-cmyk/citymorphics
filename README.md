# CityMorphics 2.0 — urban planning intelligence workspace

A browser-based urban planning workspace for exploring urban form, comparing study areas, and discovering open geospatial data. Version 2.0 refreshes the workspace UI and introduces a single source catalogue with clear coverage, date, resolution, access, licensing, integration status, and limitations for each listed dataset.

## What's new in 2.0.0

- A redesigned workspace with dedicated map, opportunity-analysis, and data-catalogue views.
- A source catalogue that explains dataset coverage, resolution, access, licensing, connection status, and limitations.
- Reusable analysis recipes, heat and renewable-energy potential layers, and expanded source metadata.
- Population age-profile visualizations and expanded WorldPop and OpenStreetMap data handling.
- Additional source-level checks for the new catalogue, analysis recipes, and population data flows.

See [CHANGELOG.md](CHANGELOG.md) for the release summary.

## Technology decisions

- **Vite + React**: small, fast local web app with a clear component entry point.
- **MapLibre GL + OpenFreeMap vector basemap** (OpenStreetMap data): WebGL map that stays smooth with thousands of footprints; internet is needed for map tiles.
- **GeoJSON**: native browser parsing.
- **GeoPackage**: browser-side reading through `@ngageoint/geopackage`; vector feature tables are imported as a single layer. This is supported in the MVP, not deferred.
- **Analysis**: pure JavaScript modules, separated from the UI; outputs are stored as `kind: result`, while imported files are `kind: user`.
- **Session storage model**: without an account, files stay in browser memory and are not uploaded to a server. Signed-in users can save projects to their account and open a read-only share link (`/p/<token>`); see `server/` (Go + SQLite) and `deploy/README.md`. Live at https://city.rustapi.cloud.

## MVP scope

Included: map centered on Kızılay, an editable real-world study window, GeoJSON and GeoPackage vector import, layer visibility/removal, platform and user data separated from analysis outputs, polygon study area drawing (maximum 20 corners and 25 km²), on-demand Microsoft building footprint retrieval, building count and density per km², clipped building footprint coverage ratio, named study areas with six-axis comparative profiles, on-demand WorldPop population and age estimates, TÜİK neighborhood population with choropleth mapping (Ankara districts), OpenStreetMap roads, selected services, transit stops and mapped route geometry for areas up to 5 km², Copernicus Imperviousness Density 2024 WMS overlay and an on-demand Impervious Built-Up 2024 layer, Open-Meteo/CAMS air-quality model estimate without an API key, project snapshots, GeoJSON export, and CSV indicator summary. The interface distinguishes connectors available in the app from official catalogue links and planned integrations; it avoids presenting unconnected sources as live map data.

Still in the catalog roadmap: zonal raster statistics for Copernicus, Copernicus Tree Cover Density map connector, automated Urban Atlas vector loading, an authoritative GTFS feed with schedules (Ankara feed not yet verified), and ABB planning/emergency service imports (service endpoints and reuse terms need checking). These are not shown as connected data yet.

Building Density counts features carrying a non-empty `building` property that intersects the drawn study-area boundary. Building Coverage Ratio clips polygon footprints to the study area and divides their summed area by the study-area area; overlapping footprint features may be counted more than once. Both calculations assume WGS84 longitude/latitude and use spherical area approximations. For projected GeoPackages, convert to WGS84 before importing.

Microsoft Global ML Building Footprints is queried by the study-area LOD 9 quadkeys for Turkey. The selected gzip GeoJSONL tiles are downloaded and clipped to the area. The Vite development server proxies requests through `/microsoft-data` to avoid browser cross-origin blocking. The dataset is licensed under CDLA Permissive 2.0; coverage and imagery vintage vary by location.

OpenStreetMap context and transit are requested by bounding box through public Overpass servers (Kumi Systems, private.coffee, overpass-api.de, then the VK Maps mirror; the last server that answered is tried first), with a 5 km² limit and a 12,000-element cap. Transit results include mapped stops and route-relation member geometries; they are not a GTFS timetable or a guarantee of complete route coverage. Coverage varies and OSM attribution must remain visible. Copernicus Imperviousness Density 2024 and Impervious Built-Up 2024 are WMS overlays above the OSM basemap; they do not replace it and currently do not calculate pixel statistics for the selected polygon. Tree Cover Density and Urban Atlas 2021 are listed with official product links but their interactive map connectors are not yet implemented. The air-quality catalog uses the no-key Open-Meteo Air Quality API backed by CAMS. It is a model estimate at one grid cell near the area centre (roughly 11 km over Europe), not a physical monitoring station or a block-level measurement. Attribution is required. OpenAQ station readings remain a possible follow-up connector and require a personal API key.

<img width="1903" height="693" alt="BuildingFootprints" src="https://github.com/user-attachments/assets/45e73bac-6610-469b-bbb3-01c21410a890" />

Terrain analysis queries the Open-Meteo Elevation API, based on Copernicus DEM GLO-90 at 90 m. The prototype targets 90 m spacing and places at most 2,500 adaptive sample cells inside the selected boundary, clips cells to the boundary, and estimates slope/aspect/hillshade from neighboring sample elevations. Treat these as neighborhood-scale indicators; they are not parcel-grade terrain measurements. The API supports up to 100 coordinates per request and requires attribution to Open-Meteo and Copernicus. The free endpoint is for non-commercial use; review current provider terms before any commercial deployment.
<img width="1906" height="825" alt="BuildingFootprints2" src="https://github.com/user-attachments/assets/5a9dd05e-22a6-4197-9a84-64222fcf5363" />

## Open-source license

The CityMorphics application code is released under the MIT License in `LICENSE`. External datasets, map tiles, fonts, APIs, and dependencies keep their own licenses and attribution requirements; the MIT license does not relicense third-party data. Source-specific terms and caveats are shown in the in-app catalogue.

Contributions, issue reports, and pull requests are welcome. The repository workflow runs the source tests and a production build for each push and pull request.

Neighborhood population totals are from TÜİK ADNKS 2025; the matching neighborhood polygons and service are supplied by Topografya and derived from OpenStreetMap, so boundaries are approximate and not official. Age and income are not published in this neighborhood dataset. The Vite development proxy fetches these data from GitHub raw; restart the development server after changing proxy configuration.
<img width="1900" height="840" alt="People1" src="https://github.com/user-attachments/assets/187d709f-a85f-40ed-b539-fe1dfaf49d33" />

## Run locally

1. Install Node.js 20 or later.
2. Run `npm install` in this directory.
3. Run `npm run dev` and open the local URL Vite prints.
4. Run `npm test` for the source-module checks, and `npm run build` to create the production bundle.
5. Accounts and saved projects need the API: `cd server && go run .` (Go 1.26; listens on 127.0.0.1:8797, data in `server/data/`). Vite proxies `/api` to it. Use `CITY_PUBLIC_URL=http://localhost:5173` locally so cookies work without HTTPS. `go test ./...` runs its checks.
<img width="1890" height="898" alt="Mobility1" src="https://github.com/user-attachments/assets/90cb0556-5cba-41f9-8183-da9d9964ccb9" />

On Windows PowerShell, use `npm.cmd` in place of `npm` if script execution policy blocks the npm PowerShell wrapper.



Internet is needed to load map tiles and reach data providers. The source connectors use Vite development proxies while running locally; a public deployment needs an equivalent server-side proxy or compatible production endpoints. Restart the dev server once after updating `vite.config.js`. Imported data and calculations remain in the current browser session.
<img width="1904" height="889" alt="Nature1" src="https://github.com/user-attachments/assets/e3343767-29c3-4c3c-b660-6712988c18bf" />

<img width="1900" height="820" alt="Enviorentment2" src="https://github.com/user-attachments/assets/531e54c6-2dc0-4992-950b-37e3125d4a92" />

WorldPop Global2 R2025A provides modeled population counts by age and sex at about 100 m resolution for 2015–2030. CityMorphics requests the 2025 age-sex profile for the current study polygon, then summarizes population density, ages 0–19, and ages 65+. These are model estimates, not official neighborhood census counts. The study-area geometry is sent to WorldPop only when the user requests estimates. Data is available under CC BY 4.0; attribution: WorldPop, University of Southampton, DOI 10.5258/SOTON/WP00841. The Vite development proxy uses `/worldpop` to reach the API.




<img width="1573" height="880" alt="Karşılaştırma1" src="https://github.com/user-attachments/assets/9a000af5-3ca9-41a4-b479-59440d40d616" />

