import { useId } from 'react';

export interface SparklineProps {
  values: number[];
  color?: string;
  label?: string;
  height?: number;
  className?: string;
}

/** Cloned directly from TZ Automation Studio Sparkline.tsx — zero external deps. */
export function Sparkline({
  values,
  color = '#2dd4bf',
  label,
  height = 28,
  className = '',
}: SparklineProps) {
  const safeId = useId().replace(/:/g, '');
  if (!values || values.length < 2) return null;

  const clean = values.map((v) => (Number.isFinite(v) ? v : 0));
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min;
  const w = 100;
  const h = 32;
  const padY = 4;
  const innerH = h - padY * 2;

  const points = clean.map((v, i) => {
    const x = (i / (clean.length - 1)) * w;
    const norm = span > 0 ? (v - min) / span : 0.5;
    return [x, h - padY - norm * innerH] as const;
  });

  const linePath = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;
  const last = points[points.length - 1]!;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={{ width: '100%', height: `${height}px`, display: 'block' }}
    >
      <defs>
        <linearGradient id={`spk-${safeId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.34" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#spk-${safeId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r="2" fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default Sparkline;
