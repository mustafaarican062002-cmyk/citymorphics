import React from 'react';

// One stroke icon set for the workspace: 24-unit grid, 1.75 stroke, round joins.
const paths = {
  layers: (
    <>
      <path d="M12 3 3 8l9 5 9-5-9-5Z" />
      <path d="m3 13 9 5 9-5" />
      <path d="m3 17.5 9 5 9-5" />
    </>
  ),
  area: (
    <>
      <path d="M5 6.5 13 4l6 5.5-2 8.5-10 1.5-2-13Z" />
      <circle cx="5" cy="6.5" r="1.4" />
      <circle cx="13" cy="4" r="1.4" />
      <circle cx="19" cy="9.5" r="1.4" />
      <circle cx="17" cy="18" r="1.4" />
      <circle cx="7" cy="19.5" r="1.4" />
    </>
  ),
  data: (
    <>
      <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" />
      <path d="M4.5 5.5v6.3c0 1.6 3.4 2.9 7.5 2.9s7.5-1.3 7.5-2.9V5.5" />
      <path d="M4.5 11.8v6.4c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-6.4" />
    </>
  ),
  analysis: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16.5V11" />
      <path d="M12 16.5V6" />
      <path d="M17 16.5v-3.5" />
    </>
  ),
  compare: (
    <>
      <path d="M12 3.5 20 9l-3 10H7L4 9l8-5.5Z" />
      <path d="m12 8 4 3-1.5 4.5h-5L8 11l4-3Z" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V4" />
      <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
      <path d="M4.5 15v3.5c0 .8.7 1.5 1.5 1.5h12c.8 0 1.5-.7 1.5-1.5V15" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4.5 15v3.5c0 .8.7 1.5 1.5 1.5h12c.8 0 1.5-.7 1.5-1.5V15" />
    </>
  ),
  folder: (
    <>
      <path d="M3.5 7.5c0-1.1.9-2 2-2h4l2 2.2h7c1.1 0 2 .9 2 2v7.8c0 1.1-.9 2-2 2h-13c-1.1 0-2-.9-2-2v-10Z" />
    </>
  ),
  catalog: (
    <>
      <path d="M4.5 4.5h5.5a2 2 0 0 1 2 2v13a1.6 1.6 0 0 0-1.6-1.6H4.5z" />
      <path d="M19.5 4.5H14a2 2 0 0 0-2 2v13a1.6 1.6 0 0 1 1.6-1.6h5.9z" />
    </>
  ),
  projects: (
    <>
      <rect x="7.5" y="3.5" width="13" height="13" rx="2" />
      <path d="M16.5 20.5h-11c-1.1 0-2-.9-2-2v-11" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4 4l16 16" />
      <path d="M9.9 6c.7-.3 1.4-.5 2.1-.5 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.6" />
      <path d="M6.3 7.6A16.4 16.4 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1.1" />
      <path d="M10 10a2.8 2.8 0 0 0 4 4" />
    </>
  ),
  external: (
    <>
      <path d="M14 4.5h5.5V10" />
      <path d="m19.5 4.5-8 8" />
      <path d="M17 13.5v4.5c0 .8-.7 1.5-1.5 1.5H6c-.8 0-1.5-.7-1.5-1.5V8.5C4.5 7.7 5.2 7 6 7h4.5" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  sliders: (
    <>
      <path d="M5 7h9" />
      <path d="M18 7h1" />
      <circle cx="16" cy="7" r="2" />
      <path d="M5 17h2" />
      <path d="M11 17h8" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
  pin: (
    <>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  rect: <rect x="4.5" y="6" width="15" height="12" rx="1" />,
  polygon: <path d="M6 5.5 18 7l1.5 9.5L9 19 4.5 12 6 5.5Z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  undo: (
    <>
      <path d="M9 14 4.5 9.5 9 5" />
      <path d="M4.5 9.5h9.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  panel: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15" />
    </>
  ),
};

export function Icon({ name, size = 18, className = '' }) {
  return (
    <svg
      className={'icon ' + className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
