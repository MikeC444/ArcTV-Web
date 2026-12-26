/** The icons of the featured card's buttons on Home: rounded, with the same line for all of them. */
const line = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const PlayIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4.6v14.8c0 1 1.1 1.6 2 1.1l12-7.4c.8-.5.8-1.7 0-2.2L9 3.5c-.9-.5-2 .1-2 1.1z" />
  </svg>
);
export const InfoIcon = () => (
  <svg {...line}>
    <circle cx="12" cy="12" r="9.2" />
    <path d="M12 11v5.4M12 7.6v.01" />
  </svg>
);
export const TrailerIcon = () => (
  <svg {...line}>
    <rect x="2.8" y="4.6" width="18.4" height="14.8" rx="3.6" />
    <path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor" />
  </svg>
);
export const AddIcon = () => (
  <svg {...line}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const AddedIcon = () => (
  <svg {...line}>
    <path d="M5 12.6l4.6 4.6L19 7.4" />
  </svg>
);
