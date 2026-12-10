import React, { useEffect, useRef, useState, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { readVectorFile } from './data/importers.js';
import { kizilayStudyArea } from './data/realAreas.js';
import { polygonAreaKm2 } from './core/geo.js';
import { fetchAnkaraDistricts, fetchDistrictNeighborhoods } from './data/neighborhoodPopulation.js';
import { fetchWorldPopProfile } from './data/worldpop.js';
import { fetchAreaContext } from './data/openstreetmap.js';
import { fetchTransitData } from './data/transit.js';
import { fetchAirQualityEstimate } from './data/airQuality.js';
import { fetchElevationGrid } from './data/elevation.js';
import { findImperviousness2024Layer, findImperviousBuiltUp2024Layer } from './data/copernicus.js';
import { getSourceRecord } from './data/sourceCatalog.js';
import { analyzeBuildings, loadMicrosoftBuildings } from './workers/buildings.js';
import { createMap, fitTo, scaleMeters as measureScale, setDrawPreview, syncArea, syncLayers } from './map/mapView.js';
import { demView, layerColor } from './map/layerStyle.js';
import { AirQualityReadout, DataSourceCard, LayerControls, UrbanProfileChart } from './components.jsx';
import { AccountBar } from './account.jsx';
import AgePyramid from './AgePyramid.jsx';
// Panels opened on demand: keep them out of the first download.
const OpportunityStudio = lazy(() => import('./OpportunityStudio.jsx'));
const DataCatalog = lazy(() => import('./DataCatalog.jsx'));
const RenewableEnergyHub = lazy(() => import('./RenewableEnergyHub.jsx'));
import { Icon } from './icons.jsx';
import { api, errorText } from './api.js';
import './style.css';
const createId = () =>
  globalThis.crypto?.randomUUID?.() || `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const MAX_STUDY_AREA_KM2 = 25,
  MAX_STUDY_AREA_VERTICES = 20;
if (import.meta.env.PROD) {
  let reports = 0; // a broken page can throw in a loop; five reports per visit are enough to see it
  const report = (message, stack) => {
    if (++reports > 5) return;
    fetch('/api/v1/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        message: String(message || '').slice(0, 500),
        stack: String(stack || '').slice(0, 2000),
        url: location.pathname.replace(/^\/p\/.*/, '/p/…'),
      }),
    }).catch(() => {}); // share tokens stay out of the log
  };
  addEventListener('error', (e) => report(e.message, e.error?.stack));
  addEventListener('unhandledrejection', (e) => report(e.reason?.message || e.reason, e.reason?.stack));
}
function App() {
  const [current, setCurrent] = useState(null),
    [shared, setShared] = useState(null),
    [panel, setPanel] = useState('area'),
    [scaleMeters, setScaleMeters] = useState(0),
    [mapReady, setMapReady] = useState(false),
    mapRef = useRef(null),
    mapObj = useRef(null),
    drawRef = useRef(null),
    dragStartRef = useRef(null),
    projectInputRef = useRef(null),
    dataInputRef = useRef(null),
    [drawShape, setDrawShape] = useState('rectangle'),
    [drawCount, setDrawCount] = useState(0),
    [drawAreaKm2, setDrawAreaKm2] = useState(0),
    [layers, setLayers] = useState([]),
    [expandedLayer, setExpandedLayer] = useState(null),
    [analysis, setAnalysis] = useState(null),
    [comparison, setComparison] = useState([]),
    [area, setArea] = useState(null),
    [areaName, setAreaName] = useState(''),
    [busy, setBusy] = useState(false),
    [osmBusy, setOsmBusy] = useState(false),
    [message, setMessage] = useState(''),
    [areaMode, setAreaMode] = useState(false),
    [selected, setSelected] = useState(''),
    [districts, setDistricts] = useState([]),
    [districtId, setDistrictId] = useState('1812321'),
    [populationBusy, setPopulationBusy] = useState(false),
    [populationStatus, setPopulationStatus] = useState('Loading the neighborhood list…'),
    [populationRelease, setPopulationRelease] = useState(''),
    [worldPopBusy, setWorldPopBusy] = useState(false),
    [worldPopStatus, setWorldPopStatus] = useState(''),
    [dataCategory, setDataCategory] = useState('built'),
    [osmContextBusy, setOsmContextBusy] = useState(false),
    [transitBusy, setTransitBusy] = useState(false),
    [copernicusBusy, setCopernicusBusy] = useState(false),
    [airQualityBusy, setAirQualityBusy] = useState(false),
    [airQualityStatus, setAirQualityStatus] = useState(''),
    [elevationBusy, setElevationBusy] = useState(false);
  const userLayers = layers.filter((l) => l.kind === 'user'),
    platformLayers = layers.filter((l) => l.kind === 'platform'),
    resultLayers = layers.filter((l) => l.kind === 'result'),
    analysisLayers = layers.filter(
      (l) =>
        l.kind !== 'result' &&
        !l.remoteLayer &&
        (l.kind === 'user' || l.data?.features?.some((feature) => feature.properties?.building)),
    ),
    airQualityLayer = layers.find((l) => l.theme === 'air-quality' && l.areaId === area?.id),
    demLayer = layers.find((l) => l.theme === 'dem-grid' && l.areaId === area?.id);
  const sourceStatusFor = (sourceId, busy2 = false) => {
    if (busy2) return 'Checking source\u2026';
    if (sourceId === 'tuik-ses') return 'SES CSV import \xB7 available';
    if (
      (sourceId === 'worldpop-profile' &&
        analysis?.populationProfile?.sourceId === sourceId &&
        analysis.populationProfile.areaId === area?.id) ||
      layers.some((layer) => layer.sourceId === sourceId && (!layer.areaId || layer.areaId === area?.id))
    )
      return 'Added for this area';
    const record = getSourceRecord(sourceId);
    return record?.integration === 'connector'
      ? 'In-app connector \xB7 check area'
      : record?.integration === 'catalog'
        ? 'Official source \xB7 connector pending'
        : 'Planned \xB7 not connected';
  };
  function recordAreaComparison(currentArea, metrics, layerName) {
    if (!currentArea) return;
    const areaId = currentArea.id || createId(),
      item = {
        id: createId(),
        areaId,
        name: areaName.trim() || currentArea.feature.properties?.name || `Area ${comparison.length + 1}`,
        count: metrics.count,
        densityKm2: metrics.densityKm2,
        coveragePercent: metrics.coveragePercent,
        areaKm2: metrics.areaKm2,
        layerName,
      };
    setComparison((values) => {
      const index = values.findIndex((value) => value.areaId === areaId);
      if (index < 0) return [...values, item];
      const next = values.slice();
      next[index] = { ...next[index], ...item, id: next[index].id };
      return next;
    });
  }
  function downloadFile(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type })),
      link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  }
  function buildSnapshot() {
    return {
      format: 'urban-dna-project',
      version: 1,
      savedAt: /* @__PURE__ */ new Date().toISOString(),
      layers,
      area: area ? { feature: area.feature, areaKm2: area.areaKm2 } : null,
      analysis,
      comparison,
      selected,
    };
  }
  function saveProject() {
    downloadFile('citymorphics-project.json', JSON.stringify(buildSnapshot()), 'application/json');
    setMessage('Project file downloaded.');
  }
  function leaveShared() {
    setShared(null);
    history.replaceState(null, '', '/app');
  }
  function restoreProject(project) {
    if (project.format !== 'urban-dna-project' || project.version !== 1 || !Array.isArray(project.layers))
      throw new Error('This is not a valid CityMorphics project file.');
    const removedIds = /* @__PURE__ */ new Set(['worldcover-2021', 'sentinel-ndvi-2021', 'sentinel-satellite-eox']);
    const restored = project.layers
      .filter(
        (l) =>
          l &&
          typeof l.id === 'string' &&
          !removedIds.has(l.id) &&
          l.data?.type === 'FeatureCollection' &&
          Array.isArray(l.data.features),
      )
      .map(({ _leaflet, _tileFallbackTimer, ...l }) => l); // files saved before the MapLibre switch may carry these
    if (!restored.length) throw new Error('The project file has no layer that can be opened.');
    const savedArea = project.area?.feature?.geometry ? project.area : null,
      nextArea = savedArea ? { ...savedArea, id: savedArea.id || createId() } : null;
    setLayers(restored);
    setArea(nextArea);
    setAreaName(nextArea?.feature.properties?.name || '');
    setAnalysis(project.analysis || null);
    setComparison(Array.isArray(project.comparison) ? project.comparison : []);
    setSelected(
      restored.some((l) => l.id === project.selected)
        ? project.selected
        : restored.find((l) => l.kind !== 'result')?.id || '',
    );
    setMessage('Project opened.');
    if (nextArea?.feature) fitTo(mapObj.current, nextArea.feature);
  }
  function openProject(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then((text) => {
        restoreProject(JSON.parse(text));
        setCurrent(null);
        if (shared) leaveShared();
      })
      .catch((err) => setMessage(`The project could not be opened: ${err.message}`))
      .finally(() => {
        e.target.value = '';
      });
  }
  function exportFootprints() {
    const result = layers.find((l) => l.kind === 'result' && l.source === 'Building Density');
    if (!result?.data?.features?.length) {
      setMessage('There is no building result to export.');
      return;
    }
    downloadFile('building-density-footprints.geojson', JSON.stringify(result.data), 'application/geo+json');
    setMessage(`${result.data.features.length} bina GeoJSON olarak indirildi.`);
  }
  function exportSummary() {
    if (!analysis) {
      setMessage('Run Building Density first.');
      return;
    }
    const rows = [
      ['indicator', 'value', 'unit', 'source'],
      ['building_count', analysis.count, 'buildings', analysis.layerName],
      ['study_area', analysis.areaKm2 ?? '', 'km2', 'drawn polygon'],
      ['building_density', analysis.densityKm2 ?? '', 'buildings/km2', 'count / area'],
      ['building_coverage', analysis.coveragePercent ?? '', 'percent', 'clipped footprint area / study area'],
    ];
    const csv =
      '\uFEFF' + rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    downloadFile('building-density-summary.csv', csv, 'text/csv;charset=utf-8');
    setMessage('Analysis summary downloaded as CSV.');
  }
  useEffect(() => {
    let map;
    try {
      map = createMap(mapRef.current);
    } catch (err) {
      setMessage('This browser cannot draw the map (WebGL is unavailable or turned off).');
      return;
    }
    mapObj.current = map;
    const resize = new ResizeObserver(() => map.resize()); // panels open and close beside the map
    resize.observe(mapRef.current);
    const measure = () => setScaleMeters(measureScale(map)); // ground length of the 56 px status-bar scale
    map.on('moveend', measure);
    map.on('resize', measure);
    map.on('load', () => {
      setMapReady(true);
      measure();
    });
    return () => {
      resize.disconnect();
      map.remove();
    };
  }, []);
  useEffect(() => {
    const m = location.pathname.match(/^\/p\/([\w-]+)\/?$/);
    if (!m) return;
    api('GET', '/shared/' + m[1])
      .then((d) => {
        restoreProject(d.project);
        setShared({ name: d.name });
      })
      .catch((err) =>
        setMessage(
          err.code === 'not_found'
            ? 'This share link is invalid or has been turned off.'
            : `The shared project could not be opened: ${err.code ? errorText(err) : err.message}`,
        ),
      );
  }, []);
  useEffect(() => {
    const map = mapObj.current;
    if (!map || !mapReady || !areaMode) return;
    map.getContainer().classList.add('drawing');
    map.doubleClickZoom.disable();
    const stop = () => {
      map.dragPan.enable();
      map.doubleClickZoom.enable();
      map.getContainer().classList.remove('drawing');
    };
    if (drawShape === 'rectangle') {
      map.dragPan.disable();
      map.on('mousedown', startRectangle);
      map.on('mousemove', moveRectangle);
      map.on('mouseup', finishRectangle);
      const releaseOutside = (event) => {
        if (!dragStartRef.current) return;
        const box = map.getCanvas().getBoundingClientRect();
        finishRectangle({ lngLat: map.unproject([event.clientX - box.left, event.clientY - box.top]) });
      };
      window.addEventListener('mouseup', releaseOutside);
      return () => {
        map.off('mousedown', startRectangle);
        map.off('mousemove', moveRectangle);
        map.off('mouseup', finishRectangle);
        window.removeEventListener('mouseup', releaseOutside);
        stop();
      };
    }
    map.on('click', areaClick);
    return () => {
      map.off('click', areaClick);
      stop();
    };
  }, [mapReady, areaMode, drawShape]);
  useEffect(() => {
    let active = true;
    fetchAnkaraDistricts()
      .then(({ districts: items, release, boundaryDate }) => {
        if (!active) return;
        setDistricts(items.slice().sort((a, b) => a.ad.localeCompare(b.ad, 'tr')));
        setPopulationRelease(release + ' \xB7 boundaries ' + boundaryDate);
        setPopulationStatus('Ankara districts are ready. Choose a district to load neighborhood population.');
      })
      .catch((err) => {
        if (active) setPopulationStatus('The neighborhood catalogue could not be opened: ' + err.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!mapReady) return;
    syncLayers(mapObj.current, layers, (layer, status) =>
      setMessage(
        status === 'loaded' ? layer.name + ': map tiles loaded.' : layer.name + ': the map service returned no image.',
      ),
    );
  }, [mapReady, layers]);
  useEffect(() => {
    if (!mapReady) return;
    syncArea(mapObj.current, area, (index, lngLat, marker) => {
      const corners = area.feature.geometry.coordinates[0].slice(0, -1),
        nextRing = corners.map((value) => [...value]),
        previous = nextRing[index];
      nextRing[index] = [lngLat.lng, lngLat.lat];
      nextRing.push(nextRing[0]);
      const areaKm2 = polygonAreaKm2(nextRing);
      if (areaKm2 > MAX_STUDY_AREA_KM2) {
        marker.setLngLat(previous);
        setMessage('The edited area is over the ' + MAX_STUDY_AREA_KM2 + ' km² limit.');
        return;
      }
      setArea((current2) =>
        current2?.id === area.id
          ? {
              ...current2,
              feature: { ...current2.feature, geometry: { ...current2.feature.geometry, coordinates: [nextRing] } },
              areaKm2,
            }
          : current2,
      );
      setMessage('Study area updated: ' + areaKm2.toFixed(2) + ' km²');
    });
  }, [mapReady, area]);
  function chooseFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMessage('');
    readVectorFile(file)
      .then((parsed) => {
        const data = parsed.data || parsed;
        const layer = { id: createId(), name: file.name, source: file.name, visible: true, data, kind: 'user' };
        setLayers((v) => [...v, layer]);
        setSelected(layer.id);
        if (parsed.tables) setMessage(`GeoPackage read: ${parsed.tables.join(', ')}.`);
        else setMessage(`${data.features.length.toLocaleString('en-US')} features imported.`);
      })
      .catch((err) => setMessage(`The file could not be read: ${err.message}`))
      .finally(() => {
        setBusy(false);
        e.target.value = '';
      });
  }
  function changeDrawShape(shape) {
    dragStartRef.current = null;
    drawRef.current = [];
    setDrawCount(0);
    setDrawAreaKm2(0);
    setDrawPreview(mapObj.current);
    setDrawShape(shape);
    setMessage(
      shape === 'polygon'
        ? 'Click on the map to place the corners of the study area.'
        : 'Press and drag on the map to draw the study area.',
    );
  }
  function startArea() {
    if (!mapObj.current) return;
    drawRef.current = [];
    dragStartRef.current = null;
    setDrawCount(0);
    setDrawAreaKm2(0);
    setDrawShape('rectangle');
    setAreaMode(true);
    setMessage('Press and drag on the map to draw the study area.');
    document.querySelector('.mapwrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function startRectangle(e) {
    if (e.originalEvent?.target?.closest('.drawhint,.study-edit-target')) return;
    if (e.originalEvent?.button !== void 0 && e.originalEvent.button !== 0) return;
    e.preventDefault();
    dragStartRef.current = [e.lngLat.lng, e.lngLat.lat];
    drawRef.current = [];
    setDrawCount(2);
  }
  function moveRectangle(e) {
    if (!dragStartRef.current) return;
    const [startLng, startLat] = dragStartRef.current,
      west = Math.min(startLng, e.lngLat.lng),
      east = Math.max(startLng, e.lngLat.lng),
      south = Math.min(startLat, e.lngLat.lat),
      north = Math.max(startLat, e.lngLat.lat),
      ring = [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ];
    setDrawPreview(mapObj.current, { ring });
    drawRef.current = ring;
    setDrawCount(4);
    setDrawAreaKm2(polygonAreaKm2(ring));
  }
  function finishRectangle(e) {
    if (!dragStartRef.current) return;
    if (e?.lngLat) moveRectangle(e);
    const ring = drawRef.current,
      areaKm2 = ring?.length ? polygonAreaKm2(ring) : 0;
    dragStartRef.current = null;
    if (!ring?.length || areaKm2 < 1e-5) {
      setMessage('Hold the mouse button down and drag a little further to select an area.');
      cancelArea();
      return;
    }
    if (areaKm2 > MAX_STUDY_AREA_KM2) {
      setMessage(
        'The rectangle is ' +
          areaKm2.toFixed(2) +
          ' km². The limit is ' +
          MAX_STUDY_AREA_KM2 +
          ' km²; draw a smaller one.',
      );
      cancelArea();
      return;
    }
    const feature = {
      type: 'Feature',
      properties: { name: 'Area ' + (comparison.length + 1) },
      geometry: { type: 'Polygon', coordinates: [ring] },
    };
    commitArea(feature, areaKm2);
  }
  function showPoints(pts) {
    setDrawCount(pts.length);
    setDrawAreaKm2(pts.length >= 3 ? polygonAreaKm2([...pts, pts[0]]) : 0);
    setDrawPreview(mapObj.current, { points: pts });
  }
  function areaClick(e) {
    const pts = drawRef.current;
    if (pts.length >= MAX_STUDY_AREA_VERTICES) {
      setMessage(`You can place up to ${MAX_STUDY_AREA_VERTICES} corners. Finish the area, or cancel and draw again.`);
      return;
    }
    pts.push([e.lngLat.lng, e.lngLat.lat]);
    showPoints(pts);
  }
  function undoAreaPoint() {
    const pts = drawRef.current;
    if (!pts?.length) return;
    pts.pop();
    showPoints(pts);
  }
  function cancelArea() {
    setDrawPreview(mapObj.current);
    dragStartRef.current = null;
    setAreaMode(false); // the drawing effect's cleanup detaches the map handlers
    setDrawCount(0);
    setDrawAreaKm2(0);
  }
  function useKizilayArea() {
    const feature = kizilayStudyArea,
      ring = feature.geometry.coordinates[0],
      nextArea = { id: createId(), feature, areaKm2: polygonAreaKm2(ring) };
    setArea(nextArea);
    setAreaName(feature.properties.name);
    setAnalysis(null);
    setLayers((v) => v.filter((l) => l.kind !== 'result'));
    fitTo(mapObj.current, feature);
    setMessage('Kızılay study area is ready. Load real building footprints from the Data panel.');
  }
  async function loadOsmBuildings() {
    if (!area) return;
    if (area.areaKm2 > MAX_STUDY_AREA_KM2) {
      setMessage(`The download limit is ${MAX_STUDY_AREA_KM2} km². Draw a smaller study area.`);
      return;
    }
    setOsmBusy(true);
    setMessage('Connecting to the Microsoft data catalogue…');
    try {
      const { data, out, coverage, inside } = await loadMicrosoftBuildings(area);
      const layer = {
        id: `microsoft-${createId()}`,
        areaId: area.id,
        name: 'Microsoft ML building footprints',
        source: 'Microsoft Global ML \xB7 CDLA-Permissive-2.0',
        sourceId: 'microsoft-buildings',
        visible: true,
        data,
        kind: 'platform',
      };
      setSelected(layer.id);
      if (data.features.length) {
        setAnalysis({ ...out, ...coverage, layerName: layer.name, areaKm2: area.areaKm2 });
        recordAreaComparison(
          area,
          {
            count: out.count,
            densityKm2: out.densityKm2,
            coveragePercent: coverage.coveragePercent,
            areaKm2: area.areaKm2,
          },
          layer.name,
        );
        setLayers((v) => [
          ...v.filter((l) => l.source !== 'Microsoft Global ML \xB7 CDLA-Permissive-2.0' && l.kind !== 'result'),
          layer,
          {
            id: 'building-density',
            name: 'Building Density \xB7 result',
            source: 'Building Density',
            visible: true,
            kind: 'result',
            data: { type: 'FeatureCollection', features: inside },
          },
        ]);
        setMessage(
          `${data.features.length.toLocaleString('en-US')} Microsoft footprints loaded; ${out.count.toLocaleString('en-US')} buildings inside the area.`,
        );
      } else {
        setLayers((v) => [...v.filter((l) => l.source !== 'Microsoft Global ML \xB7 CDLA-Permissive-2.0'), layer]);
        setAnalysis(null);
        setMessage('The data tiles downloaded, but no footprint intersects the study area.');
      }
    } catch (err) {
      setMessage(`Microsoft building data could not be loaded: ${err.message}`);
    } finally {
      setOsmBusy(false);
    }
  }
  async function loadOsmContext() {
    if (!area) return;
    if (area.areaKm2 > 5) {
      setMessage('OpenStreetMap requests are limited to 5 km². Choose a smaller area.');
      return;
    }
    setOsmContextBusy(true);
    setMessage('Loading OpenStreetMap streets and services…');
    try {
      const feature = { ...area.feature, properties: { ...area.feature.properties, areaKm2: area.areaKm2 } },
        data = await fetchAreaContext(feature),
        layer = {
          id: 'osm-context-' + area.id,
          name: 'OpenStreetMap \xB7 streets & services',
          source: 'OpenStreetMap \xB7 Overpass API',
          sourceId: 'openstreetmap-context',
          visible: true,
          data,
          kind: 'platform',
          theme: 'osm-context',
        };
      setLayers((values) => [
        ...values.filter((item) => !(item.theme === 'osm-context' && item.areaId === area.id)),
        { ...layer, areaId: area.id },
      ]);
      setMessage('OpenStreetMap: ' + data.features.length.toLocaleString('en-US') + ' roads and places added.');
    } catch (error) {
      setMessage('OpenStreetMap data could not be loaded: ' + error.message);
    } finally {
      setOsmContextBusy(false);
    }
  }
  async function addCopernicusImperviousness() {
    if (!area) return;
    setCopernicusBusy(true);
    setMessage('Checking the Copernicus 2024 map service…');
    try {
      const service = await findImperviousness2024Layer(),
        layer = {
          id: 'copernicus-imperviousness-2024',
          name: 'Imperviousness Density \xB7 2024',
          source: 'Copernicus Land Monitoring Service \xB7 2024 \xB7 10 m',
          sourceId: 'copernicus-imperviousness-2024',
          visible: true,
          kind: 'platform',
          data: { type: 'FeatureCollection', features: [] },
          remoteLayer: service,
        };
      setLayers((values) => [...values.filter((item) => item.id !== layer.id), layer]);
      setMessage(
        'Copernicus imperviousness layer added. It is shown on the map only; area averages are not calculated yet.',
      );
    } catch (error) {
      setMessage('The Copernicus layer could not be added: ' + error.message);
    } finally {
      setCopernicusBusy(false);
    }
  }
  async function addCopernicusBuiltUp() {
    if (!area) return;
    setCopernicusBusy(true);
    setMessage('Checking the Copernicus built-up layer…');
    try {
      const service = await findImperviousBuiltUp2024Layer(),
        layer = {
          id: 'copernicus-impervious-built-up-2024',
          name: 'Impervious Built-Up \xB7 2024',
          source: 'Copernicus Land Monitoring Service \xB7 2024 \xB7 10 m \xB7 binary',
          sourceId: 'copernicus-impervious-built-up-2024',
          visible: true,
          kind: 'platform',
          data: { type: 'FeatureCollection', features: [] },
          remoteLayer: {
            ...service,
            version: '1.3.0',
            attribution: 'Copernicus Land Monitoring Service \xB7 Impervious Built-Up 2024',
          },
        };
      setLayers((values) => [...values.filter((item) => item.id !== layer.id), layer]);
      setMessage(
        'Copernicus Impervious Built-Up 2024 added. It is a built-up presence raster, not a building footprint count.',
      );
    } catch (error) {
      setMessage('The Copernicus built-up layer could not be added: ' + error.message);
    } finally {
      setCopernicusBusy(false);
    }
  }
  async function loadElevation() {
    if (!area) return;
    setElevationBusy(true);
    setMessage('Loading Copernicus GLO-90 elevation samples…');
    try {
      const result = await fetchElevationGrid(area.feature, area.areaKm2),
        layer = {
          id: 'dem-grid-' + area.id,
          areaId: area.id,
          name: 'Elevation & slope \xB7 Copernicus GLO-90',
          source: 'Open-Meteo Elevation API \xB7 Copernicus DEM GLO-90 \xB7 90 m',
          sourceId: 'dem-elevation',
          visible: true,
          kind: 'platform',
          theme: 'dem-grid',
          displayMode: 'elevation',
          demSummary: result.summary,
          data: result.data,
        };
      setLayers((current2) => [
        ...current2.filter((item) => !(item.theme === 'dem-grid' && item.areaId === area.id)),
        layer,
      ]);
      setMessage(
        result.summary.sampleCount +
          ' DEM samples loaded · sample spacing about ' +
          result.summary.sampleSpacingMeters +
          ' m.',
      );
    } catch (error) {
      setMessage('Elevation data could not be loaded: ' + error.message);
    } finally {
      setElevationBusy(false);
    }
  }
  async function loadModeledAirQuality() {
    if (!area) return;
    setAirQualityBusy(true);
    setAirQualityStatus('Loading the model estimate for the study-area centre…');
    try {
      const data = await fetchAirQualityEstimate(area.feature),
        layer = {
          id: 'air-quality-model-' + area.id,
          name: 'Air quality model \xB7 CAMS',
          source: 'Open-Meteo \xB7 CAMS \xB7 model grid ~11 km',
          sourceId: 'cams-air-quality',
          visible: true,
          data,
          kind: 'platform',
          theme: 'air-quality',
          areaId: area.id,
        };
      setLayers((values) => [
        ...values.filter((item) => !(item.theme === 'air-quality' && item.areaId === area.id)),
        layer,
      ]);
      setAirQualityStatus('Model estimate added · ' + (data.metadata.modelTime || '') + ' · about 11 km resolution.');
    } catch (error) {
      setAirQualityStatus(error.message);
    } finally {
      setAirQualityBusy(false);
    }
  }
  async function loadNeighborhoodPopulation() {
    const district = districts.find((item) => String(item.osm_id) === String(districtId));
    if (!district) {
      setPopulationStatus('Choose an Ankara district first.');
      return;
    }
    setPopulationBusy(true);
    setPopulationStatus(district.ad + ': loading neighborhood population…');
    try {
      const data = await fetchDistrictNeighborhoods(district.osm_id),
        id = 'tuik-neighborhoods-' + district.osm_id,
        mapped = data.features.filter(
          (feature) =>
            feature.properties?.g === 's' &&
            feature.geometry &&
            ['Polygon', 'MultiPolygon'].includes(feature.geometry.type),
        ).length,
        layer = {
          id,
          name: 'Ankara \xB7 ' + district.ad + ' neighborhoods',
          source: 'T\xDC\u0130K ADNKS 2025 \xB7 OSM boundary overlay',
          sourceId: 'tuik-neighborhoods',
          kind: 'platform',
          theme: 'population-density',
          visible: true,
          data,
        };
      setLayers((values) => [...values.filter((item) => item.id !== id), layer]);
      fitTo(mapObj.current, data);
      setPopulationStatus(
        district.ad +
          ': ' +
          data.features.length +
          ' records · ' +
          mapped +
          ' neighborhoods have a map boundary. Click a neighborhood on the map to see its population.',
      );
    } catch (error) {
      setPopulationStatus('Neighborhood data could not be loaded: ' + error.message);
    } finally {
      setPopulationBusy(false);
    }
  }
  async function loadTransit() {
    if (!area) return;
    if (area.areaKm2 > 5) {
      setMessage('Transit requests are limited to 5 km². Choose a smaller area.');
      return;
    }
    setTransitBusy(true);
    setMessage('Loading OpenStreetMap stops and mapped routes…');
    try {
      const feature = { ...area.feature, properties: { ...area.feature.properties, areaKm2: area.areaKm2 } },
        data = await fetchTransitData(feature),
        stopCount = data.metadata.stopCount,
        routeCount = data.metadata.routeSegmentCount,
        layer = {
          id: 'osm-transit-' + area.id,
          name: 'OpenStreetMap \xB7 transit',
          source: 'OpenStreetMap \xB7 Overpass API',
          sourceId: 'osm-transit',
          visible: true,
          data,
          kind: 'platform',
          theme: 'transit',
          areaId: area.id,
        };
      setLayers((values) => [
        ...values.filter((item) => !(item.theme === 'transit' && item.areaId === area.id)),
        layer,
      ]);
      setMessage(
        data.metadata.routeWarning
          ? `OpenStreetMap: ${stopCount} stops added; routes could not be loaded right now (${data.metadata.routeWarning}).`
          : routeCount
            ? `OpenStreetMap: ${stopCount} stops and ${routeCount} route segments added. These are not live timetable data.`
            : `OpenStreetMap: ${stopCount} stops added; no mapped route relation was found in this area.`,
      );
    } catch (error) {
      setMessage('Transit data could not be loaded: ' + error.message);
    } finally {
      setTransitBusy(false);
    }
  }
  async function loadWorldPopProfile() {
    if (!area) return;
    setWorldPopBusy(true);
    setWorldPopStatus('Loading WorldPop age and population estimates\u2026');
    try {
      const profile = await fetchWorldPopProfile(area.feature, 2025),
        metrics = { ...profile, areaId: area.id, areaKm2: area.areaKm2, sourceId: 'worldpop-profile' };
      setAnalysis((current2) =>
        current2
          ? { ...current2, populationProfile: metrics }
          : {
              count: null,
              areaKm2: area.areaKm2,
              densityKm2: null,
              coveragePercent: null,
              footprintAreaKm2: null,
              layerName: 'Building layer not analyzed',
              populationProfile: metrics,
            },
      );
      setComparison((values) => {
        const index = values.findIndex((value) => value.areaId === area.id),
          base =
            index >= 0
              ? values[index]
              : {
                  id: createId(),
                  areaId: area.id,
                  name: areaName.trim() || area.feature.properties?.name || 'Study area',
                  count: null,
                  densityKm2: null,
                  coveragePercent: null,
                  areaKm2: area.areaKm2,
                  layerName: analysis?.layerName || '\u2014',
                },
          row = { ...base, ...metrics };
        if (index < 0) return [...values, row];
        const next = values.slice();
        next[index] = row;
        return next;
      });
      setWorldPopStatus('WorldPop estimates added for ' + profile.year + '.');
    } catch (error) {
      setWorldPopStatus('WorldPop data could not be loaded: ' + error.message);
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
    setLayers((v) => v.filter((l) => l.kind !== 'result'));
    fitTo(mapObj.current, feature);
    setMessage('Study area: ' + a.areaKm2.toFixed(2) + ' km²');
  }
  function finishArea() {
    const pts = drawRef.current;
    if (pts.length < 3) {
      setMessage('Place at least 3 corners to finish the area.');
      return;
    }
    if (pts.length > MAX_STUDY_AREA_VERTICES) {
      setMessage('An area can have at most ' + MAX_STUDY_AREA_VERTICES + ' corners.');
      return;
    }
    const ring = [...pts, pts[0]],
      feature = {
        type: 'Feature',
        properties: { name: 'Area ' + (comparison.length + 1) },
        geometry: { type: 'Polygon', coordinates: [ring] },
      },
      areaKm2 = polygonAreaKm2(ring);
    if (areaKm2 > MAX_STUDY_AREA_KM2) {
      setMessage(
        'The study area is ' +
          areaKm2.toFixed(1) +
          ' km². The limit is ' +
          MAX_STUDY_AREA_KM2 +
          ' km²; draw a smaller area.',
      );
      return;
    }
    commitArea(feature, areaKm2);
  }
  function clearArea() {
    if (areaMode) cancelArea();
    setDrawPreview(mapObj.current);
    drawRef.current = [];
    dragStartRef.current = null;
    setDrawCount(0);
    setDrawAreaKm2(0);
    setAreaMode(false);
    setArea(null);
    setAreaName('');
    setAnalysis(null);
    setLayers((v) => v.filter((l) => l.kind !== 'result'));
    setMessage('Study area and its corners cleared.');
  }
  async function runAnalysis() {
    const src = layers.find((l) => l.id === selected);
    if (!src) {
      setMessage('Choose a building layer first.');
      return;
    }
    const microsoft = src.source?.startsWith('Microsoft Global ML');
    if (microsoft && area && src.areaId && src.areaId !== area.id) {
      setMessage(
        'This building layer was downloaded for another study area. Use “Add buildings to map” under Data → Built form.',
      );
      return;
    }
    setMessage('Analysing buildings…');
    try {
      const { out, coverage, inside } = await analyzeBuildings(src.data.features, area, { microsoft });
      setAnalysis({ ...out, ...coverage, layerName: src.name, areaKm2: area?.areaKm2 || null });
      if (area)
        recordAreaComparison(
          area,
          {
            count: out.count,
            densityKm2: out.densityKm2,
            coveragePercent: coverage.coveragePercent,
            areaKm2: area.areaKm2,
          },
          src.name,
        );
      setLayers((v) =>
        v
          .filter((l) => l.kind !== 'result')
          .concat({
            id: 'building-density',
            name: 'Building Density \xB7 result',
            source: 'Building Density',
            visible: true,
            kind: 'result',
            data: { type: 'FeatureCollection', features: inside },
          }),
      );
      setMessage(
        out.count
          ? `${out.count.toLocaleString('en-US')} buildings analysed.`
          : 'No feature has a building tag. OpenStreetMap data needs a “building” attribute.',
      );
    } catch (err) {
      setMessage('The analysis failed: ' + err.message);
    }
  }
  function toggle(id) {
    setLayers((v) => v.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  }
  function updateLayerStyle(id, style) {
    setLayers((v) => v.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...style } } : l)));
  }
  function moveLayer(id, direction) {
    setLayers((current2) => {
      const index = current2.findIndex((l) => l.id === id),
        next = index + direction;
      if (next < 0 || next >= current2.length || current2[next].kind !== current2[index].kind) return current2;
      const value = current2.slice();
      [value[index], value[next]] = [value[next], value[index]];
      return value;
    });
  }
  function remove(id) {
    setLayers((v) => v.filter((item) => item.id !== id));
    if (selected === id) setSelected('');
  }
  const TOOLS = [
    { id: 'layers', label: 'Layers', icon: 'layers', count: layers.length },
    { id: 'area', label: 'Area', icon: 'area' },
    { id: 'data', label: 'Data', icon: 'data' },
    { id: 'analysis', label: 'Analysis', icon: 'analysis' },
    { id: 'compare', label: 'Compare', icon: 'compare', count: comparison.length },
    { id: 'catalog', label: 'Sources', icon: 'catalog' },
  ];
  const THEMES = [
    { id: 'built', label: 'Built form', question: 'How is this place built?', count: 1 },
    { id: 'people', label: 'People', question: 'Who lives in this area?', count: 3 },
    { id: 'mobility', label: 'Mobility', question: 'How can people move around?', count: 2 },
    { id: 'nature', label: 'Nature', question: 'Where are the green and open spaces?', count: 4 },
    { id: 'climate', label: 'Environment', question: 'What environmental context is available?', count: 2 },
    { id: 'planning', label: 'Planning & risk', question: 'What local plans and risk data exist?', count: 2 },
    { id: 'energy', label: 'Energy', question: 'What renewable energy potential is there?', count: 8 },
  ];
  const addOrReplaceLayer = (layer) =>
    setLayers((current2) => [...current2.filter((item) => item.id !== layer.id), layer]);
  const widePanel = panel === 'analysis' || panel === 'catalog' || (panel === 'data' && dataCategory === 'energy');
  const theme = THEMES.find((t) => t.id === dataCategory) || THEMES[0];
  const areaLabel = area ? areaName.trim() || area.feature.properties?.name || 'Study area' : '';
  const visibleLayers = layers.filter((layer) => layer.visible);
  const loadedSources = [
    ...new Set(
      layers
        .filter((l) => l.kind !== 'result')
        .map((l) => l.source)
        .filter(Boolean),
    ),
  ];
  const layerList = (items) =>
    items.map((l) => (
      <LayerControls
        key={l.id}
        layer={l}
        expanded={expandedLayer === l.id}
        onExpand={(id) => setExpandedLayer(id === expandedLayer ? null : id)}
        onToggle={toggle}
        onRemove={remove}
        onUpdate={updateLayerStyle}
        onMove={moveLayer}
      />
    ));
  const go = (id) => (
    <button className="btn secondary block" onClick={() => setPanel(id)}>
      {{ data: 'Load data for this area', area: 'Choose a study area', analysis: 'Go to analysis' }[id]}{' '}
      <Icon name="arrowRight" size={16} />
    </button>
  );
  return (
    <main className={'app' + (panel ? ' has-panel' : '') + (widePanel ? ' panel-wide' : '')}>
      <header className="topbar">
        <a className="brand" href="/app" aria-label="CityMorphics, start a new workspace">
          <span className="brandmark" aria-hidden="true">
            <svg viewBox="0 0 40 40">
              <path d="M5 7h12v12H5zM21 7h14v6H21zM21 17h6v16h-6zM11 23h8v10h-8zM30 17h5v16h-5z" />
              <circle cx="8" cy="31" r="3" />
            </svg>
          </span>
          <span className="brandname">CityMorphics</span>
        </a>
        <div className="crumbs" aria-label="Current project">
          <span className="crumb-root">{shared ? 'Shared' : current ? 'My projects' : 'Workspace'}</span>
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
          <b className="crumb-name">{shared ? shared.name : current ? current.name : 'Untitled study'}</b>
          <span className={'save-state' + (current && !shared ? ' is-saved' : '')}>
            {shared ? 'Read-only' : current ? 'In your account' : 'Not saved'}
          </span>
        </div>
        <div className="top-actions">
          <button
            className="btn ghost"
            onClick={() => projectInputRef.current?.click()}
            title="Open a project file (.json)"
            aria-label="Open file"
          >
            <Icon name="folder" size={16} />
            <span>Open file</span>
          </button>
          <button
            className="btn ghost"
            onClick={saveProject}
            title="Download this project as a file"
            aria-label="Download"
          >
            <Icon name="download" size={16} />
            <span>Download</span>
          </button>
          <AccountBar
            buildSnapshot={buildSnapshot}
            restoreProject={restoreProject}
            setMessage={setMessage}
            current={current}
            setCurrent={setCurrent}
            shared={shared}
            leaveShared={leaveShared}
          />
          <input
            ref={projectInputRef}
            type="file"
            accept=".json,.udna.json"
            className="hidden-input"
            onChange={openProject}
          />
          <input
            ref={dataInputRef}
            type="file"
            accept=".geojson,.json,.gpkg"
            className="hidden-input"
            onChange={chooseFile}
          />
        </div>
      </header>
      <nav className="rail" aria-label="Workspace tools">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={'rail-item' + (panel === t.id ? ' active' : '')}
            aria-pressed={panel === t.id}
            onClick={() => setPanel((p) => (p === t.id ? null : t.id))}
          >
            <Icon name={t.icon} size={20} />
            <span>{t.label}</span>
            {t.count > 0 && <i className="rail-count">{t.count}</i>}
          </button>
        ))}
      </nav>
      {panel && (
        <aside className="panel" aria-labelledby="panel-title">
          <div className="panel-head">
            <h2 id="panel-title">{TOOLS.find((t) => t.id === panel).label}</h2>
            <button className="icon-btn" onClick={() => setPanel(null)} aria-label="Close panel">
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="panel-body">
            <Suspense fallback={<p className="hint">Loading…</p>}>
              {panel === 'layers' && (
                <>
                  <label className="dropzone">
                    <Icon name="upload" size={20} />
                    <span>
                      <b>{busy ? 'Reading file…' : 'Add GeoJSON or GeoPackage'}</b>
                      <small>Files stay in this browser until you save the project.</small>
                    </span>
                    <input type="file" accept=".geojson,.json,.gpkg" onChange={chooseFile} disabled={busy} />
                  </label>
                  <section className="layer-group">
                    <h3>
                      Platform data <span className="count">{platformLayers.length}</span>
                    </h3>
                    {layerList(platformLayers)}
                    {!platformLayers.length && (
                      <p className="empty">Layers you load from the Data panel appear here.</p>
                    )}
                  </section>
                  <section className="layer-group">
                    <h3>
                      Your data <span className="count">{userLayers.length}</span>
                    </h3>
                    {layerList(userLayers)}
                    {!userLayers.length && <p className="empty">No files added yet.</p>}
                  </section>
                  <section className="layer-group">
                    <h3>
                      Analysis outputs <span className="count">{resultLayers.length}</span>
                    </h3>
                    {layerList(resultLayers)}
                    {!resultLayers.length && <p className="empty">Results of an analysis appear here.</p>}
                  </section>
                </>
              )}
              {panel === 'area' &&
                (area ? (
                  <>
                    <div className="area-card">
                      <label htmlFor="area-name-input">Area name</label>
                      <div className="area-name-row">
                        <input
                          id="area-name-input"
                          className="input"
                          value={areaName}
                          placeholder="Name this area"
                          onChange={(e) => setAreaName(e.target.value)}
                          onBlur={() =>
                            setArea((v) =>
                              v
                                ? {
                                    ...v,
                                    feature: {
                                      ...v.feature,
                                      properties: { ...v.feature.properties, name: areaName.trim() || 'Study area' },
                                    },
                                  }
                                : v,
                            )
                          }
                        />
                        <button
                          className="icon-btn"
                          onClick={clearArea}
                          aria-label="Remove study area"
                          title="Remove study area"
                        >
                          <Icon name="close" size={18} />
                        </button>
                      </div>
                      <p className="area-size">
                        <span className="num">{area.areaKm2.toFixed(2)} km²</span> · drag the corners on the map to
                        reshape
                      </p>
                    </div>
                    {go('data')}
                    <button className="btn ghost block" onClick={startArea}>
                      <Icon name="area" size={16} /> Draw a different area
                    </button>
                  </>
                ) : (
                  <>
                    <p className="lead">Choose the boundary you want to study. Sources load data only for this area.</p>
                    <button className="btn primary block" onClick={useKizilayArea}>
                      <Icon name="pin" size={16} /> Start from Kızılay, Ankara
                    </button>
                    <button className="btn secondary block" onClick={startArea}>
                      <Icon name="area" size={16} /> Draw a study area
                    </button>
                    <p className="hint">
                      Rectangle or polygon · up to 25 km² and 20 corners. The boundary is sent to a data provider only
                      when you load its data.
                    </p>
                  </>
                ))}
              {panel === 'data' && (
                <>
                  {area ? (
                    <p className="context-line">
                      <Icon name="area" size={16} />
                      <b>{areaLabel}</b>
                      <span className="num">{area.areaKm2.toFixed(2)} km²</span>
                    </p>
                  ) : (
                    <div className="notice">
                      <p>Sources need a study area.</p>
                      {go('area')}
                    </div>
                  )}
                  <div className="theme-tabs" role="tablist" aria-label="Data themes">
                    {THEMES.map((t) => (
                      <button
                        key={t.id}
                        role="tab"
                        aria-selected={dataCategory === t.id}
                        className={dataCategory === t.id ? 'active' : ''}
                        onClick={() => setDataCategory(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="theme-head">
                    <h3>{theme.question}</h3>
                    <span className="count">{theme.count} sources</span>
                  </div>
                  {dataCategory === 'built' && (
                    <div className="source-list">
                      <DataSourceCard
                        sourceId="microsoft-buildings"
                        title="Building footprints"
                        provider="Microsoft · Global ML"
                        description="Download building outlines for this boundary and use them in Building Density and Coverage."
                        meta="Footprints · area-specific download · attribution included"
                        status={sourceStatusFor('microsoft-buildings', osmBusy)}
                        available
                        action={
                          <button className="btn primary" onClick={loadOsmBuildings}>
                            {osmBusy ? 'Loading footprints…' : 'Add buildings to map'}
                          </button>
                        }
                        disabled={!area || osmBusy}
                      />
                    </div>
                  )}
                  {dataCategory === 'people' && (
                    <div className="source-list">
                      <DataSourceCard
                        sourceId="worldpop-profile"
                        title="Age & population profile"
                        provider="WorldPop · modelled estimate"
                        description="Estimate population totals and age groups within the drawn boundary."
                        meta="2025 · approx. 100 m · model estimate, not a census"
                        status={sourceStatusFor('worldpop-profile', worldPopBusy)}
                        available
                        action={
                          <button className="btn primary" onClick={loadWorldPopProfile}>
                            {worldPopBusy ? 'Loading estimates…' : 'Add population profile'}
                          </button>
                        }
                        disabled={!area || worldPopBusy}
                      />
                      <DataSourceCard
                        sourceId="tuik-neighborhoods"
                        title="Neighborhood population"
                        provider="TÜİK ADNKS 2025 · Ankara"
                        description="Official neighborhood population totals shown with available map boundaries."
                        meta={populationRelease || 'Neighborhood values \xB7 boundary match may be approximate'}
                        status={sourceStatusFor('tuik-neighborhoods', populationBusy)}
                        available
                        action={
                          <button className="btn primary" onClick={loadNeighborhoodPopulation}>
                            {populationBusy ? 'Loading T\xDCİK data…' : 'Add district population layer'}
                          </button>
                        }
                        disabled={!districts.length || populationBusy}
                      >
                        <label className="field-label" htmlFor="catalog-district">
                          District
                        </label>
                        <select
                          id="catalog-district"
                          className="input"
                          value={districtId}
                          onChange={(event) => setDistrictId(event.target.value)}
                          disabled={!districts.length || populationBusy}
                        >
                          {districts.map((item) => (
                            <option key={item.osm_id} value={item.osm_id}>
                              {item.ad}
                            </option>
                          ))}
                        </select>
                        <small className="source-inline-status">{populationStatus}</small>
                      </DataSourceCard>
                      <DataSourceCard
                        sourceId="tuik-ses"
                        title="Socioeconomic level"
                        provider="TÜİK · SES 2023"
                        description="Import the official district table in Analysis and view the reported score or class shares."
                        meta="District context only · CSV import · not neighborhood-level"
                        status={sourceStatusFor('tuik-ses')}
                        available
                        action={
                          <button className="btn secondary" onClick={() => setPanel('analysis')}>
                            Open SES analysis <Icon name="arrowRight" size={14} />
                          </button>
                        }
                      />
                    </div>
                  )}
                  {dataCategory === 'mobility' && (
                    <div className="source-list">
                      <DataSourceCard
                        sourceId="openstreetmap-context"
                        title="Street & local services"
                        provider="OpenStreetMap · Overpass"
                        description="Load mapped roads, paths, parks and nearby schools, clinics, pharmacies and other public places."
                        meta={
                          osmContextBusy
                            ? 'Querying the study area…'
                            : 'OSM coverage varies by place \xB7 up to 5 km\xB2 per request'
                        }
                        status={sourceStatusFor('openstreetmap-context', osmContextBusy)}
                        available
                        action={
                          <button className="btn primary" onClick={loadOsmContext}>
                            {osmContextBusy ? 'Loading map data…' : 'Add streets & places'}
                          </button>
                        }
                        disabled={!area || area.areaKm2 > 5 || osmContextBusy}
                      />
                      <DataSourceCard
                        sourceId="osm-transit"
                        title="Transit stops & routes"
                        provider="OpenStreetMap · Overpass"
                        description="Load mapped transit stops and route geometry for the selected area."
                        meta={
                          transitBusy
                            ? 'Querying the study area…'
                            : 'Mapped OSM data \xB7 no schedules \xB7 up to 5 km\xB2 per request'
                        }
                        status={sourceStatusFor('osm-transit', transitBusy)}
                        available
                        action={
                          <button
                            className="btn primary"
                            onClick={loadTransit}
                            disabled={!area || area.areaKm2 > 5 || transitBusy}
                          >
                            {transitBusy ? 'Loading transit data…' : 'Show stops & routes'}
                          </button>
                        }
                        disabled={!area || area.areaKm2 > 5 || transitBusy}
                      />
                    </div>
                  )}
                  {dataCategory === 'nature' && (
                    <div className="source-list">
                      <DataSourceCard
                        sourceId="copernicus-imperviousness-2024"
                        title="Imperviousness density"
                        provider="Copernicus Land Monitoring · 2024"
                        description="Map the percentage of sealed surfaces in each 10 m pixel across Europe."
                        meta="10 m · 2024 · visual WMS overlay; area statistics are not calculated yet"
                        status={sourceStatusFor('copernicus-imperviousness-2024', copernicusBusy)}
                        available
                        action={
                          <button
                            className="btn primary"
                            onClick={addCopernicusImperviousness}
                            disabled={!area || copernicusBusy}
                          >
                            {copernicusBusy ? 'Checking service…' : 'Show on map'}
                          </button>
                        }
                      />
                      <DataSourceCard
                        sourceId="copernicus-impervious-built-up-2024"
                        title="Impervious built-up"
                        provider="Copernicus Land Monitoring · 2024"
                        description="Show pixels classified as built-up within the sealed-surface footprint."
                        meta="10 m · Europe · binary built-up presence; distinct from building footprints"
                        status={sourceStatusFor('copernicus-impervious-built-up-2024', copernicusBusy)}
                        available
                        action={
                          <button
                            className="btn primary"
                            onClick={addCopernicusBuiltUp}
                            disabled={!area || copernicusBusy}
                          >
                            {copernicusBusy ? 'Checking service…' : 'Show built-up layer'}
                          </button>
                        }
                      />
                      <DataSourceCard
                        sourceId="copernicus-tree-cover"
                        title="Tree cover density"
                        provider="Copernicus Land Monitoring"
                        description="European tree canopy density is available as a separate high-resolution product."
                        meta="10 m · annual product series through 2023 · catalogue link; map connector not added yet"
                        status={sourceStatusFor('copernicus-tree-cover')}
                        action={
                          <a
                            className="btn secondary"
                            href="https://land.copernicus.eu/en/products/high-resolution-layer-forests-and-tree-cover?tab=tree_cover_density"
                            target="_blank"
                            rel="noreferrer"
                          >
                            View Copernicus product <Icon name="external" size={14} />
                          </a>
                        }
                      />
                      <DataSourceCard
                        sourceId="urban-atlas-2021"
                        title="Urban Atlas land use"
                        provider="Copernicus Land Monitoring · 2021"
                        description="Urban and rural land-use classes, including public and private green urban areas, for covered functional urban areas."
                        meta="Vector data · 2021 · Ankara coverage must be confirmed in the product download/viewer"
                        status={sourceStatusFor('urban-atlas-2021')}
                        action={
                          <a
                            className="btn secondary"
                            href="https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2021"
                            target="_blank"
                            rel="noreferrer"
                          >
                            View Urban Atlas <Icon name="external" size={14} />
                          </a>
                        }
                      />
                    </div>
                  )}
                  {dataCategory === 'climate' && (
                    <div className="source-list">
                      <DataSourceCard
                        sourceId="cams-air-quality"
                        title="Air quality model"
                        provider="Open-Meteo · CAMS"
                        description="Show the latest modelled air-quality estimate at the centre of the selected area. No API key needed."
                        meta="European model grid · approx. 11 km · not a physical monitoring station"
                        status={sourceStatusFor('cams-air-quality', airQualityBusy)}
                        available
                        action={
                          <button className="btn primary" onClick={loadModeledAirQuality}>
                            {airQualityBusy ? 'Loading estimate…' : 'Show air quality estimate'}
                          </button>
                        }
                        disabled={!area || airQualityBusy}
                      >
                        {airQualityStatus && <small className="source-inline-status">{airQualityStatus}</small>}
                        {airQualityLayer && <AirQualityReadout layer={airQualityLayer} />}
                      </DataSourceCard>
                      <DataSourceCard
                        sourceId="dem-elevation"
                        title="Elevation & slope"
                        provider="Copernicus DEM GLO-90 · Open-Meteo"
                        description="Load elevation samples for this boundary and switch the map between elevation, slope, aspect and hillshade."
                        meta="Global · 90 m source grid · no API key · sample spacing adapts to area size"
                        status={sourceStatusFor('dem-elevation', elevationBusy)}
                        available
                        action={
                          <button className="btn primary" onClick={loadElevation}>
                            {elevationBusy
                              ? 'Loading elevation…'
                              : demLayer
                                ? 'Refresh terrain analysis'
                                : 'Load DEM & analyse'}
                          </button>
                        }
                        disabled={!area || elevationBusy}
                      >
                        {demLayer && (
                          <div className="dem-summary">
                            <dl className="stat-list">
                              <div>
                                <dt>Elevation range</dt>
                                <dd className="num">
                                  {Math.round(demLayer.demSummary.minElevation)}–
                                  {Math.round(demLayer.demSummary.maxElevation)} m
                                </dd>
                              </div>
                              <div>
                                <dt>Mean elevation</dt>
                                <dd className="num">{Math.round(demLayer.demSummary.meanElevation)} m</dd>
                              </div>
                              <div>
                                <dt>Mean slope</dt>
                                <dd className="num">{demLayer.demSummary.meanSlope.toFixed(1)}°</dd>
                              </div>
                              <div>
                                <dt>Samples · spacing</dt>
                                <dd className="num">
                                  {demLayer.demSummary.sampleCount} · ~{demLayer.demSummary.sampleSpacingMeters} m
                                </dd>
                              </div>
                            </dl>
                            <div className="segmented" role="group" aria-label="Terrain view">
                              {['elevation', 'slope', 'aspect', 'hillshade'].map((v) => (
                                <button
                                  key={v}
                                  className={
                                    (demLayer.style?.demView || demLayer.displayMode || 'elevation') === v
                                      ? 'active'
                                      : ''
                                  }
                                  onClick={() => updateLayerStyle(demLayer.id, { demView: v })}
                                >
                                  {v[0].toUpperCase() + v.slice(1)}
                                </button>
                              ))}
                            </div>
                            <small className="hint">
                              Indicative neighborhood-scale samples, not parcel or engineering data. Open-Meteo +
                              Copernicus attribution required.
                            </small>
                          </div>
                        )}
                      </DataSourceCard>
                    </div>
                  )}
                  {dataCategory === 'planning' && (
                    <div className="source-list">
                      <DataSourceCard
                        sourceId="abb-gathering-places"
                        title="Emergency gathering places"
                        provider="Ankara Metropolitan Municipality"
                        description="Official gathering-area map service for Ankara, subject to service access and reuse terms."
                        meta="Municipal map service · endpoint review needed"
                        status={sourceStatusFor('abb-gathering-places')}
                        action={
                          <button className="btn secondary" disabled>
                            Service connector planned
                          </button>
                        }
                      />
                      <DataSourceCard
                        sourceId="abb-city-services"
                        title="Plans & city services"
                        provider="ABB City Guide · Plan Askı"
                        description="Local planning notices, addresses and public service locations from municipal map services."
                        meta="Access format and reuse terms need checking"
                        status={sourceStatusFor('abb-city-services')}
                        action={
                          <button className="btn secondary" disabled>
                            Service connector planned
                          </button>
                        }
                      />
                    </div>
                  )}
                  {dataCategory === 'energy' && <RenewableEnergyHub area={area} onAddLayer={addOrReplaceLayer} />}
                  <p className="hint with-icon">
                    <Icon name="info" size={16} /> Unavailable data stays marked as unavailable; it is never shown as a
                    zero. Each connected layer keeps its source, date, scale and method.
                  </p>
                </>
              )}
              {panel === 'analysis' && (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="analysis-layer">
                      Building layer
                    </label>
                    <select
                      id="analysis-layer"
                      className="input"
                      value={selected}
                      onChange={(e) => setSelected(e.target.value)}
                      disabled={!analysisLayers.length}
                    >
                      {!analysisLayers.length && <option value="">No building layer yet</option>}
                      {analysisLayers.map((l) => (
                        <option value={l.id} key={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn primary block" onClick={runAnalysis}>
                    <Icon name="analysis" size={16} /> Run Building Density
                  </button>
                  {analysis ? (
                    <>
                      <section className="result-block">
                        <h3>Building density</h3>
                        <dl className="stat-list">
                          <div>
                            <dt>Buildings in area</dt>
                            <dd className="num">
                              {analysis.count == null ? '—' : analysis.count.toLocaleString('en-US')}
                            </dd>
                            <small>{analysis.layerName}</small>
                          </div>
                          <div>
                            <dt>Study area</dt>
                            <dd className="num">{analysis.areaKm2 ? analysis.areaKm2.toFixed(2) + ' km²' : '—'}</dd>
                            <small>{analysis.areaKm2 ? 'Polygon area (spherical)' : 'Draw an area to calculate'}</small>
                          </div>
                          <div className="is-key">
                            <dt>Building density</dt>
                            <dd className="num">
                              {analysis.densityKm2 !== null ? analysis.densityKm2.toFixed(0) + ' /km²' : '—'}
                            </dd>
                            <small>
                              {analysis.densityKm2 !== null
                                ? 'Buildings per square kilometre'
                                : 'Requires a study area'}
                            </small>
                          </div>
                          <div>
                            <dt>Building coverage</dt>
                            <dd className="num">
                              {analysis.coveragePercent !== null && analysis.coveragePercent !== void 0
                                ? analysis.coveragePercent.toFixed(2) + ' %'
                                : '—'}
                            </dd>
                            <small>
                              {analysis.footprintAreaKm2 !== null && analysis.footprintAreaKm2 !== void 0
                                ? `${analysis.footprintAreaKm2.toFixed(3)} km\xB2 footprint area`
                                : analysis.areaKm2
                                  ? 'Requires polygon building footprints'
                                  : 'Draw an area to calculate'}
                            </small>
                          </div>
                        </dl>
                      </section>
                      {analysis.populationProfile && (
                        <section className="result-block">
                          <h3>Population (WorldPop estimate)</h3>
                          <dl className="stat-list">
                            <div>
                              <dt>Estimated population</dt>
                              <dd className="num">
                                {Math.round(analysis.populationProfile.totalPopulation).toLocaleString('en-US')}
                              </dd>
                            </div>
                            <div>
                              <dt>Population density</dt>
                              <dd className="num">
                                {Math.round(analysis.populationProfile.populationDensity).toLocaleString('en-US')} /km²
                              </dd>
                            </div>
                            <div>
                              <dt>Ages 0–19</dt>
                              <dd className="num">{analysis.populationProfile.youthShare.toFixed(1)} %</dd>
                            </div>
                            <div>
                              <dt>Ages 65+</dt>
                              <dd className="num">{analysis.populationProfile.olderShare.toFixed(1)} %</dd>
                            </div>
                          </dl>
                          <p className="hint">
                            Modeled estimate · {analysis.populationProfile.source} · {analysis.populationProfile.year} ·
                            WorldPop · CC BY 4.0
                          </p>
                        </section>
                      )}
                      <AgePyramid profile={analysis.populationProfile} />
                      <div className="button-row">
                        <button className="btn secondary" onClick={exportFootprints}>
                          <Icon name="download" size={16} /> Footprints GeoJSON
                        </button>
                        <button className="btn secondary" onClick={exportSummary}>
                          <Icon name="download" size={16} /> Summary CSV
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="empty-state">
                      <p>
                        Load building footprints from <b>Data → Built form</b>, or add your own building file under
                        Layers, then run the analysis.
                      </p>
                      {go('data')}
                    </div>
                  )}
                  <p className="hint">
                    Method: building count ÷ study area, plus clipped footprint area ÷ study area. Overlapping
                    footprints may be counted twice; buildings are features with a <code>building</code> attribute.
                    Results are approximate.
                  </p>
                  <OpportunityStudio
                    area={area}
                    layers={layers}
                    onAddLayer={addOrReplaceLayer}
                    onImportData={() => dataInputRef.current?.click()}
                  />
                </>
              )}
              {panel === 'catalog' && <DataCatalog />}
              {panel === 'compare' &&
                (comparison.length > 0 ? (
                  <>
                    <UrbanProfileChart items={comparison} />
                    <div className="button-row">
                      <button className="btn secondary" onClick={startArea}>
                        <Icon name="plus" size={16} /> Add another area
                      </button>
                      <button className="btn ghost" onClick={() => setComparison([])}>
                        Clear comparison
                      </button>
                    </div>
                    <p className="hint">Spoke lengths compare the saved areas; values keep their original units.</p>
                  </>
                ) : (
                  <div className="empty-state">
                    <p>
                      Every area you analyse is added here as a six-axis signature, so you can compare neighbourhoods
                      side by side.
                    </p>
                    <ol className="steps">
                      <li>Choose and name a study area</li>
                      <li>Load its building footprints</li>
                      <li>Run Building Density</li>
                    </ol>
                    {go(area ? 'data' : 'area')}
                  </div>
                ))}
            </Suspense>
          </div>
        </aside>
      )}
      <section className="stage" aria-label="Map">
        {shared && (
          <div className="share-banner" role="status">
            <b>Read-only share</b>
            <span>{shared.name} · changes are not saved. Use “Save a copy” to keep it in your account.</span>
          </div>
        )}
        <div className="mapwrap">
          <div ref={mapRef} className="map" />
          {message && (
            <div className="mapnotice" role="status">
              {message}
            </div>
          )}
          {areaMode && (
            <div
              className="drawhint"
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="drawcopy">
                <b>Draw your study area</b>
                <small>
                  {drawShape === 'rectangle'
                    ? 'Hold and drag to size a rectangle'
                    : 'Click at least 3 boundary corners'}
                </small>
                <div className="segmented" role="group" aria-label="Shape">
                  <button
                    className={drawShape === 'rectangle' ? 'active' : ''}
                    onClick={() => changeDrawShape('rectangle')}
                  >
                    <Icon name="rect" size={14} /> Rectangle
                  </button>
                  <button
                    className={drawShape === 'polygon' ? 'active' : ''}
                    onClick={() => changeDrawShape('polygon')}
                  >
                    <Icon name="polygon" size={14} /> Polygon
                  </button>
                </div>
                <span className="drawvertices">
                  {drawShape === 'rectangle'
                    ? drawCount
                      ? 'Drag to resize \xB7 release to finish'
                      : 'Click, hold & drag'
                    : drawCount + ' corners \xB7 3–20 corners'}
                </span>
                <div
                  className={'drawmeasure ' + (drawAreaKm2 > MAX_STUDY_AREA_KM2 ? 'over-limit' : '')}
                  aria-live="polite"
                >
                  <span className="measure-kicker">Current area</span>
                  <strong className="num">
                    {drawCount < 3 ? '—' : drawAreaKm2.toFixed(2)} km²
                    <small>{drawCount >= 3 ? ' \xB7 ' + (drawAreaKm2 * 100).toFixed(0) + ' ha' : ''}</small>
                  </strong>
                  <div className="measure-track">
                    <i style={{ width: Math.min(100, (drawAreaKm2 / MAX_STUDY_AREA_KM2) * 100) + '%' }} />
                  </div>
                  <span className="measure-limit">
                    {drawAreaKm2 > MAX_STUDY_AREA_KM2
                      ? 'Over 25 km\xB2 limit \xB7 reduce the boundary'
                      : drawCount < 3
                        ? 'Area appears after 3 corners'
                        : (MAX_STUDY_AREA_KM2 - drawAreaKm2).toFixed(2) + ' km\xB2 left \xB7 25 km\xB2 limit'}
                  </span>
                </div>
              </div>
              <div className="drawactions">
                {drawShape === 'polygon' && (
                  <button className="btn ghost" onClick={undoAreaPoint} disabled={drawCount === 0}>
                    <Icon name="undo" size={14} /> Undo point
                  </button>
                )}
                <button className="btn ghost" onClick={cancelArea}>
                  Cancel
                </button>
                {drawShape === 'polygon' && (
                  <button
                    className="btn primary"
                    disabled={drawCount < 3 || drawAreaKm2 > MAX_STUDY_AREA_KM2}
                    onClick={finishArea}
                  >
                    <Icon name="check" size={14} /> Finish area
                  </button>
                )}
              </div>
            </div>
          )}
          {(visibleLayers.length > 0 || area) && (
            <div className="legend">
              <b>Legend</b>
              <span>
                <i className="legendbase" />
                Basemap · OpenFreeMap, OpenStreetMap
              </span>
              {visibleLayers.map((layer) => (
                <span key={layer.id}>
                  <i
                    className={
                      layer.theme === 'dem-grid'
                        ? 'legenddem legenddem-' + demView(layer)
                        : layer.remoteLayer
                          ? 'legendcopernicus'
                          : undefined
                    }
                    style={
                      !layer.remoteLayer && layer.theme !== 'dem-grid' ? { background: layerColor(layer) } : void 0
                    }
                  />
                  {layer.theme === 'dem-grid'
                    ? demView(layer)[0].toUpperCase() + demView(layer).slice(1) + ' \xB7 Copernicus GLO-90'
                    : layer.name}
                </span>
              ))}
              {area && (
                <span>
                  <i className="legendarea" />
                  Study area
                </span>
              )}
            </div>
          )}
        </div>
        <footer className="statusbar" aria-label="Map status">
          <span className="scale" title="Map scale">
            <span className="scalebar" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="num">
              {scaleMeters >= 1000 ? (scaleMeters / 1000).toFixed(1) + ' km' : Math.round(scaleMeters) + ' m'}
            </span>
          </span>
          {area ? (
            <button className="status-area" onClick={() => setPanel('area')}>
              <b>{areaLabel}</b>
              <span className="num">{area.areaKm2.toFixed(2)} km²</span>
            </button>
          ) : (
            <button className="status-area is-empty" onClick={() => setPanel('area')}>
              No study area
            </button>
          )}
          <span className="status-item">
            <span className="num">{visibleLayers.length}</span> visible{' '}
            {visibleLayers.length === 1 ? 'layer' : 'layers'}
          </span>
          {loadedSources.length > 0 && (
            <span className="status-item status-sources" title={loadedSources.join(' · ')}>
              {loadedSources.join(' · ')}
            </span>
          )}
        </footer>
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<App />);
