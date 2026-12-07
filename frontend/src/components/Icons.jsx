// Inline icons: always render, with no icon font to load.
const base = {
  width: '1em',
  height: '1em',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

export const Plus = (props) => (
  <svg {...base} {...props}><path d="M12 5v14M5 12h14" /></svg>
);
export const ArrowUp = (props) => (
  <svg {...base} {...props}><path d="M12 19V5M5 12l7-7 7 7" /></svg>
);
export const Paperclip = (props) => (
  <svg {...base} {...props}><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.9-8.9a3.7 3.7 0 015.2 5.2l-8.9 8.9a1.8 1.8 0 01-2.6-2.6l8.2-8.2" /></svg>
);
export const Copy = (props) => (
  <svg {...base} {...props}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 012-2h10" /></svg>
);
export const Check = (props) => (
  <svg {...base} {...props}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
