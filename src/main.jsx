import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { readVectorFile } from "./data/importers.js";
import { asBuildingFeature, fetchMicrosoftBuildings } from "./data/microsoftBuildings.js";
import { kizilayStudyArea } from "./data/realAreas.js";
import { countBuildings, geometryIntersectsArea } from "./core/analysis.js";
import { polygonAreaKm2 } from "./core/geo.js";
import { calculateBuildingCoverage } from "./core/coverage.js";
import { fetchAnkaraDistricts, fetchDistrictNeighborhoods, getDensityBreaks, neighborhoodDensity } from "./data/neighborhoodPopulation.js";
import { fetchWorldPopProfile } from "./data/worldpop.js";
import { fetchAreaContext } from "./data/openstreetmap.js";
import { fetchTransitData } from "./data/transit.js";
import { fetchAirQualityEstimate } from "./data/airQuality.js";
import { fetchElevationGrid } from "./data/elevation.js";
import { findImperviousness2024Layer, findImperviousBuiltUp2024Layer } from "./data/copernicus.js";
import { getSourceRecord, sourceIntegrationLabels } from "./data/sourceCatalog.js";
import { AccountBar } from "./account.jsx";
import { Icon } from "./icons.jsx";
import { api, errorText } from "./api.js";
import "./style.css";
const createId = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const MAX_STUDY_AREA_KM2 = 25, MAX_STUDY_AREA_VERTICES = 20;
const PROFILE_AXES = [{ key: "densityKm2", label: "BLDG DENSITY", angle: -90 }, { key: "populationDensity", label: "POP. DENSITY", angle: -30 }, { key: "coveragePercent", label: "COVERAGE", angle: 30 }, { key: "olderShare", label: "AGE 65+", angle: 90 }, { key: "count", label: "BUILDINGS", angle: 150 }, { key: "youthShare", label: "AGE 0\u201319", angle: 210 }];
const PROFILE_COLORS = ["#c6df65", "#58b7a2", "#e98668", "#7e9fe0", "#d4a762", "#9b82c6"];
function demColor(properties = {}, summary = {}, mode = "elevation", palette = "terrain") {
  const p = properties || {};
  if (mode === "hillshade") {
    const value = Math.round(Number(p.hillshade) || 0);
    return `rgb(${value},${value},${value})`;
  }
  if (mode === "aspect") {
    const colors2 = ["#d84a4a", "#d68935", "#d8c947", "#6bb655", "#43aaa2", "#477fbd", "#8068b5", "#bd579e"];
    return colors2[Math.floor(((Number(p.aspectDeg) || 0) + 22.5) % 360 / 45)];
  }
  if (mode === "slope") {
    const value = Number(p.slopeDeg) || 0;
    return value < 5 ? "#2d8b70" : value < 15 ? "#b4cf65" : value < 30 ? "#f0bd55" : value < 45 ? "#e47f52" : "#b93f49";
  }
  const min = Number(summary.minElevation) || 0, max = Number(summary.maxElevation) || min + 1, t = Math.max(0, Math.min(0.999, (Number(p.elevation) - min) / Math.max(1, max - min))), colors = palette === "viridis" ? ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"] : ["#315b8a", "#58a5b0", "#d8df9a", "#e6a65a", "#a94d44"], index = Math.floor(t * (colors.length - 1));
  return colors[index];
}
function UrbanProfileChart({ items }) {
  const maxValues = Object.fromEntries(PROFILE_AXES.map((axis) => [axis.key, Math.max(1, ...items.map((item) => Number(item[axis.key]) || 0))]));
  const point = (axis, value) => {
    const radius = 150 * Math.max(0, Math.min(1, (Number(value) || 0) / maxValues[axis.key])), radians = axis.angle * Math.PI / 180;
    return [210 + Math.cos(radians) * radius, 210 + Math.sin(radians) * radius];
  };
  const points = items.map((item) => PROFILE_AXES.map((axis) => point(axis, item[axis.key])).map(([x, y]) => x + "," + y).join(" "));
  return <div className="profile-visual"><div className="profile-chart-shell"><svg className="profile-chart" viewBox="-70 -6 560 432" role="img" aria-label="Six-indicator comparison: building density, population density, coverage, age profile and building count"><defs></defs>{[37.5, 75, 112.5, 150].map((r, index) => <circle key={r} cx="210" cy="210" r={r} className={"profile-grid-ring ring-" + (index + 1)} />)}{PROFILE_AXES.map((axis) => {
    const radians = axis.angle * Math.PI / 180, x = 210 + Math.cos(radians) * 150, y = 210 + Math.sin(radians) * 150, labelX = 210 + Math.cos(radians) * 188, labelY = 210 + Math.sin(radians) * 188, anchor = Math.abs(Math.cos(radians)) < 0.25 ? "middle" : Math.cos(radians) > 0 ? "start" : "end";
    return <g key={axis.key}><line x1="210" y1="210" x2={x} y2={y} className="profile-spoke" /><text x={labelX} y={labelY} textAnchor={anchor} className="profile-axis-label">{axis.label}</text></g>;
  })}{items.map((item, index) => <polygon key={item.id || index} points={points[index]} className="profile-shape" style={{ "--profile-color": PROFILE_COLORS[index % PROFILE_COLORS.length] }} />)}<circle cx="210" cy="210" r="43" className="profile-core" /></svg><div className="profile-ring-caption">Relative scale · outer ring = highest saved value per indicator</div></div><div className="profile-readout"><div className="profile-readout-head"><span>Areas</span><span>Measured values</span></div>{items.map((item, index) => <div className="profile-area-row" key={item.id || index}><span className="profile-area-dot" style={{ "--profile-color": PROFILE_COLORS[index % PROFILE_COLORS.length] }} /><div className="profile-area-name">{item.name}<small>{Number(item.areaKm2 || 0).toFixed(2)} km² study area</small></div><div className="profile-values"><b>{item.densityKm2 == null ? "\u2014" : Math.round(item.densityKm2).toLocaleString("en-US")}<small> /km²</small></b><b>{item.populationDensity == null ? "\u2014" : Math.round(item.populationDensity).toLocaleString("en-US")}<small> /km²</small></b><b>{item.coveragePercent == null ? "\u2014" : item.coveragePercent.toFixed(2)}<small> %</small></b><b>{item.olderShare == null ? "\u2014" : item.olderShare.toFixed(1)}<small> %</small></b><b>{item.count == null ? "\u2014" : Number(item.count).toLocaleString("en-US")}<small> bldgs</small></b><b>{item.youthShare == null ? "\u2014" : item.youthShare.toFixed(1)}<small> %</small></b></div></div>)}<div className="profile-value-labels"><span>Building density</span><span>Population density</span><span>Coverage</span><span>Age 65+</span><span>Buildings</span><span>Age 0–19</span></div><p>Demographic values are WorldPop model estimates at roughly 100 m resolution. Chart axes compare saved areas; values retain their original units.</p></div></div>;
}
function DataSourceCard({ number, title, provider, description, meta, status, action, sourceId, disabled = false, available = false, children }) {
  const record = getSourceRecord(sourceId);
  return <article className={`source-card${available ? " source-card-live" : ""}`}><div className="source-card-head"><h4>{title}</h4><span className={`source-status${available ? " is-live" : ""}`}>{status}</span></div><div className="source-provider">{provider}</div><p>{description}</p>{meta && <div className="source-meta">{meta}</div>}{children && <div className="source-extra">{children}</div>}{record && <details className="source-citation"><summary>Source details <span>{record.integration === "connector" ? "Connector in app" : record.integration === "catalog" ? "Catalogue only" : "Planned"}</span></summary><div className="source-citation-grid"><div><small>Coverage</small><b>{record.coverage}</b></div><div><small>Reference</small><b>{record.reference}</b></div><div><small>Resolution</small><b>{record.resolution}</b></div><div><small>Access</small><b>{record.access}</b></div><div><small>License</small><b>{record.license}</b></div><div><small>Connection</small><b>{sourceIntegrationLabels[record.integration]}</b></div></div><p className="source-caveat">{record.caveat}</p><a href={record.url} target="_blank" rel="noreferrer">Open source record <Icon name="external" size={13} /></a></details>}{action && <div className="source-action">{React.cloneElement(action, action.type === "button" ? { disabled: disabled || action.props.disabled } : {})}</div>}</article>;
}
function LayerControls({ layer, expanded, onExpand, onToggle, onRemove, onUpdate, onMove }) {
  const color = layer.style?.color || "#df805e", opacity = layer.style?.opacity ?? (layer.remoteLayer ? 92 : 100), source = getSourceRecord(layer.sourceId);
  return <><div className="layerrow"><button className={"eye " + (layer.visible ? "on" : "")} onClick={() => onToggle(layer.id)} aria-label={layer.visible ? "Hide layer" : "Show layer"}><Icon name={layer.visible ? "eye" : "eyeOff"} size={16} /></button><span className="layer-swatch" style={{ "--layer-color": color }} /><button className="layername layername-button" onClick={() => onExpand(layer.id)} aria-expanded={expanded}><b>{layer.name}</b><small>{layer.source}</small></button><button className="layer-tool" onClick={() => onExpand(layer.id)} aria-label="Layer style" aria-expanded={expanded}><Icon name={expanded ? "chevronUp" : "sliders"} size={16} /></button><button className="remove" onClick={() => onRemove(layer.id)} aria-label="Remove layer"><Icon name="close" size={16} /></button></div>{expanded && <div className="layer-editor"><div className="layer-editor-top"><b>Layer style</b><div><button onClick={() => onMove(layer.id, -1)} aria-label="Move down"><Icon name="chevronDown" size={14} /></button><button onClick={() => onMove(layer.id, 1)} aria-label="Move up"><Icon name="chevronUp" size={14} /></button></div></div>{layer.theme === "dem-grid" ? <><label>Map view <select value={layer.style?.demView || layer.displayMode || "elevation"} onChange={(event) => onUpdate(layer.id, { demView: event.target.value })}><option value="elevation">Elevation</option><option value="slope">Slope</option><option value="aspect">Aspect</option><option value="hillshade">Hillshade</option></select></label><label>Palette <select value={layer.style?.palette || "terrain"} onChange={(event) => onUpdate(layer.id, { palette: event.target.value })}><option value="terrain">Terrain</option><option value="viridis">Viridis</option></select></label></> : <label>Color <input type="color" disabled={!!layer.remoteLayer} value={color} onChange={(event) => onUpdate(layer.id, { color: event.target.value })} /></label>}<label>Opacity <span>{opacity}%</span><input type="range" min="10" max="100" value={opacity} onChange={(event) => onUpdate(layer.id, { opacity: Number(event.target.value) })} /></label>{source && <div className="layer-provenance"><b>Data provenance</b><span>{source.provider}</span><span>{source.reference} · {source.resolution}</span><span>{source.coverage}</span><a href={source.url} target="_blank" rel="noreferrer">Source and license <Icon name="external" size={13} /></a></div>}</div>}</>;
}
function AirQualityReadout({ layer }) {
  const p = layer?.data?.features?.[0]?.properties;
  if (!p) return null;
  return <div className="air-quality-readout"><b>Current model estimate</b><small>{p.modelTime || "Latest available"} · CAMS</small><div className="air-quality-values">{(p.measurements || []).map((item) => <span key={item.parameter}><small>{item.parameter}</small><strong>{item.value.toLocaleString("en-US", { maximumFractionDigits: 1 })} <i>{item.unit}</i></strong></span>)}</div><small>Grid cell near the study area centre · approximately 11 km</small></div>;
}
function App() {
  const [current, setCurrent] = useState(null), [shared, setShared] = useState(null), [panel, setPanel] = useState("area"), [scaleMeters, setScaleMeters] = useState(0), mapRef = useRef(null), mapObj = useRef(null), drawRef = useRef(null), drawPreviewRef = useRef(null), dragStartRef = useRef(null), projectInputRef = useRef(null), [drawShape, setDrawShape] = useState("rectangle"), [drawCount, setDrawCount] = useState(0), [drawAreaKm2, setDrawAreaKm2] = useState(0), [layers, setLayers] = useState([]), [expandedLayer, setExpandedLayer] = useState(null), [analysis, setAnalysis] = useState(null), [comparison, setComparison] = useState([]), [area, setArea] = useState(null), [areaName, setAreaName] = useState(""), [busy, setBusy] = useState(false), [osmBusy, setOsmBusy] = useState(false), [message, setMessage] = useState(""), [providerStatus, setProviderStatus] = useState(""), [areaMode, setAreaMode] = useState(false), [selected, setSelected] = useState(""), [districts, setDistricts] = useState([]), [districtId, setDistrictId] = useState("1812321"), [populationBusy, setPopulationBusy] = useState(false), [populationStatus, setPopulationStatus] = useState("Mahalle listesi y\xFCkleniyor\u2026"), [populationRelease, setPopulationRelease] = useState(""), [worldPopBusy, setWorldPopBusy] = useState(false), [worldPopStatus, setWorldPopStatus] = useState(""), [dataCategory, setDataCategory] = useState("built"), [osmContextBusy, setOsmContextBusy] = useState(false), [transitBusy, setTransitBusy] = useState(false), [copernicusBusy, setCopernicusBusy] = useState(false), [airQualityBusy, setAirQualityBusy] = useState(false), [airQualityStatus, setAirQualityStatus] = useState(""), [elevationBusy, setElevationBusy] = useState(false);
  const userLayers = layers.filter((l) => l.kind === "user"), platformLayers = layers.filter((l) => l.kind === "platform"), resultLayers = layers.filter((l) => l.kind === "result"), analysisLayers = layers.filter((l) => l.kind !== "result" && !l.remoteLayer && (l.kind === "user" || l.data?.features?.some((feature) => feature.properties?.building))), airQualityLayer = layers.find((l) => l.theme === "air-quality" && l.areaId === area?.id), demLayer = layers.find((l) => l.theme === "dem-grid" && l.areaId === area?.id);
  const sourceStatusFor = (sourceId, busy2 = false) => {
    if (busy2) return "Checking source\u2026";
    if (sourceId === "worldpop-profile" && analysis?.populationProfile?.sourceId === sourceId && analysis.populationProfile.areaId === area?.id || layers.some((layer) => layer.sourceId === sourceId && (!layer.areaId || layer.areaId === area?.id))) return "Added for this area";
    const record = getSourceRecord(sourceId);
    return record?.integration === "connector" ? "In-app connector \xB7 check area" : record?.integration === "catalog" ? "Official source \xB7 connector pending" : "Planned \xB7 not connected";
  };
  function recordAreaComparison(currentArea, metrics, layerName) {
    if (!currentArea) return;
    const areaId = currentArea.id || createId(), item = { id: createId(), areaId, name: areaName.trim() || currentArea.feature.properties?.name || `Area ${comparison.length + 1}`, count: metrics.count, densityKm2: metrics.densityKm2, coveragePercent: metrics.coveragePercent, areaKm2: metrics.areaKm2, layerName };
    setComparison((values) => {
      const index = values.findIndex((value) => value.areaId === areaId);
      if (index < 0) return [...values, item];
      const next = values.slice();
      next[index] = { ...next[index], ...item, id: next[index].id };
      return next;
    });
  }
  function downloadFile(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type })), link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  function buildSnapshot() {
    return { format: "urban-dna-project", version: 1, savedAt: (/* @__PURE__ */ new Date()).toISOString(), layers: layers.map(({ _leaflet, ...layer }) => layer), area: area ? { feature: area.feature, areaKm2: area.areaKm2 } : null, analysis, comparison, selected };
  }
  function saveProject() {
    downloadFile("citymorphics-project.json", JSON.stringify(buildSnapshot()), "application/json");
    setMessage("Proje dosyas\u0131 indirildi.");
  }
  function leaveShared() {
    setShared(null);
    history.replaceState(null, "", "/");
  }
  function restoreProject(project) {
    if (project.format !== "urban-dna-project" || project.version !== 1 || !Array.isArray(project.layers)) throw new Error("Bu dosya ge\xE7erli bir CityMorphics proje dosyas\u0131 de\u011Fil.");
    const removedIds = /* @__PURE__ */ new Set(["worldcover-2021", "sentinel-ndvi-2021", "sentinel-satellite-eox"]);
    const restored = project.layers.filter((l) => l && typeof l.id === "string" && !removedIds.has(l.id) && l.data?.type === "FeatureCollection" && Array.isArray(l.data.features)).map((l) => ({ ...l, _leaflet: void 0 }));
    if (!restored.length) throw new Error("Proje dosyas\u0131nda a\xE7\u0131labilir katman bulunamad\u0131.");
    const savedArea = project.area?.feature?.geometry ? project.area : null, nextArea = savedArea ? { ...savedArea, id: savedArea.id || createId() } : null;
    setLayers(restored);
    setArea(nextArea);
    setAreaName(nextArea?.feature.properties?.name || "");
    setAnalysis(project.analysis || null);
    setComparison(Array.isArray(project.comparison) ? project.comparison : []);
    setSelected(restored.some((l) => l.id === project.selected) ? project.selected : restored.find((l) => l.kind !== "result")?.id || "");
    setProviderStatus("");
    setMessage("Proje a\xE7\u0131ld\u0131.");
    if (nextArea?.feature) mapObj.current.fitBounds(L.geoJSON(nextArea.feature).getBounds(), { padding: [40, 40] });
  }
  function openProject(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      restoreProject(JSON.parse(text));
      setCurrent(null);
      if (shared) leaveShared();
    }).catch((err) => setMessage(`Proje a\xE7\u0131lamad\u0131: ${err.message}`)).finally(() => {
      e.target.value = "";
    });
  }
  function exportFootprints() {
    const result = layers.find((l) => l.kind === "result" && l.source === "Building Density");
    if (!result?.data?.features?.length) {
      setMessage("D\u0131\u015Fa aktar\u0131lacak bina sonucu yok.");
      return;
    }
    downloadFile("building-density-footprints.geojson", JSON.stringify(result.data), "application/geo+json");
    setMessage(`${result.data.features.length} bina GeoJSON olarak indirildi.`);
  }
  function exportSummary() {
    if (!analysis) {
      setMessage("\xD6nce Building Density analizini \xE7al\u0131\u015Ft\u0131r\u0131n.");
      return;
    }
    const rows = [["indicator", "value", "unit", "source"], ["building_count", analysis.count, "buildings", analysis.layerName], ["study_area", analysis.areaKm2 ?? "", "km2", "drawn polygon"], ["building_density", analysis.densityKm2 ?? "", "buildings/km2", "count / area"], ["building_coverage", analysis.coveragePercent ?? "", "percent", "clipped footprint area / study area"]];
    const csv = "\uFEFF" + rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    downloadFile("building-density-summary.csv", csv, "text/csv;charset=utf-8");
    setMessage("Analiz \xF6zeti CSV olarak indirildi.");
  }
  useEffect(() => {
    const map = L.map(mapRef.current, { zoomControl: false }).setView([39.921, 32.854], 15);
    mapObj.current = map;
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>', maxZoom: 19 }).addTo(map);
    const resize = new ResizeObserver(() => map.invalidateSize()); // panels open and close beside the map
    resize.observe(mapRef.current);
    const measureScale = () => { const y = map.getSize().y / 2; setScaleMeters(map.distance(map.containerPointToLatLng([0, y]), map.containerPointToLatLng([56, y]))); }; // ground length of the 56 px status-bar scale
    map.on("zoomend moveend resize", measureScale);
    measureScale();
    return () => { resize.disconnect(); map.remove(); };
  }, []);
  useEffect(() => {
    const m = location.pathname.match(/^\/p\/([\w-]+)\/?$/);
    if (!m) return;
    api("GET", "/shared/" + m[1]).then((d) => {
      restoreProject(d.project);
      setShared({ name: d.name });
    }).catch((err) => setMessage(err.code === "not_found" ? "Bu payla\u015F\u0131m linki ge\xE7ersiz ya da kapat\u0131lm\u0131\u015F." : `Payla\u015F\u0131lan proje a\xE7\u0131lamad\u0131: ${err.code ? errorText(err) : err.message}`));
  }, []);
  useEffect(() => {
    const map = mapObj.current;
    if (!map || !areaMode) return;
    if (drawShape === "rectangle") map.dragging.disable();
    else map.dragging.enable();
    map.getContainer().classList.add("drawing");
    if (drawShape === "rectangle") {
      map.on("mousedown", startRectangle);
      map.on("mousemove", moveRectangle);
      map.on("mouseup", finishRectangle);
      const releaseOutside = (event) => {
        if (dragStartRef.current) finishRectangle({ latlng: map.mouseEventToLatLng(event) });
      };
      window.addEventListener("mouseup", releaseOutside);
      return () => {
        map.off("mousedown", startRectangle);
        map.off("mousemove", moveRectangle);
        map.off("mouseup", finishRectangle);
        window.removeEventListener("mouseup", releaseOutside);
        map.dragging.enable();
        map.getContainer().classList.remove("drawing");
      };
    }
    map.on("click", areaClick);
    return () => {
      map.off("click", areaClick);
      map.dragging.enable();
      map.getContainer().classList.remove("drawing");
    };
  }, [areaMode, drawShape]);
  useEffect(() => {
    let active = true;
    fetchAnkaraDistricts().then(({ districts: items, release, boundaryDate }) => {
      if (!active) return;
      setDistricts(items.slice().sort((a, b) => a.ad.localeCompare(b.ad, "tr")));
      setPopulationRelease(release + " \xB7 boundaries " + boundaryDate);
      setPopulationStatus("Ankara il\xE7eleri haz\u0131r. Bir il\xE7e se\xE7ip mahalle n\xFCfusunu y\xFCkleyin.");
    }).catch((err) => {
      if (active) setPopulationStatus("Mahalle katalo\u011Fu a\xE7\u0131lamad\u0131: " + err.message);
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const map = mapObj.current;
    if (!map) return;
    layers.forEach((layer) => {
      if (layer._tileFallbackTimer) {
        clearTimeout(layer._tileFallbackTimer);
        layer._tileFallbackTimer = null;
      }
      if (layer._leaflet) {
        map.removeLayer(layer._leaflet);
      }
      if (!layer.visible) return;
      if (layer.remoteLayer) {
        layer._leaflet = (layer.remoteLayer.tileUrl ? L.tileLayer(layer.remoteLayer.tileUrl, { maxNativeZoom: 14, maxZoom: 19, opacity: (layer.style?.opacity ?? 92) / 100, zIndex: 450, attribution: layer.remoteLayer.attribution || layer.source }) : L.tileLayer.wms(layer.remoteLayer.url, { layers: layer.remoteLayer.layerName, format: "image/png", transparent: true, version: layer.remoteLayer.version || "1.1.1", opacity: (layer.style?.opacity ?? 92) / 100, zIndex: 450, attribution: layer.remoteLayer.attribution || layer.source })).addTo(map);
        const failToFallback = () => {
          if (layer._tileFallbackTimer) {
            clearTimeout(layer._tileFallbackTimer);
            layer._tileFallbackTimer = null;
          }
          const fallback = layer.remoteLayer.fallbackUrl;
          if (fallback && layer.remoteLayer.url !== fallback && layer.visible) {
            setMessage(layer.name + " ilk servis yan\u0131t vermedi; alternatif servise ge\xE7iliyor\u2026");
            setLayers((current2) => current2.map((item) => item.id === layer.id ? { ...item, remoteLayer: { ...item.remoteLayer, url: fallback, version: item.remoteLayer.fallbackVersion || "1.1.1" } } : item));
            return;
          }
          setMessage(layer.remoteLayer.fallbackUrl ? layer.name + " ve yedek harita servisi yan\u0131t vermedi." : layer.name + " harita servisi g\xF6r\xFCnt\xFC d\xF6nd\xFCrmedi.");
        };
        layer._leaflet.once("tileload", () => {
          if (layer._tileFallbackTimer) {
            clearTimeout(layer._tileFallbackTimer);
            layer._tileFallbackTimer = null;
          }
          setMessage(layer.name + " harita karolar\u0131 y\xFCklendi.");
        });
        layer._leaflet.once("tileerror", failToFallback);
        layer._tileFallbackTimer = setTimeout(failToFallback, 1e4);
        return;
      }
      const breaks = layer.theme === "population-density" ? getDensityBreaks(layer.data.features) : [];
      const style = layer.theme === "population-density" ? (feature) => {
        const density = neighborhoodDensity(feature), colors = ["#eef2cf", "#c8dc8e", "#88be87", "#49a88f", "#267078"];
        let index = density === null ? 0 : breaks.findIndex((value) => density <= value);
        if (index < 0) index = 4;
        return { color: "#f7f5ec", fillColor: colors[index], fillOpacity: 0.76, weight: 0.8 };
      } : layer.theme === "osm-context" ? (feature) => {
        const p = feature.properties || {};
        if (p.highway) return { color: "#316e85", weight: p.highway === "primary" ? 3 : 1.7, opacity: 0.82 };
        return { color: "#4a9782", fillColor: p.leisure ? "#78b77f" : "#75b5a7", fillOpacity: 0.32, weight: 1 };
      } : layer.theme === "transit" ? (feature) => {
        const p = feature.properties || {};
        return p.kind === "route" ? { color: p.colour || "#2f897f", weight: 3.2, opacity: 0.88 } : { color: "#fff", fillColor: "#df805e", fillOpacity: 0.96, weight: 2 };
      } : layer.theme === "dem-grid" ? (feature) => {
        const fill = demColor(feature.properties, layer.demSummary, layer.style?.demView || layer.displayMode || "elevation", layer.style?.palette || "terrain");
        return { color: fill, fillColor: fill, fillOpacity: 0.88, weight: 0.35 };
      } : layer.kind === "result" ? { color: "#2f897f", fillColor: "#79c1ad", fillOpacity: 0.62, weight: 1.5 } : { color: "#294e70", fillColor: "#91aaa7", fillOpacity: 0.5, weight: 1 };
      const resolvedStyle = (feature) => {
        const base = typeof style === "function" ? style(feature) : style, opacity = (layer.style?.opacity ?? 100) / 100, color = layer.style?.color;
        return { ...base, ...color ? { color, fillColor: color } : {}, opacity: (base.opacity ?? 1) * opacity, fillOpacity: (base.fillOpacity ?? 0.5) * opacity };
      };
      const onEachFeature = layer.theme === "population-density" ? (feature, leafletLayer) => {
        const p = feature.properties || {}, box = document.createElement("div"), title = document.createElement("strong"), population = document.createElement("div"), density = document.createElement("div");
        title.textContent = p.a || "Mahalle";
        population.textContent = "T\xDC\u0130K n\xFCfusu (2025): " + (Number.isFinite(Number(p.n)) ? Number(p.n).toLocaleString("tr-TR") : "veri yok");
        density.textContent = Number.isFinite(Number(p.n)) && Number.isFinite(Number(p.km2)) && Number(p.km2) > 0 ? "Yakla\u015F\u0131k yo\u011Funluk: " + Math.round(Number(p.n) / Number(p.km2)).toLocaleString("tr-TR") + " ki\u015Fi/km\xB2" : "S\u0131n\u0131r geometrisi bulunmad\u0131\u011F\u0131 i\xE7in yo\u011Funluk hesaplanamad\u0131.";
        box.append(title, population, density);
        leafletLayer.bindPopup(box);
      } : layer.theme === "air-quality" ? (feature, leafletLayer) => {
        const p = feature.properties || {}, box = document.createElement("div"), title = document.createElement("strong"), readings = document.createElement("div"), distance = document.createElement("div");
        title.textContent = p.name || "OpenAQ station";
        readings.textContent = p.measurements?.length ? p.measurements.map((item) => item.parameter + ": " + item.value + (item.unit ? " " + item.unit : "")).join(" \xB7 ") : "Latest readings are not available for this station.";
        distance.textContent = p.distanceKm !== void 0 ? "Approx. " + p.distanceKm + " km from study-area centre \xB7 " + p.provider : p.provider + " \xB7 model grid approximately 11 km \xB7 " + (p.modelTime || "");
        box.append(title, readings, distance);
        leafletLayer.bindPopup(box);
      } : layer.theme === "transit" ? (feature, leafletLayer) => {
        const p = feature.properties || {}, box = document.createElement("div"), title = document.createElement("strong"), detail = document.createElement("div");
        title.textContent = p.name || "Transit feature";
        detail.textContent = p.kind === "route" ? ["OpenStreetMap route", p.route, p.ref, p.network, p.operator].filter(Boolean).join(" \xB7 ") : ["OpenStreetMap stop", p.ref ? "Ref " + p.ref : "", p.routeRef ? "Routes " + p.routeRef : "", p.network, p.operator].filter(Boolean).join(" \xB7 ");
        box.append(title, detail);
        leafletLayer.bindPopup(box);
      } : layer.theme === "osm-context" ? (feature, leafletLayer) => {
        const p = feature.properties || {}, box = document.createElement("div"), title = document.createElement("strong"), type = document.createElement("div");
        title.textContent = p.name || p.amenity || p.leisure || p.highway || "OpenStreetMap feature";
        type.textContent = "OpenStreetMap \xB7 " + (p.highway ? "street network" : p.amenity || p.leisure || "mapped place");
        box.append(title, type);
        leafletLayer.bindPopup(box);
      } : void 0;
      const l = L.geoJSON(layer.data, { style: resolvedStyle, pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: layer.theme === "air-quality" ? 11 : layer.theme === "transit" ? 7 : 5, ...resolvedStyle(feature), ...layer.theme === "air-quality" ? { color: "#fff", weight: 2, fillColor: layer.style?.color || "#df805e", fillOpacity: 0.95 } : layer.theme === "transit" ? { color: "#fff", weight: 2, fillColor: "#df805e", fillOpacity: 0.98 } : {} }), onEachFeature }).addTo(map);
      layer._leaflet = l;
    });
    if (area?._leaflet) map.removeLayer(area._leaflet);
    area?._editHandles?.forEach((handle) => map.removeLayer(handle));
    if (area) {
      area._leaflet = L.geoJSON(area.feature, { style: { color: "#df805e", fillColor: "#f1b08a", fillOpacity: 0.08, dashArray: "6 5", weight: 2 } }).addTo(map);
      const ring = area.feature.geometry.coordinates[0], corners = ring.slice(0, -1);
      area._editHandles = corners.map((point, index) => {
        const handle = L.marker([point[1], point[0]], { draggable: true, icon: L.divIcon({ className: "study-edit-handle", iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(map);
        handle.on("dragend", () => {
          const nextRing = corners.map((value) => [...value]), latlng = handle.getLatLng(), previous = nextRing[index];
          nextRing[index] = [latlng.lng, latlng.lat];
          nextRing.push(nextRing[0]);
          const areaKm2 = polygonAreaKm2(nextRing);
          if (areaKm2 > MAX_STUDY_AREA_KM2) {
            handle.setLatLng([previous[1], previous[0]]);
            setMessage("D\xFCzenlenen alan 25 km\xB2 s\u0131n\u0131r\u0131n\u0131 a\u015F\u0131yor.");
            return;
          }
          setArea((current2) => current2?.id === area.id ? { ...current2, feature: { ...current2.feature, geometry: { ...current2.feature.geometry, coordinates: [nextRing] } }, areaKm2 } : current2);
          setMessage("\xC7al\u0131\u015Fma alan\u0131 g\xFCncellendi: " + areaKm2.toFixed(2) + " km\xB2");
        });
        return handle;
      });
    }
  }, [layers, area]);
  function chooseFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMessage("");
    readVectorFile(file).then((parsed) => {
      const data = parsed.data || parsed;
      const layer = { id: createId(), name: file.name, source: file.name, visible: true, data, kind: "user" };
      setLayers((v) => [...v, layer]);
      setSelected(layer.id);
      if (parsed.tables) setMessage(`GeoPackage okundu: ${parsed.tables.join(", ")}.`);
      else setMessage(`${data.features.length} nesne i\xE7e aktar\u0131ld\u0131.`);
    }).catch((err) => setMessage(`Dosya okunamad\u0131: ${err.message}`)).finally(() => {
      setBusy(false);
      e.target.value = "";
    });
  }
  function changeDrawShape(shape) {
    dragStartRef.current = null;
    drawRef.current = [];
    setDrawCount(0);
    setDrawAreaKm2(0);
    if (drawPreviewRef.current) {
      mapObj.current.removeLayer(drawPreviewRef.current);
      drawPreviewRef.current = null;
    }
    setDrawShape(shape);
  }
  function startArea() {
    const map = mapObj.current;
    if (!map) return;
    drawRef.current = [];
    dragStartRef.current = null;
    setDrawCount(0);
    setDrawAreaKm2(0);
    setDrawShape("rectangle");
    setAreaMode(true);
    setMessage("Haritada bas\u0131l\u0131 tutup s\xFCr\xFCkleyerek \xE7al\u0131\u015Fma alan\u0131 \xE7izin.");
    document.querySelector(".mapwrap")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function startRectangle(e) {
    if (e.originalEvent?.target?.closest(".drawhint,.study-edit-handle")) return;
    if (e.originalEvent?.button !== void 0 && e.originalEvent.button !== 0) return;
    L.DomEvent.stop(e.originalEvent);
    const point = e.latlng;
    dragStartRef.current = [point.lng, point.lat];
    setDrawCount(2);
    if (drawPreviewRef.current) mapObj.current.removeLayer(drawPreviewRef.current);
    drawPreviewRef.current = L.layerGroup().addTo(mapObj.current);
    drawPreviewRef.current._rectangle = L.rectangle(L.latLngBounds(point, point), { color: "#df805e", weight: 2, fillColor: "#f1b08a", fillOpacity: 0.2, dashArray: "6 4", interactive: false }).addTo(drawPreviewRef.current);
  }
  function moveRectangle(e) {
    if (!dragStartRef.current || !drawPreviewRef.current?._rectangle) return;
    const [startLng, startLat] = dragStartRef.current, west = Math.min(startLng, e.latlng.lng), east = Math.max(startLng, e.latlng.lng), south = Math.min(startLat, e.latlng.lat), north = Math.max(startLat, e.latlng.lat), ring = [[west, south], [east, south], [east, north], [west, north], [west, south]];
    drawPreviewRef.current._rectangle.setBounds(L.latLngBounds([south, west], [north, east]));
    drawRef.current = ring;
    setDrawCount(4);
    setDrawAreaKm2(polygonAreaKm2(ring));
  }
  function finishRectangle(e) {
    if (!dragStartRef.current) return;
    if (e?.latlng) moveRectangle(e);
    const ring = drawRef.current, areaKm2 = ring?.length ? polygonAreaKm2(ring) : 0;
    dragStartRef.current = null;
    if (!ring || areaKm2 < 1e-5) {
      setMessage("Alan\u0131 se\xE7mek i\xE7in fareyi bas\u0131l\u0131 tutup biraz daha s\xFCr\xFCkleyin.");
      cancelArea();
      return;
    }
    if (areaKm2 > MAX_STUDY_AREA_KM2) {
      setMessage("\xC7izdi\u011Finiz alan " + areaKm2.toFixed(2) + " km\xB2. S\u0131n\u0131r 25 km\xB2; daha k\xFC\xE7\xFCk bir dikd\xF6rtgen \xE7izin.");
      cancelArea();
      return;
    }
    const feature = { type: "Feature", properties: { name: "Area " + (comparison.length + 1) }, geometry: { type: "Polygon", coordinates: [ring] } };
    commitArea(feature, areaKm2);
  }
  function areaClick(e) {
    const pts = drawRef.current;
    if (pts.length >= MAX_STUDY_AREA_VERTICES) {
      setMessage(`En fazla ${MAX_STUDY_AREA_VERTICES} k\xF6\u015Fe se\xE7ebilirsiniz. Alan\u0131 tamamlay\u0131n veya iptal edip yeniden \xE7izin.`);
      return;
    }
    pts.push([e.latlng.lng, e.latlng.lat]);
    setDrawCount(pts.length);
    setDrawAreaKm2(pts.length >= 3 ? polygonAreaKm2([...pts, pts[0]]) : 0);
    if (drawPreviewRef.current) mapObj.current.removeLayer(drawPreviewRef.current);
    const latlngs = pts.map(([lng, lat]) => [lat, lng]);
    drawPreviewRef.current = L.layerGroup().addTo(mapObj.current);
    if (pts.length >= 3) L.polygon(latlngs, { color: "#df805e", weight: 2, fillColor: "#f1b08a", fillOpacity: 0.23, dashArray: "6 4", interactive: false }).addTo(drawPreviewRef.current);
    else if (pts.length >= 2) L.polyline(latlngs, { color: "#b86d38", weight: 2, dashArray: "6 4", interactive: false }).addTo(drawPreviewRef.current);
    latlngs.forEach((ll) => L.circleMarker(ll, { radius: 5, color: "#fff", weight: 2, fillColor: "#b86d38", fillOpacity: 1, interactive: false }).addTo(drawPreviewRef.current));
  }
  function undoAreaPoint() {
    const pts = drawRef.current;
    if (!pts?.length) return;
    pts.pop();
    setDrawCount(pts.length);
    setDrawAreaKm2(pts.length >= 3 ? polygonAreaKm2([...pts, pts[0]]) : 0);
    if (drawPreviewRef.current) {
      mapObj.current.removeLayer(drawPreviewRef.current);
      drawPreviewRef.current = null;
    }
    if (!pts.length) return;
    const latlngs = pts.map(([lng, lat]) => [lat, lng]);
    drawPreviewRef.current = L.layerGroup().addTo(mapObj.current);
    if (pts.length >= 3) L.polygon(latlngs, { color: "#df805e", weight: 2, fillColor: "#f1b08a", fillOpacity: 0.23, dashArray: "6 4", interactive: false }).addTo(drawPreviewRef.current);
    else if (pts.length >= 2) L.polyline(latlngs, { color: "#b86d38", weight: 2, dashArray: "6 4", interactive: false }).addTo(drawPreviewRef.current);
    latlngs.forEach((ll) => L.circleMarker(ll, { radius: 5, color: "#fff", weight: 2, fillColor: "#b86d38", fillOpacity: 1, interactive: false }).addTo(drawPreviewRef.current));
  }
  function cancelArea() {
    const map = mapObj.current;
    if (drawPreviewRef.current) {
      map.removeLayer(drawPreviewRef.current);
      drawPreviewRef.current = null;
    }
    dragStartRef.current = null;
    map.off("click", areaClick);
    map.off("mousedown", startRectangle);
    map.off("mousemove", moveRectangle);
    map.off("mouseup", finishRectangle);
    map.dragging.enable();
    map.getContainer().classList.remove("drawing");
    setAreaMode(false);
    setDrawCount(0);
    setDrawAreaKm2(0);
  }
  function useKizilayArea() {
    const feature = kizilayStudyArea, ring = feature.geometry.coordinates[0], nextArea = { id: createId(), feature, areaKm2: polygonAreaKm2(ring) };
    setArea(nextArea);
    setAreaName(feature.properties.name);
    setAnalysis(null);
    setLayers((v) => v.filter((l) => l.kind !== "result"));
    mapObj.current.fitBounds(L.geoJSON(feature).getBounds(), { padding: [40, 40] });
    setMessage("K\u0131z\u0131lay \xE7al\u0131\u015Fma alan\u0131 haz\u0131r. Ger\xE7ek bina ayak izlerini Veri Ke\u015Ffi b\xF6l\xFCm\xFCnden y\xFCkleyin.");
  }
  async function loadOsmBuildings() {
    if (!area) return;
    if (area.areaKm2 > MAX_STUDY_AREA_KM2) {
      setProviderStatus(`\u0130ndirme s\u0131n\u0131r\u0131 ${MAX_STUDY_AREA_KM2} km\xB2. Daha k\xFC\xE7\xFCk bir \xE7al\u0131\u015Fma alan\u0131 \xE7izin.`);
      return;
    }
    setOsmBusy(true);
    setProviderStatus("Microsoft veri katalo\u011Funa ba\u011Flan\u0131l\u0131yor\u2026");
    try {
      const data = await fetchMicrosoftBuildings(area.feature);
      const layer = { id: `microsoft-${createId()}`, areaId: area.id, name: "Microsoft ML building footprints", source: "Microsoft Global ML \xB7 CDLA-Permissive-2.0", sourceId: "microsoft-buildings", visible: true, data, kind: "platform" };
      setSelected(layer.id);
      if (data.features.length) {
        const out = countBuildings(data.features, area), coverage = calculateBuildingCoverage(data.features, area), rings = area.feature.geometry.coordinates, inside = data.features.filter((f) => geometryIntersectsArea(f.geometry, rings));
        setAnalysis({ ...out, ...coverage, layerName: layer.name, areaKm2: area.areaKm2 });
        recordAreaComparison(area, { count: out.count, densityKm2: out.densityKm2, coveragePercent: coverage.coveragePercent, areaKm2: area.areaKm2 }, layer.name);
        setLayers((v) => [...v.filter((l) => l.source !== "Microsoft Global ML \xB7 CDLA-Permissive-2.0" && l.kind !== "result"), layer, { id: "building-density", name: "Building Density \xB7 result", source: "Building Density", visible: true, kind: "result", data: { type: "FeatureCollection", features: inside } }]);
        setProviderStatus(`${data.features.length} Microsoft bina izi y\xFCklendi; alan i\xE7indeki bina say\u0131s\u0131: ${out.count}.`);
      } else {
        setLayers((v) => [...v.filter((l) => l.source !== "Microsoft Global ML \xB7 CDLA-Permissive-2.0"), layer]);
        setAnalysis(null);
        setProviderStatus("Veri kareleri indirildi ancak \xE7al\u0131\u015Fma alan\u0131yla kesi\u015Fen bina izi bulunamad\u0131.");
      }
    } catch (err) {
      setProviderStatus(`Microsoft bina verisi al\u0131namad\u0131: ${err.message}`);
    } finally {
      setOsmBusy(false);
    }
  }
  async function loadOsmContext() {
    if (!area) return;
    if (area.areaKm2 > 5) {
      setMessage("OpenStreetMap i\xE7in alan s\u0131n\u0131r\u0131 5 km\xB2. Daha k\xFC\xE7\xFCk bir alan se\xE7in.");
      return;
    }
    setOsmContextBusy(true);
    setMessage("OpenStreetMap yol ve hizmet verileri al\u0131n\u0131yor\u2026");
    try {
      const feature = { ...area.feature, properties: { ...area.feature.properties, areaKm2: area.areaKm2 } }, data = await fetchAreaContext(feature), layer = { id: "osm-context-" + area.id, name: "OpenStreetMap \xB7 streets & services", source: "OpenStreetMap \xB7 Overpass API", sourceId: "openstreetmap-context", visible: true, data, kind: "platform", theme: "osm-context" };
      setLayers((values) => [...values.filter((item) => !(item.theme === "osm-context" && item.areaId === area.id)), { ...layer, areaId: area.id }]);
      setMessage("OpenStreetMap: " + data.features.length.toLocaleString("en-US") + " roads and places added.");
    } catch (error) {
      setMessage("OpenStreetMap verisi al\u0131namad\u0131: " + error.message);
    } finally {
      setOsmContextBusy(false);
    }
  }
  async function addCopernicusImperviousness() {
    if (!area) return;
    setCopernicusBusy(true);
    setMessage("Copernicus 2024 harita servisi kontrol ediliyor\u2026");
    try {
      const service = await findImperviousness2024Layer(), layer = { id: "copernicus-imperviousness-2024", name: "Imperviousness Density \xB7 2024", source: "Copernicus Land Monitoring Service \xB7 2024 \xB7 10 m", sourceId: "copernicus-imperviousness-2024", visible: true, kind: "platform", data: { type: "FeatureCollection", features: [] }, remoteLayer: service };
      setLayers((values) => [...values.filter((item) => item.id !== layer.id), layer]);
      setMessage("Copernicus ge\xE7irimsiz y\xFCzey katman\u0131 haritaya eklendi. Bu MVP s\xFCr\xFCm\xFCnde g\xF6r\xFCnt\xFClenir; alan ortalamas\u0131 hen\xFCz hesaplanm\u0131yor.");
    } catch (error) {
      setMessage("Copernicus katman\u0131 eklenemedi: " + error.message);
    } finally {
      setCopernicusBusy(false);
    }
  }
  async function addCopernicusBuiltUp() {
    if (!area) return;
    setCopernicusBusy(true);
    setMessage("Copernicus built-up katman\u0131 kontrol ediliyor\u2026");
    try {
      const service = await findImperviousBuiltUp2024Layer(), layer = { id: "copernicus-impervious-built-up-2024", name: "Impervious Built-Up \xB7 2024", source: "Copernicus Land Monitoring Service \xB7 2024 \xB7 10 m \xB7 binary", sourceId: "copernicus-impervious-built-up-2024", visible: true, kind: "platform", data: { type: "FeatureCollection", features: [] }, remoteLayer: { ...service, version: "1.3.0", attribution: "Copernicus Land Monitoring Service \xB7 Impervious Built-Up 2024" } };
      setLayers((values) => [...values.filter((item) => item.id !== layer.id), layer]);
      setMessage("Copernicus Impervious Built-Up 2024 katman\u0131 eklendi. Bu, bina var/yok raster\u0131d\u0131r; bina ayak izi say\u0131m\u0131 de\u011Fildir.");
    } catch (error) {
      setMessage("Copernicus built-up katman\u0131 eklenemedi: " + error.message);
    } finally {
      setCopernicusBusy(false);
    }
  }
  async function loadElevation() {
    if (!area) return;
    setElevationBusy(true);
    setMessage("Copernicus GLO-90 y\xFCkseklik \xF6rnekleri al\u0131n\u0131yor\u2026");
    try {
      const result = await fetchElevationGrid(area.feature, area.areaKm2), layer = { id: "dem-grid-" + area.id, areaId: area.id, name: "Elevation & slope \xB7 Copernicus GLO-90", source: "Open-Meteo Elevation API \xB7 Copernicus DEM GLO-90 \xB7 90 m", sourceId: "dem-elevation", visible: true, kind: "platform", theme: "dem-grid", displayMode: "elevation", demSummary: result.summary, data: result.data };
      setLayers((current2) => [...current2.filter((item) => !(item.theme === "dem-grid" && item.areaId === area.id)), layer]);
      setMessage(result.summary.sampleCount + " DEM \xF6rne\u011Fi y\xFCklendi \xB7 \xF6rnek aral\u0131\u011F\u0131 yakla\u015F\u0131k " + result.summary.sampleSpacingMeters + " m.");
    } catch (error) {
      setMessage("DEM verisi al\u0131namad\u0131: " + error.message);
    } finally {
      setElevationBusy(false);
    }
  }
  async function loadModeledAirQuality() {
    if (!area) return;
    setAirQualityBusy(true);
    setAirQualityStatus("\xC7al\u0131\u015Fma alan\u0131 merkezindeki model tahmini al\u0131n\u0131yor\u2026");
    try {
      const data = await fetchAirQualityEstimate(area.feature), layer = { id: "air-quality-model-" + area.id, name: "Air quality model \xB7 CAMS", source: "Open-Meteo \xB7 CAMS \xB7 model grid ~11 km", sourceId: "cams-air-quality", visible: true, data, kind: "platform", theme: "air-quality", areaId: area.id };
      setLayers((values) => [...values.filter((item) => !(item.theme === "air-quality" && item.areaId === area.id)), layer]);
      setAirQualityStatus("Model tahmini eklendi \xB7 " + (data.metadata.modelTime || "") + " \xB7 yakla\u015F\u0131k 11 km \xE7\xF6z\xFCn\xFCrl\xFCk.");
    } catch (error) {
      setAirQualityStatus(error.message);
    } finally {
      setAirQualityBusy(false);
    }
  }
  async function loadNeighborhoodPopulation() {
    const district = districts.find((item) => String(item.osm_id) === String(districtId));
    if (!district) {
      setPopulationStatus("\xD6nce bir Ankara il\xE7esi se\xE7in.");
      return;
    }
    setPopulationBusy(true);
    setPopulationStatus(district.ad + " mahalle n\xFCfus verisi y\xFCkleniyor\u2026");
    try {
      const data = await fetchDistrictNeighborhoods(district.osm_id), id = "tuik-neighborhoods-" + district.osm_id, mapped = data.features.filter((feature) => feature.properties?.g === "s" && feature.geometry && ["Polygon", "MultiPolygon"].includes(feature.geometry.type)).length, layer = { id, name: "Ankara \xB7 " + district.ad + " neighborhoods", source: "T\xDC\u0130K ADNKS 2025 \xB7 OSM boundary overlay", sourceId: "tuik-neighborhoods", kind: "platform", theme: "population-density", visible: true, data };
      setLayers((values) => [...values.filter((item) => item.id !== id), layer]);
      const bounds = L.geoJSON(data).getBounds();
      if (bounds.isValid()) mapObj.current.fitBounds(bounds, { padding: [40, 40] });
      setPopulationStatus(district.ad + ": " + data.features.length + " kay\u0131t \xB7 " + mapped + " mahallede harita s\u0131n\u0131r\u0131 var. Haritadaki mahalleye t\u0131klayarak n\xFCfusu g\xF6r.");
    } catch (error) {
      setPopulationStatus("Mahalle verisi al\u0131namad\u0131: " + error.message);
    } finally {
      setPopulationBusy(false);
    }
  }
  async function loadTransit() {
    if (!area) return;
    if (area.areaKm2 > 5) {
      setMessage("Toplu ta\u015F\u0131ma verisi i\xE7in alan s\u0131n\u0131r\u0131 5 km\xB2. Daha k\xFC\xE7\xFCk bir alan se\xE7in.");
      return;
    }
    setTransitBusy(true);
    setMessage("OpenStreetMap duraklar\u0131 ve haritalanm\u0131\u015F g\xFCzerg\xE2hlar al\u0131n\u0131yor\u2026");
    try {
      const feature = { ...area.feature, properties: { ...area.feature.properties, areaKm2: area.areaKm2 } }, data = await fetchTransitData(feature), stopCount = data.metadata.stopCount, routeCount = data.metadata.routeSegmentCount, layer = { id: "osm-transit-" + area.id, name: "OpenStreetMap \xB7 transit", source: "OpenStreetMap \xB7 Overpass API", sourceId: "osm-transit", visible: true, data, kind: "platform", theme: "transit", areaId: area.id };
      setLayers((values) => [...values.filter((item) => !(item.theme === "transit" && item.areaId === area.id)), layer]);
      setMessage(data.metadata.routeWarning ? `OpenStreetMap: ${stopCount} durak eklendi; g\xFCzerg\xE2hlar \u015Fu an al\u0131namad\u0131 (${data.metadata.routeWarning}).` : routeCount ? `OpenStreetMap: ${stopCount} durak ve ${routeCount} g\xFCzerg\xE2h par\xE7as\u0131 eklendi. Bunlar canl\u0131 tarife verisi de\u011Fildir.` : `OpenStreetMap: ${stopCount} durak eklendi; bu alanda haritalanm\u0131\u015F g\xFCzerg\xE2h ili\u015Fkisi bulunamad\u0131.`);
    } catch (error) {
      setMessage("Toplu ta\u015F\u0131ma verisi al\u0131namad\u0131: " + error.message);
    } finally {
      setTransitBusy(false);
    }
  }
  async function loadWorldPopProfile() {
    if (!area) return;
    setWorldPopBusy(true);
    setWorldPopStatus("Loading WorldPop age and population estimates\u2026");
    try {
      const profile = await fetchWorldPopProfile(area.feature, 2025), metrics = { ...profile, areaId: area.id, areaKm2: area.areaKm2, sourceId: "worldpop-profile" };
      setAnalysis((current2) => current2 ? { ...current2, populationProfile: metrics } : { count: null, areaKm2: area.areaKm2, densityKm2: null, coveragePercent: null, footprintAreaKm2: null, layerName: "Building layer not analyzed", populationProfile: metrics });
      setComparison((values) => {
        const index = values.findIndex((value) => value.areaId === area.id), base = index >= 0 ? values[index] : { id: createId(), areaId: area.id, name: areaName.trim() || area.feature.properties?.name || "Study area", count: null, densityKm2: null, coveragePercent: null, areaKm2: area.areaKm2, layerName: analysis?.layerName || "\u2014" }, row = { ...base, ...metrics };
        if (index < 0) return [...values, row];
        const next = values.slice();
        next[index] = row;
        return next;
      });
      setWorldPopStatus("WorldPop estimates added for " + profile.year + ".");
    } catch (error) {
      setWorldPopStatus("WorldPop data could not be loaded: " + error.message);
    } finally {
      setWorldPopBusy(false);
    }
  }
  function commitArea(feature, areaKm2) {
    const a = { id: createId(), feature, areaKm2 };
    cancelArea();
    setArea(a);
    setAreaName(feature.properties.name);
    setAnalysis(null);
    setLayers((v) => v.filter((l) => l.kind !== "result"));
    mapObj.current.fitBounds(L.geoJSON(feature).getBounds(), { padding: [40, 40] });
    setMessage("\xC7al\u0131\u015Fma alan\u0131: " + a.areaKm2.toFixed(2) + " km\xB2");
  }
  function finishArea() {
    const pts = drawRef.current;
    if (pts.length < 3) {
      setMessage("Alan\u0131 bitirmek i\xE7in en az 3 k\xF6\u015Fe se\xE7in.");
      return;
    }
    if (pts.length > MAX_STUDY_AREA_VERTICES) {
      setMessage("Alan en fazla " + MAX_STUDY_AREA_VERTICES + " k\xF6\u015Fe i\xE7erebilir.");
      return;
    }
    const ring = [...pts, pts[0]], feature = { type: "Feature", properties: { name: "Area " + (comparison.length + 1) }, geometry: { type: "Polygon", coordinates: [ring] } }, areaKm2 = polygonAreaKm2(ring);
    if (areaKm2 > MAX_STUDY_AREA_KM2) {
      setMessage("\xC7al\u0131\u015Fma alan\u0131 " + areaKm2.toFixed(1) + " km\xB2. MVP s\u0131n\u0131r\u0131 " + MAX_STUDY_AREA_KM2 + " km\xB2; daha k\xFC\xE7\xFCk bir alan \xE7izin.");
      return;
    }
    commitArea(feature, areaKm2);
  }
  function clearArea() {
    const map = mapObj.current;
    if (areaMode) cancelArea();
    if (map && area?._leaflet) map.removeLayer(area._leaflet);
    area?._editHandles?.forEach((handle) => map?.removeLayer(handle));
    if (drawPreviewRef.current && map) map.removeLayer(drawPreviewRef.current);
    drawPreviewRef.current = null;
    drawRef.current = [];
    dragStartRef.current = null;
    setDrawCount(0);
    setDrawAreaKm2(0);
    setAreaMode(false);
    setArea(null);
    setAreaName("");
    setAnalysis(null);
    setLayers((v) => v.filter((l) => l.kind !== "result"));
    setMessage("\xC7al\u0131\u015Fma alan\u0131 ve k\xF6\u015Fe noktalar\u0131 temizlendi.");
  }
  function runAnalysis() {
    const src = layers.find((l) => l.id === selected);
    if (!src) {
      setMessage("\xD6nce bir kullan\u0131c\u0131 katman\u0131 se\xE7in.");
      return;
    }
    if (src.source?.startsWith("Microsoft Global ML") && area && src.areaId && src.areaId !== area.id) {
      setMessage("Bu bina katman\u0131 ba\u015Fka bir \xE7al\u0131\u015Fma alan\u0131 i\xE7in indirildi. Soldaki \u201CLoad footprints for this area & analyze\u201D d\xFC\u011Fmesini kullan\u0131n.");
      return;
    }
    const features = src.source?.startsWith("Microsoft Global ML") ? src.data.features.map(asBuildingFeature) : src.data.features;
    const out = countBuildings(features, area), coverage = calculateBuildingCoverage(features, area);
    setAnalysis({ ...out, ...coverage, layerName: src.name, areaKm2: area?.areaKm2 || null });
    if (area) recordAreaComparison(area, { count: out.count, densityKm2: out.densityKm2, coveragePercent: coverage.coveragePercent, areaKm2: area.areaKm2 }, src.name);
    const rings = area?.feature.geometry.coordinates || null;
    setLayers((v) => v.filter((l) => l.kind !== "result").concat({ id: "building-density", name: "Building Density \xB7 result", source: "Building Density", visible: true, kind: "result", data: { type: "FeatureCollection", features: features.filter((f) => f.properties?.building && (!rings || geometryIntersectsArea(f.geometry, rings))) } }));
    setMessage(out.count ? `${out.count} bina analiz edildi.` : "Bina etiketi bulunan nesne yok. OSM i\xE7in \u201Cbuilding\u201D \xF6zelli\u011Fi gerekli.");
  }
  function toggle(id) {
    const layer = layers.find((item) => item.id === id), map = mapObj.current;
    if (layer?._leaflet && map) {
      if (layer.visible) map.removeLayer(layer._leaflet);
      else if (!map.hasLayer(layer._leaflet)) map.addLayer(layer._leaflet);
    }
    setLayers((v) => v.map((l) => l.id === id ? { ...l, visible: !l.visible } : l));
  }
  function updateLayerStyle(id, style) {
    setLayers((v) => v.map((l) => l.id === id ? { ...l, style: { ...l.style, ...style } } : l));
  }
  function moveLayer(id, direction) {
    setLayers((current2) => {
      const index = current2.findIndex((l) => l.id === id), next = index + direction;
      if (next < 0 || next >= current2.length || current2[next].kind !== current2[index].kind) return current2;
      const value = current2.slice();
      [value[index], value[next]] = [value[next], value[index]];
      return value;
    });
  }
  function remove(id) {
    const layer = layers.find((item) => item.id === id), map = mapObj.current;
    if (layer?._tileFallbackTimer) {
      clearTimeout(layer._tileFallbackTimer);
      layer._tileFallbackTimer = null;
    }
    if (layer?._leaflet && map?.hasLayer(layer._leaflet)) map.removeLayer(layer._leaflet);
    setLayers((v) => v.filter((item) => item.id !== id));
    if (selected === id) setSelected("");
  }
  const TOOLS = [{ id: "layers", label: "Layers", icon: "layers", count: layers.length }, { id: "area", label: "Area", icon: "area" }, { id: "data", label: "Data", icon: "data" }, { id: "analysis", label: "Analysis", icon: "analysis" }, { id: "compare", label: "Compare", icon: "compare", count: comparison.length }];
  const THEMES = [{ id: "built", label: "Built form", question: "How is this place built?", count: 1 }, { id: "people", label: "People", question: "Who lives in this area?", count: 3 }, { id: "mobility", label: "Mobility", question: "How can people move around?", count: 2 }, { id: "nature", label: "Nature", question: "Where are the green and open spaces?", count: 4 }, { id: "climate", label: "Environment", question: "What environmental context is available?", count: 2 }, { id: "planning", label: "Planning & risk", question: "What local plans and risk data exist?", count: 2 }];
  const theme = THEMES.find((t) => t.id === dataCategory) || THEMES[0];
  const areaLabel = area ? areaName.trim() || area.feature.properties?.name || "Study area" : "";
  const visibleLayers = layers.filter((layer) => layer.visible);
  const loadedSources = [...new Set(layers.filter((l) => l.kind !== "result").map((l) => l.source).filter(Boolean))];
  const layerList = (items) => items.map((l) => <LayerControls key={l.id} layer={l} expanded={expandedLayer === l.id} onExpand={(id) => setExpandedLayer(id === expandedLayer ? null : id)} onToggle={toggle} onRemove={remove} onUpdate={updateLayerStyle} onMove={moveLayer} />);
  const go = (id) => <button className="btn secondary block" onClick={() => setPanel(id)}>{{ data: "Load data for this area", area: "Choose a study area", analysis: "Go to analysis" }[id]} <Icon name="arrowRight" size={16} /></button>;
  return <main className={"app" + (panel ? " has-panel" : "")}>
    <header className="topbar">
      <a className="brand" href="/" aria-label="CityMorphics, start a new workspace"><span className="brandmark" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M5 7h12v12H5zM21 7h14v6H21zM21 17h6v16h-6zM11 23h8v10h-8zM30 17h5v16h-5z" /><circle cx="8" cy="31" r="3" /></svg></span><span className="brandname">CityMorphics</span></a>
      <div className="crumbs" aria-label="Current project">
        <span className="crumb-root">{shared ? "Shared" : current ? "My projects" : "Workspace"}</span>
        <span className="crumb-sep" aria-hidden="true">/</span>
        <b className="crumb-name">{shared ? shared.name : current ? current.name : "Untitled study"}</b>
        <span className={"save-state" + (current && !shared ? " is-saved" : "")}>{shared ? "Read-only" : current ? "In your account" : "Not saved"}</span>
      </div>
      <div className="top-actions">
        <button className="btn ghost" onClick={() => projectInputRef.current?.click()} title="Open a project file (.json)" aria-label="Open file"><Icon name="folder" size={16} /><span>Open file</span></button>
        <button className="btn ghost" onClick={saveProject} title="Download this project as a file" aria-label="Download"><Icon name="download" size={16} /><span>Download</span></button>
        <AccountBar buildSnapshot={buildSnapshot} restoreProject={restoreProject} setMessage={setMessage} current={current} setCurrent={setCurrent} shared={shared} leaveShared={leaveShared} />
        <input ref={projectInputRef} type="file" accept=".json,.udna.json" className="hidden-input" onChange={openProject} />
      </div>
    </header>
    <nav className="rail" aria-label="Workspace tools">
      {TOOLS.map((t) => <button key={t.id} className={"rail-item" + (panel === t.id ? " active" : "")} aria-pressed={panel === t.id} onClick={() => setPanel((p) => p === t.id ? null : t.id)}><Icon name={t.icon} size={20} /><span>{t.label}</span>{t.count > 0 && <i className="rail-count">{t.count}</i>}</button>)}
    </nav>
    {panel && <aside className="panel" aria-labelledby="panel-title">
      <div className="panel-head"><h2 id="panel-title">{TOOLS.find((t) => t.id === panel).label}</h2><button className="icon-btn" onClick={() => setPanel(null)} aria-label="Close panel"><Icon name="close" size={18} /></button></div>
      <div className="panel-body">
        {panel === "layers" && <>
          <label className="dropzone"><Icon name="upload" size={20} /><span><b>{busy ? "Reading file…" : "Add GeoJSON or GeoPackage"}</b><small>Files stay in this browser until you save the project.</small></span><input type="file" accept=".geojson,.json,.gpkg" onChange={chooseFile} disabled={busy} /></label>
          <section className="layer-group"><h3>Platform data <span className="count">{platformLayers.length}</span></h3>{layerList(platformLayers)}{!platformLayers.length && <p className="empty">Layers you load from the Data panel appear here.</p>}</section>
          <section className="layer-group"><h3>Your data <span className="count">{userLayers.length}</span></h3>{layerList(userLayers)}{!userLayers.length && <p className="empty">No files added yet.</p>}</section>
          <section className="layer-group"><h3>Analysis outputs <span className="count">{resultLayers.length}</span></h3>{layerList(resultLayers)}{!resultLayers.length && <p className="empty">Results of an analysis appear here.</p>}</section>
        </>}
        {panel === "area" && (area ? <>
          <div className="area-card">
            <label htmlFor="area-name-input">Area name</label>
            <div className="area-name-row"><input id="area-name-input" className="input" value={areaName} placeholder="Name this area" onChange={(e) => setAreaName(e.target.value)} onBlur={() => setArea((v) => v ? { ...v, feature: { ...v.feature, properties: { ...v.feature.properties, name: areaName.trim() || "Study area" } } } : v)} /><button className="icon-btn" onClick={clearArea} aria-label="Remove study area" title="Remove study area"><Icon name="close" size={18} /></button></div>
            <p className="area-size"><span className="num">{area.areaKm2.toFixed(2)} km²</span> · drag the corners on the map to reshape</p>
          </div>
          {go("data")}
          <button className="btn ghost block" onClick={startArea}><Icon name="area" size={16} /> Draw a different area</button>
        </> : <>
          <p className="lead">Choose the boundary you want to study. Sources load data only for this area.</p>
          <button className="btn primary block" onClick={useKizilayArea}><Icon name="pin" size={16} /> Start from Kızılay, Ankara</button>
          <button className="btn secondary block" onClick={startArea}><Icon name="area" size={16} /> Draw a study area</button>
          <p className="hint">Rectangle or polygon · up to 25 km² and 20 corners. The boundary is sent to a data provider only when you load its data.</p>
        </>)}
        {panel === "data" && <>
          {area ? <p className="context-line"><Icon name="area" size={16} /><b>{areaLabel}</b><span className="num">{area.areaKm2.toFixed(2)} km²</span></p> : <div className="notice"><p>Sources need a study area.</p>{go("area")}</div>}
          <div className="theme-tabs" role="tablist" aria-label="Data themes">{THEMES.map((t) => <button key={t.id} role="tab" aria-selected={dataCategory === t.id} className={dataCategory === t.id ? "active" : ""} onClick={() => setDataCategory(t.id)}>{t.label}</button>)}</div>
          <div className="theme-head"><h3>{theme.question}</h3><span className="count">{theme.count} sources</span></div>
          {dataCategory === "built" && <div className="source-list"><DataSourceCard sourceId="microsoft-buildings" title="Building footprints" provider="Microsoft · Global ML" description="Download building outlines for this boundary and use them in Building Density and Coverage." meta="Footprints · area-specific download · attribution included" status={sourceStatusFor("microsoft-buildings", osmBusy)} available action={<button className="btn primary" onClick={loadOsmBuildings}>{osmBusy ? "Loading footprints…" : "Add buildings to map"}</button>} disabled={!area || osmBusy} /></div>}
          {dataCategory === "people" && <div className="source-list"><DataSourceCard sourceId="worldpop-profile" title="Age & population profile" provider="WorldPop · modelled estimate" description="Estimate population totals and age groups within the drawn boundary." meta="2025 · approx. 100 m · model estimate, not a census" status={sourceStatusFor("worldpop-profile", worldPopBusy)} available action={<button className="btn primary" onClick={loadWorldPopProfile}>{worldPopBusy ? "Loading estimates…" : "Add population profile"}</button>} disabled={!area || worldPopBusy} /><DataSourceCard sourceId="tuik-neighborhoods" title="Neighborhood population" provider="TÜİK ADNKS 2025 · Ankara" description="Official neighborhood population totals shown with available map boundaries." meta={populationRelease || "Neighborhood values \xB7 boundary match may be approximate"} status={sourceStatusFor("tuik-neighborhoods", populationBusy)} available action={<button className="btn primary" onClick={loadNeighborhoodPopulation}>{populationBusy ? "Loading T\xDCİK data…" : "Add district population layer"}</button>} disabled={!districts.length || populationBusy}><label className="field-label" htmlFor="catalog-district">District</label><select id="catalog-district" className="input" value={districtId} onChange={(event) => setDistrictId(event.target.value)} disabled={!districts.length || populationBusy}>{districts.map((item) => <option key={item.osm_id} value={item.osm_id}>{item.ad}</option>)}</select><small className="source-inline-status">{populationStatus}</small></DataSourceCard><DataSourceCard sourceId="tuik-ses" title="Socioeconomic level" provider="TÜİK · SES 2023" description="Income, education and occupation combined into an official socioeconomic indicator." meta="Published at province and district level · not neighborhood-level" status={sourceStatusFor("tuik-ses")} action={<button className="btn secondary" disabled>District connector planned</button>} /></div>}
          {dataCategory === "mobility" && <div className="source-list"><DataSourceCard sourceId="openstreetmap-context" title="Street & local services" provider="OpenStreetMap · Overpass" description="Load mapped roads, paths, parks and nearby schools, clinics, pharmacies and other public places." meta={osmContextBusy ? "Querying the study area…" : "OSM coverage varies by place \xB7 up to 5 km\xB2 per request"} status={sourceStatusFor("openstreetmap-context", osmContextBusy)} available action={<button className="btn primary" onClick={loadOsmContext}>{osmContextBusy ? "Loading map data…" : "Add streets & places"}</button>} disabled={!area || area.areaKm2 > 5 || osmContextBusy} /><DataSourceCard sourceId="osm-transit" title="Transit stops & routes" provider="OpenStreetMap · Overpass" description="Load mapped transit stops and route geometry for the selected area." meta={transitBusy ? "Querying the study area…" : "Mapped OSM data \xB7 no schedules \xB7 up to 5 km\xB2 per request"} status={sourceStatusFor("osm-transit", transitBusy)} available action={<button className="btn primary" onClick={loadTransit} disabled={!area || area.areaKm2 > 5 || transitBusy}>{transitBusy ? "Loading transit data…" : "Show stops & routes"}</button>} disabled={!area || area.areaKm2 > 5 || transitBusy} /></div>}
          {dataCategory === "nature" && <div className="source-list"><DataSourceCard sourceId="copernicus-imperviousness-2024" title="Imperviousness density" provider="Copernicus Land Monitoring · 2024" description="Map the percentage of sealed surfaces in each 10 m pixel across Europe." meta="10 m · 2024 · visual WMS overlay; area statistics are not calculated yet" status={sourceStatusFor("copernicus-imperviousness-2024", copernicusBusy)} available action={<button className="btn primary" onClick={addCopernicusImperviousness} disabled={!area || copernicusBusy}>{copernicusBusy ? "Checking service…" : "Show on map"}</button>} /><DataSourceCard sourceId="copernicus-impervious-built-up-2024" title="Impervious built-up" provider="Copernicus Land Monitoring · 2024" description="Show pixels classified as built-up within the sealed-surface footprint." meta="10 m · Europe · binary built-up presence; distinct from building footprints" status={sourceStatusFor("copernicus-impervious-built-up-2024", copernicusBusy)} available action={<button className="btn primary" onClick={addCopernicusBuiltUp} disabled={!area || copernicusBusy}>{copernicusBusy ? "Checking service…" : "Show built-up layer"}</button>} /><DataSourceCard sourceId="copernicus-tree-cover" title="Tree cover density" provider="Copernicus Land Monitoring" description="European tree canopy density is available as a separate high-resolution product." meta="10 m · annual product series through 2023 · catalogue link; map connector not added yet" status={sourceStatusFor("copernicus-tree-cover")} action={<a className="btn secondary" href="https://land.copernicus.eu/en/products/high-resolution-layer-forests-and-tree-cover?tab=tree_cover_density" target="_blank" rel="noreferrer">View Copernicus product <Icon name="external" size={14} /></a>} /><DataSourceCard sourceId="urban-atlas-2021" title="Urban Atlas land use" provider="Copernicus Land Monitoring · 2021" description="Urban and rural land-use classes, including public and private green urban areas, for covered functional urban areas." meta="Vector data · 2021 · Ankara coverage must be confirmed in the product download/viewer" status={sourceStatusFor("urban-atlas-2021")} action={<a className="btn secondary" href="https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2021" target="_blank" rel="noreferrer">View Urban Atlas <Icon name="external" size={14} /></a>} /></div>}
          {dataCategory === "climate" && <div className="source-list"><DataSourceCard sourceId="cams-air-quality" title="Air quality model" provider="Open-Meteo · CAMS" description="Show the latest modelled air-quality estimate at the centre of the selected area. No API key needed." meta="European model grid · approx. 11 km · not a physical monitoring station" status={sourceStatusFor("cams-air-quality", airQualityBusy)} available action={<button className="btn primary" onClick={loadModeledAirQuality}>{airQualityBusy ? "Loading estimate…" : "Show air quality estimate"}</button>} disabled={!area || airQualityBusy}>{airQualityStatus && <small className="source-inline-status">{airQualityStatus}</small>}{airQualityLayer && <AirQualityReadout layer={airQualityLayer} />}</DataSourceCard><DataSourceCard sourceId="dem-elevation" title="Elevation & slope" provider="Copernicus DEM GLO-90 · Open-Meteo" description="Load elevation samples for this boundary and switch the map between elevation, slope, aspect and hillshade." meta="Global · 90 m source grid · no API key · sample spacing adapts to area size" status={sourceStatusFor("dem-elevation", elevationBusy)} available action={<button className="btn primary" onClick={loadElevation}>{elevationBusy ? "Loading elevation…" : demLayer ? "Refresh terrain analysis" : "Load DEM & analyse"}</button>} disabled={!area || elevationBusy}>{demLayer && <div className="dem-summary"><dl className="stat-list"><div><dt>Elevation range</dt><dd className="num">{Math.round(demLayer.demSummary.minElevation)}–{Math.round(demLayer.demSummary.maxElevation)} m</dd></div><div><dt>Mean elevation</dt><dd className="num">{Math.round(demLayer.demSummary.meanElevation)} m</dd></div><div><dt>Mean slope</dt><dd className="num">{demLayer.demSummary.meanSlope.toFixed(1)}°</dd></div><div><dt>Samples · spacing</dt><dd className="num">{demLayer.demSummary.sampleCount} · ~{demLayer.demSummary.sampleSpacingMeters} m</dd></div></dl><div className="segmented" role="group" aria-label="Terrain view">{["elevation", "slope", "aspect", "hillshade"].map((v) => <button key={v} className={(demLayer.style?.demView || demLayer.displayMode || "elevation") === v ? "active" : ""} onClick={() => updateLayerStyle(demLayer.id, { demView: v })}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div><small className="hint">Indicative neighborhood-scale samples, not parcel or engineering data. Open-Meteo + Copernicus attribution required.</small></div>}</DataSourceCard></div>}
          {dataCategory === "planning" && <div className="source-list"><DataSourceCard sourceId="abb-gathering-places" title="Emergency gathering places" provider="Ankara Metropolitan Municipality" description="Official gathering-area map service for Ankara, subject to service access and reuse terms." meta="Municipal map service · endpoint review needed" status={sourceStatusFor("abb-gathering-places")} action={<button className="btn secondary" disabled>Service connector planned</button>} /><DataSourceCard sourceId="abb-city-services" title="Plans & city services" provider="ABB City Guide · Plan Askı" description="Local planning notices, addresses and public service locations from municipal map services." meta="Access format and reuse terms need checking" status={sourceStatusFor("abb-city-services")} action={<button className="btn secondary" disabled>Service connector planned</button>} /></div>}
          <p className="hint with-icon"><Icon name="info" size={16} /> Unavailable data stays marked as unavailable; it is never shown as a zero. Each connected layer keeps its source, date, scale and method.</p>
        </>}
        {panel === "analysis" && <>
          <div className="field"><label className="field-label" htmlFor="analysis-layer">Building layer</label><select id="analysis-layer" className="input" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={!analysisLayers.length}>{!analysisLayers.length && <option value="">No building layer yet</option>}{analysisLayers.map((l) => <option value={l.id} key={l.id}>{l.name}</option>)}</select></div>
          <button className="btn primary block" onClick={runAnalysis}><Icon name="analysis" size={16} /> Run Building Density</button>
          {analysis ? <>
            <section className="result-block"><h3>Building density</h3><dl className="stat-list">
              <div><dt>Buildings in area</dt><dd className="num">{analysis.count == null ? "—" : analysis.count.toLocaleString("en-US")}</dd><small>{analysis.layerName}</small></div>
              <div><dt>Study area</dt><dd className="num">{analysis.areaKm2 ? analysis.areaKm2.toFixed(2) + " km²" : "—"}</dd><small>{analysis.areaKm2 ? "Polygon area (spherical)" : "Draw an area to calculate"}</small></div>
              <div className="is-key"><dt>Building density</dt><dd className="num">{analysis.densityKm2 !== null ? analysis.densityKm2.toFixed(0) + " /km²" : "—"}</dd><small>{analysis.densityKm2 !== null ? "Buildings per square kilometre" : "Requires a study area"}</small></div>
              <div><dt>Building coverage</dt><dd className="num">{analysis.coveragePercent !== null && analysis.coveragePercent !== void 0 ? analysis.coveragePercent.toFixed(2) + " %" : "—"}</dd><small>{analysis.footprintAreaKm2 !== null && analysis.footprintAreaKm2 !== void 0 ? `${analysis.footprintAreaKm2.toFixed(3)} km\xB2 footprint area` : analysis.areaKm2 ? "Requires polygon building footprints" : "Draw an area to calculate"}</small></div>
            </dl></section>
            {analysis.populationProfile && <section className="result-block"><h3>Population (WorldPop estimate)</h3><dl className="stat-list">
              <div><dt>Estimated population</dt><dd className="num">{Math.round(analysis.populationProfile.totalPopulation).toLocaleString("en-US")}</dd></div>
              <div><dt>Population density</dt><dd className="num">{Math.round(analysis.populationProfile.populationDensity).toLocaleString("en-US")} /km²</dd></div>
              <div><dt>Ages 0–19</dt><dd className="num">{analysis.populationProfile.youthShare.toFixed(1)} %</dd></div>
              <div><dt>Ages 65+</dt><dd className="num">{analysis.populationProfile.olderShare.toFixed(1)} %</dd></div>
            </dl><p className="hint">Modeled estimate · {analysis.populationProfile.source} · {analysis.populationProfile.year} · WorldPop · CC BY 4.0</p></section>}
            <div className="button-row"><button className="btn secondary" onClick={exportFootprints}><Icon name="download" size={16} /> Footprints GeoJSON</button><button className="btn secondary" onClick={exportSummary}><Icon name="download" size={16} /> Summary CSV</button></div>
          </> : <div className="empty-state"><p>Load building footprints from <b>Data → Built form</b>, or add your own building file under Layers, then run the analysis.</p>{go("data")}</div>}
          <p className="hint">Method: building count ÷ study area, plus clipped footprint area ÷ study area. Overlapping footprints may be counted twice; buildings are features with a <code>building</code> attribute. Results are approximate.</p>
        </>}
        {panel === "compare" && (comparison.length > 0 ? <>
          <UrbanProfileChart items={comparison} />
          <div className="button-row"><button className="btn secondary" onClick={startArea}><Icon name="plus" size={16} /> Add another area</button><button className="btn ghost" onClick={() => setComparison([])}>Clear comparison</button></div>
          <p className="hint">Spoke lengths compare the saved areas; values keep their original units.</p>
        </> : <div className="empty-state">
          <p>Every area you analyse is added here as a six-axis signature, so you can compare neighbourhoods side by side.</p>
          <ol className="steps"><li>Choose and name a study area</li><li>Load its building footprints</li><li>Run Building Density</li></ol>
          {go(area ? "data" : "area")}
        </div>)}
      </div>
    </aside>}
    <section className="stage" aria-label="Map">
      {shared && <div className="share-banner" role="status"><b>Read-only share</b><span>{shared.name} · changes are not saved. Use “Save a copy” to keep it in your account.</span></div>}
      <div className="mapwrap">
        <div ref={mapRef} className="map" />
        {message && <div className="mapnotice" role="status">{message}</div>}
        {areaMode && <div className="drawhint" onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
          <div className="drawcopy"><b>Draw your study area</b><small>{drawShape === "rectangle" ? "Hold and drag to size a rectangle" : "Click at least 3 boundary corners"}</small>
            <div className="segmented" role="group" aria-label="Shape"><button className={drawShape === "rectangle" ? "active" : ""} onClick={() => changeDrawShape("rectangle")}><Icon name="rect" size={14} /> Rectangle</button><button className={drawShape === "polygon" ? "active" : ""} onClick={() => changeDrawShape("polygon")}><Icon name="polygon" size={14} /> Polygon</button></div>
            <span className="drawvertices">{drawShape === "rectangle" ? drawCount ? "Drag to resize \xB7 release to finish" : "Click, hold & drag" : drawCount + " corners \xB7 3–20 corners"}</span>
            <div className={"drawmeasure " + (drawAreaKm2 > MAX_STUDY_AREA_KM2 ? "over-limit" : "")} aria-live="polite"><span className="measure-kicker">Current area</span><strong className="num">{drawCount < 3 ? "—" : drawAreaKm2.toFixed(2)} km²<small>{drawCount >= 3 ? " \xB7 " + (drawAreaKm2 * 100).toFixed(0) + " ha" : ""}</small></strong><div className="measure-track"><i style={{ width: Math.min(100, drawAreaKm2 / MAX_STUDY_AREA_KM2 * 100) + "%" }} /></div><span className="measure-limit">{drawAreaKm2 > MAX_STUDY_AREA_KM2 ? "Over 25 km\xB2 limit \xB7 reduce the boundary" : drawCount < 3 ? "Area appears after 3 corners" : (MAX_STUDY_AREA_KM2 - drawAreaKm2).toFixed(2) + " km\xB2 left \xB7 25 km\xB2 limit"}</span></div>
          </div>
          <div className="drawactions">{drawShape === "polygon" && <button className="btn ghost" onClick={undoAreaPoint} disabled={drawCount === 0}><Icon name="undo" size={14} /> Undo point</button>}<button className="btn ghost" onClick={cancelArea}>Cancel</button>{drawShape === "polygon" && <button className="btn primary" disabled={drawCount < 3 || drawAreaKm2 > MAX_STUDY_AREA_KM2} onClick={finishArea}><Icon name="check" size={14} /> Finish area</button>}</div>
        </div>}
        {(visibleLayers.length > 0 || area) && <div className="legend"><b>Legend</b><span><i className="legendbase" />Street basemap · OpenStreetMap</span>{visibleLayers.map((layer) => <span key={layer.id}><i className={layer.theme === "dem-grid" ? "legenddem legenddem-" + (layer.style?.demView || layer.displayMode || "elevation") : layer.legendClass || "legendcopernicus"} style={!layer.remoteLayer && layer.theme !== "dem-grid" ? { background: layer.style?.color || "#82998a" } : void 0} />{layer.legendLabel || (layer.theme === "dem-grid" ? (layer.style?.demView || layer.displayMode || "elevation").toUpperCase() + " \xB7 Copernicus GLO-90" : layer.name)}</span>)}{area && <span><i className="legendarea" />Study area</span>}</div>}
      </div>
      <footer className="statusbar" aria-label="Map status">
        <span className="scale" title="Map scale"><span className="scalebar" aria-hidden="true"><i /><i /><i /><i /></span><span className="num">{scaleMeters >= 1000 ? (scaleMeters / 1000).toFixed(1) + " km" : Math.round(scaleMeters) + " m"}</span></span>
        {area ? <button className="status-area" onClick={() => setPanel("area")}><b>{areaLabel}</b><span className="num">{area.areaKm2.toFixed(2)} km²</span></button> : <button className="status-area is-empty" onClick={() => setPanel("area")}>No study area</button>}
        <span className="status-item"><span className="num">{visibleLayers.length}</span> visible {visibleLayers.length === 1 ? "layer" : "layers"}</span>
        {loadedSources.length > 0 && <span className="status-item status-sources" title={loadedSources.join(" · ")}>{loadedSources.join(" · ")}</span>}
      </footer>
    </section>
  </main>;
}
createRoot(document.getElementById("root")).render(<App />);
