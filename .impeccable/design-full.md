---
name: CityMorphics
description: Urban planning intelligence. A map-first browser workspace for sourced, neighborhood-scale indicators.
colors:
  rail: "#10241d"
  rail-hover: "#1a3329"
  rail-active: "#24443a"
  rail-ink: "#b9cec3"
  accent: "#d4e36b"
  accent-hover: "#e2ee8f"
  ground: "#eef1ef"
  surface: "#ffffff"
  surface-2: "#f5f7f6"
  line: "#e0e6e2"
  line-strong: "#c9d2cc"
  ink: "#13201a"
  ink-2: "#3f4f47"
  muted: "#5f6e66"
  green: "#2a6a52"
  danger: "#b0402a"
  warn-bg: "#fff6d8"
  warn-ink: "#5c4a08"
  study: "#df805e"
typography:
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 650
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 650
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
  rail-label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "11px"
    fontWeight: 500
  figure:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 550
    fontFeature: "tnum"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  sheet: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.rail}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-panel-primary:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "34px"
  button-panel-primary-hover:
    backgroundColor: "{colors.rail-active}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "34px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "34px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "7px 10px"
    height: "36px"
  rail-item:
    backgroundColor: "transparent"
    textColor: "{colors.rail-ink}"
    typography: "{typography.rail-label}"
    rounded: "{rounded.md}"
    padding: "9px 2px 7px"
  rail-item-active:
    backgroundColor: "{colors.rail-active}"
    textColor: "{colors.surface}"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "0 11px"
    height: "30px"
  chip-active:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.surface}"
  panel:
    backgroundColor: "{colors.surface}"
    width: "360px"
  statusbar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    height: "36px"
---

# Design System: CityMorphics

## Overview

**Creative North Star: "The Map Is the Desk"**

CityMorphics is a working tool, not a brochure. The city map fills every pixel the chrome does not need, and everything else is an instrument laid around it: a deep green top bar and tool rail, one white work panel, and a thin status strip along the map's bottom edge that reads like a cartographic scale bar. The register is the familiar SaaS app shell, played straight at the craft level of a serious map editor: dense, quiet, legible at a glance, with numbers that line up.

Color is almost entirely structural. The green chrome frames, the cool grey ground recedes, white panels hold work, and a single lime accent marks the one action that matters in the chrome. Inside the map, the study area is drawn in warm orange because it has to survive on the light OpenFreeMap basemap. Depth is flat except where something genuinely floats over the map.

**Key Characteristics:**
- Map-first grid: 52 px top bar, 72 px rail, 360 px panel, map edge to edge, 36 px status strip.
- One family (Public Sans, self-hosted) with tabular numerals everywhere; no monospace for figures.
- One accent, lime, rationed to the chrome: the top-bar Save action and the active rail icon.
- Flat surfaces with hairline borders; shadows only on controls that float above the map.
- Authored 24-unit, 1.75-stroke SVG icons; no glyph or emoji icons.

## Colors

A deep forest-green chrome around cool grey and white work surfaces, with one lime spark and one warm map-drawing orange.

### Primary
- **Forest Chrome** (rail): background of the top bar and tool rail, the mobile bottom rail, the map notice, active theme chips, and primary buttons inside panels and dialogs. It is the brand's body color.
- **Chrome Hover / Chrome Active** (rail-hover, rail-active): rail item hover and active fills; also the hover of in-panel primary buttons and the account avatar fill.
- **Chrome Ink** (rail-ink): default rail labels and icons, breadcrumb root, unsaved state pill on the dark chrome.

### Secondary
- **Survey Lime** (accent, hover accent-hover): the top-bar Save button, the active rail item's icon, the rail count badge, the brandmark tile, the "In your account" save pill (on a 12% lime tint), dark-chrome focus rings and text selection. Text on lime is always Forest Chrome.

### Tertiary
- **Study Orange** (study): the study-area stroke (dashed, with a pale fill), draw previews, edit handles, the legend's area swatch, and default fills for point layers. It exists because lime vanishes on light OSM tiles.

### Neutral
- **Cool Ground** (ground): app background behind the shell.
- **Paper** (surface) and **Mist** (surface-2): panels, cards, status strip; Mist for inset blocks, empty states, segmented tracks and hover fills.
- **Hairline / Firm Hairline** (line, line-strong): panel dividers, card borders, row rules; input and secondary-button borders.
- **Ink / Ink Two / Muted** (ink, ink-2, muted): primary text; body and labels; hints, metadata, placeholders.
- **Field Green** (green): links, focus ring on light surfaces, visible-layer eye, measure track fill, live source status, selected project border.
- **Danger** (danger), **Caution Paper / Caution Ink** (warn-bg, warn-ink): errors and over-limit states; notices and the shared-project banner. State colors appear only for state.

