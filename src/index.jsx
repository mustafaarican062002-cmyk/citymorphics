import React from 'react';
import { createRoot } from 'react-dom/client';

// "/" is the landing page; the workspace lives at /app and share links at /p/<token>.
// Account links from older emails point at /#/verify/… and /#/reset/…, so hash routes go to the workspace.
// The loaders stay separate functions: a ternary of two import() calls let the minifier merge them into one
// preload call carrying only the workspace's dependencies, so "/" loaded the workspace and missed its CSS.
const pages = { landing: () => import('./Landing.jsx'), app: () => import('./main.jsx') };
const { pathname, hash } = location;
if (pathname === '/' && hash.startsWith('#/')) location.replace('/app' + hash);
else
  pages[pathname === '/' ? 'landing' : 'app']().then(({ default: Page }) =>
    createRoot(document.getElementById('root')).render(<Page />),
  );
