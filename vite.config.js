import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8797', changeOrigin: false },
      '/microsoft-data': {
        target: 'https://bfppub.blob.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/microsoft-data/, ''),
      },
      '/microsoft-data-legacy': {
        target: 'https://minedbuildings.z5.web.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/microsoft-data-legacy/, ''),
      },
      '/microsoft-data-bfppub-z5': {
        target: 'https://bfppub.z5.web.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/microsoft-data-bfppub-z5/, ''),
      },
      '/microsoft-data-archive': {
        target: 'https://minedbuildings.blob.core.windows.net',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/microsoft-data-archive/, ''),
      },
      '/neighborhood-data': {
        target: 'https://raw.githubusercontent.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/neighborhood-data/, '/topografya/veri/yayin/mahalle'),
      },
      '/worldpop': {
        target: 'https://api.worldpop.org/v3',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/worldpop/, ''),
      },
      '/overpass': {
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
      '/openaq': {
        target: 'https://api.openaq.org',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/openaq/, '/v3'),
      },
      '/copernicus-imperviousness': {
        target: 'https://geoserver.geoville.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/copernicus-imperviousness/, '/geoserver/nvlcc_2024/wms'),
      },
      '/open-meteo-air': {
        target: 'https://air-quality-api.open-meteo.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/open-meteo-air/, '/v1/air-quality'),
      },
    },
  },
});
