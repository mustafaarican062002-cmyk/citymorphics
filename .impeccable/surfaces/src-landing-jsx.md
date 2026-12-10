---
version: 1
slug: "src-landing-jsx"
primary_target: "src/Landing.jsx"
related_targets: ["src/landing.css","index.html"]
---

# Landing page (/)

Mode: Persuade. Audience: urban planners, planning students and municipal analysts in Türkiye who have not used CityMorphics yet. Job: understand in one viewport that you draw an area and get sourced open-data figures for it, then open the workspace (no account needed) or create a free account. Proof on hand: real runs on the Kızılay demo window (10 Dec 2026), the in-app source catalogue, the real OSM footprints of central Kızılay. Constraints: established world (DESIGN.md), Public Sans only, lime only in dark chrome, study marks in Study Orange, no invented claims, OSM attribution visible. No questions were asked: the owner asked not to be interviewed; the dealt lead structure was taken without a decision page.

## Direction contract

THESIS: The landing page is a planning drawing sheet: a plan plate of real Kızılay footprints with the study window drawn on it, and a title block that lists what the app measured inside that window, each figure footnoted to its source. It refuses the centered hero, feature-card grid and logo wall.

OWN-WORLD: Ground #eef1ef sheet, footprints in pale grey-green, the study window as a dashed Study Orange outline, Forest Chrome bands for the top bar and the close, lime only on buttons inside those dark bands. Hairline rules (--line) divide the title block into cells like a drawing's title block. Public Sans with tabular numerals; figures in weight 550-650.

STORY: The visitor sees a real neighbourhood, sees an area being drawn on it and its buildings filling in, reads the numbers that came out with their sources, scrolls through the workspace screenshot and the source ledger, learns that accounts are free and private, and opens the workspace.

FIRST VIEWPORT: 52 px forest top bar (brand left; Sources, Sign in, lime "Open the workspace" right). Below, a two-column sheet filling the remaining height: left about 60% the plate, full bleed to the left edge and bottom, the study window centred with its area chip and a 500 m scale bar; right about 40% the title block: H1, one-paragraph lede, primary "Open the workspace" (forest) and secondary "Create a free account", then the indicator table with footnotes and the sheet line (Kızılay, Ankara · 0.51 km² · run 10 Dec 2026). On phones the plate sits above the title block at 56vh.

FORM: Drawing sheet with title block, position 5 of 7 on my ordered list (dealt lead). seed: 60f57b47 (reference unavailable as hex; key 60f57b47e73b57dfb5fdef72cd55667c printed by concept-seed). Signature interaction: on load the study window is drawn corner to corner (dashed stroke draws, corner handles appear) and the buildings inside it fill in ink, the app's draw → load mechanism in one 1.4 s moment; static under prefers-reduced-motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
