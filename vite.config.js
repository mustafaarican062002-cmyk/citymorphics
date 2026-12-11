import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // MapLibre (~800 kB) changes far less often than the app: its own file stays cached across deploys.
    chunkSizeWarningLimit: 1200, // geopackage (~1.1 MB) is lazy-loaded for .gpkg files only
    rollupOptions: {
      output: {
        // Rollup's CommonJS helpers otherwise land in the MapLibre chunk, and React (so the landing page) then
        // imports all of MapLibre. Pin them to the React chunk.
        manualChunks(id) {
          if (id.includes('/node_modules/maplibre-gl/')) return 'maplibre';
          if (/\/node_modules\/(react|react-dom|scheduler)\/|commonjsHelpers/.test(id)) return 'react';
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8797', changeOrigin: false },
      '/microsoft-data': {
        target: 'https://bfppub.blob.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/microsoft-data/, ''),
      },
      '/microsoft-data-legacy': {
        target: 'https://minedbuildings.z5.web.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/microsoft-data-legacy/, ''),
      },
      '/microsoft-data-bfppub-z5': {
        target: 'https://bfppub.z5.web.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/microsoft-data-bfppub-z5/, ''),
      },
      '/microsoft-data-archive': {
        target: 'https://minedbuildings.blob.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/microsoft-data-archive/, ''),
      },
      '/neighborhood-data': {
        target: 'https://raw.githubusercontent.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/neighborhood-data/, '/topografya/veri/yayin/mahalle'),
      },
      '/worldpop': {
        target: 'https://api.worldpop.org/v3',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/worldpop/, ''),
      },
      // Anchored: a plain '/overpass' prefix would also catch /overpass-kumi and the other fallbacks.
      '^/overpass$': {
        target: 'https://maps.vk.com',
        changeOrigin: true,
        secure: true,
        headers: { 'User-Agent': 'CityMorphics/2.0 (open-source urban-planning prototype)' },
        rewrite: () => '/osm/tools/overpass/api/interpreter',
      },
      '/overpass-alt': {
        target: 'https://overpass-api.de',
        changeOrigin: true,
        secure: true,
        headers: { 'User-Agent': 'CityMorphics/2.0 (open-source urban-planning prototype)' },
        rewrite: () => '/api/interpreter',
      },
      '/overpass-kumi': {
        target: 'https://overpass.kumi.systems',
        changeOrigin: true,
        secure: true,
        headers: { 'User-Agent': 'CityMorphics/2.0 (open-source urban-planning prototype)' },
        rewrite: () => '/api/interpreter',
      },
      '/overpass-coffee': {
        target: 'https://overpass.private.coffee',
        changeOrigin: true,
        secure: true,
        headers: { 'User-Agent': 'CityMorphics/2.0 (open-source urban-planning prototype)' },
        rewrite: () => '/api/interpreter',
      },
      '/openaq': {
        target: 'https://api.openaq.org',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/openaq/, '/v3'),
      },
      '/copernicus-imperviousness': {
        target: 'https://geoserver.geoville.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/copernicus-imperviousness/, '/geoserver/nvlcc_2024/wms'),
      },
    },
  },
});
