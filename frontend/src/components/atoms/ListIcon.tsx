import type { ReactNode } from "react";
import { normalizeIcon } from "../../constants/listAppearance";
const shapes: Record<string, ReactNode> = {
  orbit: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4v16" />
    </>
  ),
  grid: (
    <>
      {[7, 17].flatMap((x) =>
        [7, 17].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" />),
      )}
    </>
  ),
  stack: (
    <>
      <rect x="4" y="4" width="16" height="5" rx="1.5" />
      <rect x="4" y="15" width="16" height="5" rx="1.5" />
    </>
  ),
  diamond: (
    <>
      <path d="m12 2 10 10-10 10L2 12Z" />
      <path d="m12 7 5 5-5 5-5-5Z" />
    </>
  ),
  flower: (
    <>
      {[0, 60, 120, 180, 240, 300].map((r) => (
        <ellipse
          key={r}
          cx="12"
          cy="6.5"
          rx="2.7"
          ry="4"
          transform={`rotate(${r} 12 12)`}
        />
      ))}
    </>
  ),
  spark: (
    <>
      <path d="M12 2c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10Z" />
    </>
  ),
  waves: (
    <>
      <path d="M3 7q4-4 9 0t9 0M3 12q4-4 9 0t9 0M3 17q4-4 9 0t9 0" />
    </>
  ),
  rings: (
    <>
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
    </>
  ),
  offset: (
    <>
      <circle cx="12" cy="6.5" r="3.5" />
      <circle cx="6.5" cy="16" r="3.5" />
      <circle cx="17.5" cy="16" r="3.5" />
    </>
  ),
  hexagon: (
    <>
      <path d="m12 2 9 5v10l-9 5-9-5V7Z" />
      <path d="m12 7 4.5 2.5v5L12 17l-4.5-2.5v-5Z" />
    </>
  ),
  asterisk: (
    <>
      <path d="M12 2v20M2 12h20M5 5l14 14M5 19 19 5" />
    </>
  ),
  spline: (
    <g transform="rotate(45 12 12)">
      <rect x="5" y="5" width="5.5" height="5.5" rx="0.5" />
      <rect x="13.5" y="5" width="5.5" height="5.5" rx="0.5" />
      <rect x="5" y="13.5" width="5.5" height="5.5" rx="0.5" />
      <rect x="13.5" y="13.5" width="5.5" height="5.5" rx="0.5" />
    </g>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  prism: (
    <>
      <path d="m12 2 9 5v10l-9 5-9-5V7Z" />
      <path d="m3 7 9 5 9-5M12 12v10" />
    </>
  ),
  split: (
    <>
      <path d="M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11Z" />
    </>
  ),
  facets: <path d="M3 4.5h18L12 21Z" />,
  bud: <path d="M3 17a9 9 0 0 1 18 0Z" />,
  lightning: <path d="M13.5 2 4 14h7l-.5 8L20 10h-7l.5-8Z" />,
  triangle: <path d="m12 3 9 16.5H3Z" />,
  columns: (
    <>
      {[3, 10, 17].map((x) => (
        <rect key={x} x={x} y="4" width="4" height="16" rx="0.7" />
      ))}
    </>
  ),
  leaf: <path d="m5 4 14 8-14 8 5-8Z" />,
  smartphone: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="1" />
      <rect x="8" y="8" width="8" height="8" rx="0.5" />
    </>
  ),
  laptop: (
    <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z" transform="rotate(45 12 12)" />
  ),
  cog: <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />,
};
export function ListIcon({
  icon,
  color,
  size = 17,
}: {
  icon: string;
  color?: string;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color, flexShrink: 0 }}
    >
      {shapes[normalizeIcon(icon)] || shapes.orbit}
    </svg>
  );
}
