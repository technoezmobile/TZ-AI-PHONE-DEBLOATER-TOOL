import { useEffect, useMemo, useRef, useState } from 'react';

export type TrendMetric = {
  key: string;
  label: string;
  values: number[];
  summary: string;
  delta?: number;
  higherIsBetter?: boolean;
  format?: (n: number) => string;
};

export interface CellColumnTrendProps {
  metrics: TrendMetric[];
  labels: string[];
  ticks?: string[];
  title?: string;
  caption?: string;
  rows?: number;
  className?: string;
}

function niceMax(max: number) {
  if (!(max > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]) {
    if (m * p >= max) return m * p;
  }
  return 10 * p;
}

function fillCells(values: number[], top: number, rows: number) {
  return values.map((v) =>
    v <= 0 ? 0 : Math.min(rows, Math.max(1, Math.round((v / top) * rows)))
  );
}

/**
 * Stacked brick ledger chart cloned directly from TZ Automation Studio's CellColumnTrend.
 * Styled purely with CSS tokens in app-motion.css for Liquid Teal Dark/Light parity.
 */
export function CellColumnTrend({
  metrics,
  labels,
  ticks = [],
  title = 'Safety & Audit Ledger',
  caption = 'Tap or hover a column to inspect package metrics.',
  rows = 10,
  className = '',
}: CellColumnTrendProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);
  const [k, setK] = useState(0);
  const [active, setActive] = useState(-1);

  const m = metrics[Math.min(k, metrics.length - 1)];
  const n = m ? m.values.length : 0;
  const fmt = m?.format || ((v: number) => Math.round(v).toLocaleString('en-US'));
  const top = useMemo(() => niceMax(Math.max(0, ...(m ? m.values : [0]))), [m]);
  const lv = useMemo(() => (m ? fillCells(m.values, top, rows) : []), [m, top, rows]);

  useEffect(() => {
    setSeen(true);
  }, [k]);

  if (!m) return null;

  const activeVal = active >= 0 && active < n ? m.values[active] : m.values[n - 1];
  const activeLabel = active >= 0 && active < labels.length ? labels[active] : labels[labels.length - 1];
  const tipPct = active >= 0 ? ((active + 0.5) / n) * 100 : 88;
  const tipAlign = tipPct < 18 ? 'cct-tip-left' : tipPct > 82 ? 'cct-tip-right' : '';

  return (
    <div ref={rootRef} className={`cct-root glass-mold ${active >= 0 ? 'cct-hot' : ''} ${className}`}>
      <div className="cct-head">
        <div>
          <div className="cct-title">{title}</div>
          <div className="cct-cap">{caption}</div>
        </div>
        <div className="cct-badge">14 checks</div>
      </div>

      <div className="cct-chart">
        <div className="cct-y" style={{ height: 196 }}>
          <span style={{ top: '0%' }}>{top >= 1000 ? `${(top / 1000).toFixed(0)}k` : top}</span>
          <span style={{ top: '50%' }}>{top >= 1000 ? `${(top / 2000).toFixed(0)}k` : Math.round(top / 2)}</span>
          <span style={{ top: '100%' }}>0</span>
        </div>

        <div
          className="cct-plot"
          style={{ height: 196 }}
          onMouseLeave={() => setActive(-1)}
        >
          <div className="cct-grid" style={{ top: '0%' }} />
          <div className="cct-grid" style={{ top: '50%' }} />
          <div className="cct-grid" style={{ top: '100%' }} />

          {m.values.map((_, ci) => {
            const filled = lv[ci] || 0;
            const isAct = active === ci;
            return (
              <div
                key={`${m.key}-${ci}`}
                className={`cct-col ${isAct ? 'cct-act' : ''}`}
                onMouseEnter={() => setActive(ci)}
                onClick={() => setActive(ci === active ? -1 : ci)}
              >
                {Array.from({ length: rows }).map((__, ri) => {
                  const isOn = ri < filled;
                  const isCap = ri === filled - 1 && filled > 0;
                  return (
                    <span
                      key={ri}
                      className={`cct-cell ${isOn ? 'cct-on' : ''} ${isCap ? 'cct-cap1' : ''}`}
                      style={
                        seen
                          ? {
                              transitionDelay: `${ci * 10 + ri * 8}ms`,
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            );
          })}

          {active >= 0 && (
            <>
              <div className="cct-line" style={{ left: `${tipPct}%` }} />
              <div
                className={`cct-tip ${tipAlign}`}
                style={{ left: `${tipPct}%`, top: `${Math.max(12, 100 - ((lv[active] || 1) / rows) * 100)}%` }}
              >
                <div className="cct-tip-d">{activeLabel}</div>
                <div className="cct-tip-v">
                  <i />
                  <span>{fmt(activeVal)}</span>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="cct-x">
          {ticks.map((t, i) => {
            const pct = ticks.length > 1 ? (i / (ticks.length - 1)) * 84 + 8 : 50;
            return (
              <span key={t} style={{ left: `${pct}%` }}>
                {t}
              </span>
            );
          })}
        </div>
      </div>

      <div
        className="cct-tabs"
        role="tablist"
        aria-label="Ledger metrics"
        style={{ ['--n' as any]: metrics.length, ['--k' as any]: k }}
      >
        <span className="cct-ind" aria-hidden="true" />
        {metrics.map((metric, idx) => (
          <button
            key={metric.key}
            type="button"
            role="tab"
            className="cct-tab"
            aria-selected={k === idx}
            onClick={() => {
              setK(idx);
              setActive(-1);
            }}
          >
            <div className="cct-tl">{metric.label}</div>
            <div className="cct-tv">{metric.summary}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

export default CellColumnTrend;
