// Route: "/" is the landing page; the workspace lives at /app and share links at /p/<token>.
// Account links from older emails point at /#/verify/… and /#/reset/…, so hash routes go to the workspace.
const { pathname, hash } = location;
if (pathname === '/' && hash.startsWith('#/')) location.replace('/app' + hash);
else if (pathname === '/') import('./Landing.jsx');
else import('./main.jsx');
