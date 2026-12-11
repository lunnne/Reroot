import type { ReactElement } from 'react';
import type { DestinationId } from './nav';

// Local SVG icons (no external assets). One dot/path motif: nodes joined by a line.
const paths: Record<DestinationId | 'data' | 'brand', ReactElement> = {
  today: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </>
  ),
  story: (
    <>
      <circle cx="6" cy="6" r="2" />
      <circle cx="18" cy="12" r="2" />
      <circle cx="8" cy="18" r="2" />
      <path d="M8 6c6 0 6 6 8 6M16 12c-4 0-4 6-6 6" />
    </>
  ),
  explore: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  grow: <path d="M12 21V9M12 13c0-4-3-6-6-6 0 4 2 6 6 6zM12 11c0-3 2-5 6-5 0 3-2 5-6 5z" />,
  apply: (
    <>
      <path d="M5 4h10l4 4v12H5z" />
      <path d="M14 4v5h5M8 13h8M8 17h5" />
    </>
  ),
  data: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  brand: (
    <>
      <circle cx="6" cy="7" r="2" />
      <circle cx="18" cy="12" r="2" />
      <circle cx="7" cy="18" r="2" />
      <path d="M8 7c6 0 6 5 8 5M16 12c-5 0-5 6-7 6" />
    </>
  ),
};
export function Icon({ name }: { name: DestinationId | 'data' | 'brand' }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  );
}
