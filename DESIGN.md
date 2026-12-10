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

<!-- impeccable:design-map -->
Name: CityMorphics
Colors: primary: rail #10241d; secondary: accent #d4e36b; tertiary: study #df805e; neutral: ground #eef1ef; primary: rail-hover #1a3329; primary: rail-active #24443a; primary: rail-ink #b9cec3 (+12 more in the sidecar)
Fonts: Public Sans (headline, title, body, label, rail-label, figure)
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 20px
Radius: sm 6px, md 8px, lg 12px, sheet 14px, pill 999px
North Star: "The Map Is the Desk"
Rules:
- The Chrome-Only Lime Rule. Lime appears in the dark chrome (top-bar Save, active rail icon, count badge, brandmark).
- The Survives-the-Tiles Rule. Anything drawn on the map in the product's own voice (study area, draw preview, handles, default point fills) is Study Orange, not the brand accent.
- The One Family Rule. Public Sans with `font-variant-numeric: tabular-nums` set on the root carries all figures.
- The Sentence Case Rule. Labels, headings and buttons are sentence case at normal tracking.
- The Map Gets the Remainder Rule. Chrome has fixed sizes (52 / 72 / 360 / 36); the map takes everything left, edge to edge, with no gutter or frame.
- The Floats-Only Rule. If it does not sit above the map or the page, it has no shadow.
Elevation:
- Float: 0 4px 14px rgba(16, 36, 29, .14), 0 1px 3px rgba(16, 36, 29, .10)
- Dialog: 0 24px 60px rgba(16, 36, 29, .25)
- Sheet: 0 -10px 30px rgba(16, 36, 29, .18)
- Segment lift: 0 1px 2px rgba(16, 36, 29, .12)
Don't:
- Don't put lime on white surfaces or use it for map drawing; it disappears on OSM tiles.
- Don't introduce a monospace or second display face for numbers or headings.
- Don't add eyebrow or kicker labels above headings, or number sections.
- Don't use glyph or emoji characters as icons.
- Don't shadow docked panels, cards or rows; shadows are for floating controls, the dialog and the mobile sheet only.
- Don't add tracked uppercase labels.
Do:
- Do keep the chrome sizes fixed (52px top bar, 72px rail, 360px panel, 36px status strip) and give the map the rest.
- Do use Survey Lime only in the dark chrome; use Forest Chrome for primary buttons inside panels and dialogs.
- Do draw the study area and the product's own map marks in Study Orange (#df805e).
- Do set figures in Public Sans with tabular numerals, and show "—" for missing values, never zero.
- (+3 more)
Full: .impeccable/design-full.md (read a section when you need its detail)
