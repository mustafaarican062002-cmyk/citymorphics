---
version: 1
slug: "src-main-jsx"
primary_target: "src/main.jsx"
related_targets: ["src/style.css","src/account.jsx"]
---

# Surface: CityMorphics workspace (src/main.jsx)

Mode: Operate. Audience: planners and analysts at a desk building and comparing study areas (PRODUCT.md). Task: pick or draw an area, load sources, run indicators, compare, save/share. Constraint: every existing function, connector, state and copy fact stays; anonymous use stays ungated.

User's words (2026-12-10): "SAAS gibi layoutu düzenleyelim tasarım revizasyonu yapalım ürünü biliyoruz zaten" — the familiar SaaS app shell was asked for in plain words, so the category standard is the commitment, played straight at the craft level of Felt, Mapbox Studio and Linear (my choice of references; the user asked not to be questioned).

## Direction contract

THESIS: The map is the workspace and everything else is a tool around it. Refuses the current long scrolling page where a marketing hero, the map, a catalogue and results stack vertically and the map is one block among many.

OWN-WORLD: Deep CityMorphics green rail (#10241d) and white work panels on a cool grey ground; one accent, the brand lime (#d4e36b), for the primary action and the active rail item; the study area is drawn in a warm orange (#df805e) because lime disappears on light OSM tiles; state colours only for errors and warnings. Public Sans (the civic, US-government-commissioned face) for all UI with tabular numerals for measurements; no monospace. Authored 1.75-stroke SVG icons, 8 px radius, hairline borders, soft offset shadows on floating map controls only.

STORY: A visitor sees the city map at full size, understands the five tools on the rail (Layers, Area, Data, Analysis, Compare), starts from Kızılay or draws an area, loads sources from the Data panel, reads indicators in Analysis, then saves or shares from the top bar.

FIRST VIEWPORT: 52 px top bar (mark + "CityMorphics", project breadcrumb with save state, Open file / Download, primary Save, account). 72 px green rail on the left (wide enough for 11 px labels such as "Analysis" and "Compare"). 360 px white panel next to it, open on Area when no area exists. Map fills the rest edge to edge. A 36 px status strip runs along the map's bottom edge. The primary action is the lime Save button in the top bar; inside the Area panel it is "Start from Kızılay".

FORM: category canon (SaaS map app shell), position 1 of 1; seed: none (pinned) — "SAAS gibi layoutu düzenleyelim". Signature move: the status strip drawn like a cartographic scale bar — alternating black/white ticks with their true ground length (updated on zoom), then the active area name, its km², the visible layer count and the loaded source names.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
