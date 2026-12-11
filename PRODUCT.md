# Product

<!-- impeccable:product-schema 1 -->

Inferred from the repository and the 2026-12-10 conversation; the owner asked not to be interviewed ("ürünü biliyoruz zaten", "BANA SORU SORMA"). Lines marked *(inferred)* were not confirmed in words.

## Platform

web

## Users

Urban planners, planning students and municipal analysts in Türkiye (Ankara first) who need quick, sourced indicators for a neighborhood-scale study area: building density, coverage, population and age profile, mobility, green cover, terrain and air quality. *(inferred from README, sample area and data sources)* They work at a desk on a laptop or desktop, often comparing several areas for a report or a meeting. *(inferred)*

## Product Purpose

CityMorphics is a browser workspace for exploring urban form: draw or pick a study area, pull open datasets for it on demand, run indicators, and compare areas side by side. Since 2026-12-10 it is a hosted product at https://city.rustapi.cloud with accounts: people save their projects (including their own imported GeoJSON/GeoPackage data) and share a read-only link. No paywall for now (owner's decision).

## Positioning

Every number is tied to a named open source with its date, resolution, licence and caveat, and unconnected sources are never shown as data. The product is honest about model estimates versus official counts. *(from README and the in-app source catalogue)*

## Operating Context

- Anonymous use works fully in the browser; an account is only needed to save and share.
- Data comes on request per study area (limits: 25 km² area, 20 corners; 5 km² for OpenStreetMap requests).
- Projects also travel as JSON files (download / open file).
- Shared projects open read-only at `/p/<token>`; a signed-in visitor can save a copy.

## Capabilities and Constraints

- Map: MapLibre GL (WebGL) on the OpenFreeMap "positron" vector basemap (OpenStreetMap data, no key). Study area drawing as rectangle or polygon. Microsoft footprint download and building analysis run in a Web Worker.
- Connectors: Microsoft building footprints, WorldPop age/sex profile, TÜİK ADNKS neighborhood population (Ankara), OSM streets/services and transit, Copernicus imperviousness and built-up WMS, Open-Meteo/CAMS air quality, Copernicus DEM GLO-90 terrain. Catalogue-only: tree cover, Urban Atlas, TÜİK SES, ABB services.
- Indicators: building count, density, clipped footprint coverage, population density, ages 0–19 / 65+, six-axis comparison profile.
- Exports: footprints GeoJSON, summary CSV, project JSON.
- Account API: Go + SQLite (`server/`); 50 MB per project, 50 projects / 500 MB per user.
- UI copy, messages, account flows and emails are English (unified 2026-12-10; proper nouns such as Kızılay, TÜİK stay as they are).

## Brand Commitments

- Name: CityMorphics, tagline "Urban planning intelligence", version 2.0.
- The block-and-dot brand mark in the top bar.
- Privacy note names RustAPI Cloud as data controller (owner, 2026-12-10).

## Evidence on Hand

- README screenshots of the existing app (GitHub user-attachments).
- Real sample area: Kızılay, Ankara.
- No customers, testimonials, usage numbers or pricing exist: never fabricate them.

## Product Principles

1. Sources first: every value shows where it came from and its limits.
2. Unavailable is never zero: missing data stays visibly missing.
3. Works without an account; the account adds saving and sharing, never gates analysis.
4. The map is the workspace; panels serve the map.

## Accessibility & Inclusion

No product-specific standard was set. Target WCAG 2.2 AA as the default floor. *(inferred)*