### Named Rules
**The Chrome-Only Lime Rule.** Lime appears in the dark chrome (top-bar Save, active rail icon, count badge, brandmark). Inside white panels, dialogs and the draw card, primary buttons are Forest Chrome with white text. Lime on white is never used.

**The Survives-the-Tiles Rule.** Anything drawn on the map in the product's own voice (study area, draw preview, handles, default point fills) is Study Orange, not the brand accent.

## Typography

**Body Font:** Public Sans (self-hosted variable woff2, 100–900, latin + latin-ext), with ui-sans-serif, system-ui, Segoe UI, Roboto fallbacks.

**Character:** A civic, government-commissioned sans used for every role. Hierarchy comes from weight (400 / 550 / 600 / 650) and small size steps, not from a second family.

### Hierarchy
- **Headline** (650, 16px, -0.01em): panel titles and dialog titles.
- **Title** (650, 13px): section headings inside panels; 14–15px for card and theme headings.
- **Body** (400, 14px, 1.45): base text; leads at 14px / 1.55; card copy and hints step down to 13px and 12px.
- **Label** (600, 12px): field labels in ink-2. Buttons use 550 at 13px.
- **Rail Label** (500, 11px): the tool name under each rail icon (10px on the mobile bottom rail).
- **Figure** (550, 18px, tabular): key statistic values and the live draw measurement; regular stats at 15px / 550.

### Named Rules
**The One Family Rule.** Public Sans with `font-variant-numeric: tabular-nums` set on the root carries all figures. The mono token aliases the UI font; columns align through tabular numerals, not a monospace face. (Inline `code` in method notes is the single exception.)

**The Sentence Case Rule.** Labels, headings and buttons are sentence case at normal tracking. No tracked uppercase labels.

## Layout

The shell is a CSS grid filling the dynamic viewport with no page scroll: a 52 px top bar across the full width; below it a 72 px rail, an optional 360 px panel, and the map stage. The stage is its own grid: an optional banner row, the map (fills the rest), and a 36 px status strip. Panels scroll internally (`panel-body` padding 18px 20px 28px, 14 px gap between blocks); the map never scrolls with them.

Spacing runs on small steps: 4 and 8 px between related items, 12–14 px inside cards and between panel blocks, 16–20 px for panel and dialog padding. Floating map controls sit 14 px from the map edges.

Responsive behavior:
- **Up to 1100px:** the brand block shrinks to content and the breadcrumb root and separator hide.
- **Up to 860px:** the panel narrows to 320px, top-bar ghost buttons drop their text, the wordmark hides.
- **Below 680px:** the rail moves to a 60 px bottom bar (items spread evenly, safe-area padding); the panel becomes a fixed bottom sheet above it (max 62dvh, 14px top corners, upward shadow); the legend, save pill, account email and source list in the status strip hide; zoom controls move to the top right.

### Named Rules
**The Map Gets the Remainder Rule.** Chrome has fixed sizes (52 / 72 / 360 / 36); the map takes everything left, edge to edge, with no gutter or frame.

## Elevation & Depth

Flat by default. The shell, panels, cards, rows and status strip separate by tone (ground, Paper, Mist) and 1px hairlines, never shadows. Shadow is reserved for things that float over the map or over the page: the legend, the draw card, the map notice, MapLibre zoom controls and popups, the account menu. The two larger shadows belong to the modal dialog and the mobile bottom sheet.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 4px 14px rgba(16, 36, 29, .14), 0 1px 3px rgba(16, 36, 29, .10)`): every floating map control and the account dropdown.
- **Dialog** (`box-shadow: 0 24px 60px rgba(16, 36, 29, .25)`, backdrop `rgba(16, 36, 29, .45)`): the account modal only.
- **Sheet** (`box-shadow: 0 -10px 30px rgba(16, 36, 29, .18)`): the mobile bottom-sheet panel only.
- **Segment lift** (`box-shadow: 0 1px 2px rgba(16, 36, 29, .12)`): the active option in a segmented control.

### Named Rules
**The Floats-Only Rule.** If it does not sit above the map or the page, it has no shadow. Docked panels and cards use a hairline instead.

## Shapes

Gently curved, consistent corners: 8px (rounded.md) on buttons, inputs, cards, rail items, notices and floating controls; 6px for small inner controls (segment options, layer row tools, menu items); 12px for the modal dialog; 14px top corners on the mobile bottom sheet; full pills only for status pills, counts and theme chips. Borders are 1px hairlines; empty states and the import dropzone use a dashed Firm Hairline. The brandmark sits on a 30px lime tile with 7px corners.

Icons are an authored set on a 24-unit grid with 1.75 stroke, round caps and joins, drawn in `currentColor` at 16–20px.

## Components

### Buttons
- **Shape:** gently curved (8px), 34px tall (38px for full-width block buttons), 13px / 550 text, 7px icon gap.
- **Primary (chrome):** Survey Lime with Forest Chrome text; hover lightens to accent-hover. Used for Save in the top bar.
- **Primary (in panels, dialogs, draw card):** Forest Chrome with white text; hover to rail-active.
- **Secondary:** Paper with a Firm Hairline border and Ink text; hover to Mist with a slightly darker border. Used for "Draw a study area" and next-step links.
- **Ghost:** transparent, Ink Two text, Mist hover; on the dark chrome it is near-white with a 9% white hover.
- **Icon button:** 32px square, Muted icon, Mist hover.
- **Danger:** Danger fill, white text.
- **States:** transitions of 0.15s on background, border and color; disabled at 50% opacity; focus is a 2px Field Green outline at 2px offset (lime on the dark chrome).

### Chips
- **Theme tabs:** 30px pills with a Firm Hairline border on Paper, Ink Two text; active fills Forest Chrome with white text.
- **Status pills:** 11–12px pills on Mist; live sources tint pale green with Field Green text.
- **Segmented control:** Mist track with hairline border; the active option is Paper with the segment lift.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** Paper for source cards and stat lists; Mist for area cards, layer editors, context lines and empty states.
- **Shadow Strategy:** none (see Elevation).
- **Border:** 1px Hairline; key statistic rows get a pale lime-tinted fill with an 18px Forest Chrome figure.
- **Internal Padding:** 12–14px.

### Inputs / Fields
- **Style:** Paper, 1px Firm Hairline, 8px corners, 36px tall, 14px text, Muted placeholder; labels above at 12px / 600 in Ink Two.
- **Focus:** 2px Field Green outline flush to the field and a Field Green border.
- **Range and color inputs** use `accent-color` Field Green and 6px-cornered swatches.

### Navigation
- **Top bar:** Forest Chrome, brandmark and wordmark, a breadcrumb (root in Chrome Ink, slash separator, bold project name, save-state pill), then ghost actions, Save and the account menu.
- **Tool rail:** five items (Layers, Area, Data, Analysis, Compare), each a 20px icon over an 11px label; hover fills rail-hover; active fills rail-active with white text and a lime icon; a lime count badge sits top right. Clicking the active item closes its panel.
- **Panel:** 52px header with a 16px / 650 title and a close icon button, then a scrolling body.
- **Mobile:** rail becomes the bottom bar; the panel becomes a bottom sheet.

### Scale-Bar Status Strip (signature)
A 36px Paper strip along the bottom of the map. It opens with a true cartographic scale bar (alternating Ink and Paper 14px ticks in a 1px Ink frame, 6px tall) labelled with its real ground length and updated on zoom, then the active area name and its km² (a button that opens the Area panel), the visible layer count, and the loaded source names, separated by 1px Firm Hairline ticks.

### Floating Map Controls
Legend (bottom left, 96% white), draw card (top right, 300px, with a live area readout and a limit track that turns Danger over 25 km²), map notice (top center, Forest Chrome), and MapLibre zoom controls all share 8px corners, hairline borders and the Float shadow.

## Do's and Don'ts

### Do:
- **Do** keep the chrome sizes fixed (52px top bar, 72px rail, 360px panel, 36px status strip) and give the map the rest.
- **Do** use Survey Lime only in the dark chrome; use Forest Chrome for primary buttons inside panels and dialogs.
- **Do** draw the study area and the product's own map marks in Study Orange (#df805e).
- **Do** set figures in Public Sans with tabular numerals, and show "—" for missing values, never zero.
- **Do** use the authored 1.75-stroke SVG icon set at 16–20px in `currentColor`; add new icons to it on the same grid.
- **Do** separate docked surfaces with tone and 1px hairlines, and keep 8px corners.
- **Do** move the rail to the bottom and turn panels into a bottom sheet below 680px.

### Don't:
- **Don't** put lime on white surfaces or use it for map drawing; it disappears on OSM tiles.
- **Don't** introduce a monospace or second display face for numbers or headings.
- **Don't** add eyebrow or kicker labels above headings, or number sections.
- **Don't** use glyph or emoji characters as icons.
- **Don't** shadow docked panels, cards or rows; shadows are for floating controls, the dialog and the mobile sheet only.
- **Don't** add tracked uppercase labels.
