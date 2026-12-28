import React, { useMemo, useState } from 'react';

const DEFAULT_COLORS = ['#0b5394', '#74d680', '#2f9e44', '#f59f00', '#e03131'];

const FRAPPE_NAMED_COLORS = {
  'light-blue': '#7cd6fd',
  blue: '#1b72b5',
  'dark-blue': '#0b5394',
  green: '#29cd42',
  'light-green': '#74d680',
  red: '#ff5858',
  orange: '#ffa00a',
  purple: '#743ee2',
  yellow: '#feef72',
  pink: '#ff85c0',
  grey: '#b8c2cc',
};

function resolveColor(raw, idx, fallbackColors) {
  const c = String(raw || '').trim();
  if (!c) return DEFAULT_COLORS[idx % DEFAULT_COLORS.length];
  if (FRAPPE_NAMED_COLORS[c.toLowerCase()]) return FRAPPE_NAMED_COLORS[c.toLowerCase()];
  if (fallbackColors[idx] && FRAPPE_NAMED_COLORS[String(fallbackColors[idx]).toLowerCase()]) {
    return FRAPPE_NAMED_COLORS[String(fallbackColors[idx]).toLowerCase()];
  }
  return c;
}

function getSym(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c || c === 'INR') return '₹ ';
  if (c === 'USD') return '$ ';
  if (c === 'EUR') return '€ ';
  if (c === 'GBP') return '£ ';
  if (c === 'JPY' || c === 'CNY') return '¥ ';
  return `${c} `;
}

function formatAxisNum(val, currencyCode = '') {
  const n = Number(val) || 0;
  const sym = getSym(currencyCode);
  return `${sym}${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function formatTooltipNum(val, currencyCode = '') {
  const n = Number(val) || 0;
  const sym = getSym(currencyCode);
  return `${sym}${n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function ReportChartView({ chartData, currency = 'INR' }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const normalized = useMemo(() => {
    const labels = chartData?.data?.labels || [];
    const datasets = chartData?.data?.datasets || [];
    const colors = Array.isArray(chartData?.colors) ? chartData.colors : [];
    if (!Array.isArray(labels) || labels.length === 0 || datasets.length === 0) {
      return null;
    }

    const mappedDatasets = datasets.map((ds, i) => ({
      name: ds.name || `Series ${i + 1}`,
      values: labels.map((_, lIdx) => Number(ds.values?.[lIdx]) || 0),
      color: resolveColor(ds.color || colors[i], i, colors),
    }));

    let minVal = 0;
    let maxVal = 0;
    mappedDatasets.forEach((ds) => {
      ds.values.forEach((v) => {
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      });
    });

    const allZero = minVal === 0 && maxVal === 0;
    let upper;
    let lower;
    let totalSpan;
    let niceStep;
    let stepCount;
    const ticks = [];

    if (allZero) {
      upper = 1;
      lower = 0;
      totalSpan = 1;
      niceStep = 1;
      stepCount = 1;
      ticks.push(1, 0);
    } else {
      const rawStepBase = Math.max(Math.abs(minVal), Math.abs(maxVal), 1) / (minVal < 0 ? 2 : 5);
      const mag = Math.pow(10, Math.floor(Math.log10(rawStepBase)));
      const norm = rawStepBase / mag;
      const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
      niceStep = niceNorm * mag || 1;
      upper =
        maxVal > 0 ? Math.ceil(maxVal / niceStep) * niceStep : minVal < 0 ? 0 : niceStep * 5;
      lower = minVal < 0 ? -Math.ceil(Math.abs(minVal) / niceStep) * niceStep : 0;

      totalSpan = upper - lower || niceStep;
      stepCount = Math.max(1, Math.round(totalSpan / niceStep));
      for (let i = 0; i <= stepCount; i += 1) {
        ticks.push(upper - i * niceStep);
      }
    }

    return {
      labels,
      chartType: String(chartData?.type || 'bar').toLowerCase(),
      datasets: mappedDatasets,
      upper,
      lower,
      span: totalSpan,
      ticks,
    };
  }, [chartData]);

  if (!normalized) return null;

  const { labels, chartType, datasets, upper, span, ticks } = normalized;
  const isLineChart = chartType === 'line';
  const vbW = 720;
  const vbH = 240;
  const padL = 72;
  const padR = 24;
  const padT = 16;
  const padB = 34;
  const plotW = vbW - padL - padR;
  const plotH = vbH - padT - padB;

  const yFor = (val) => padT + ((upper - val) / span) * plotH;
  const zeroY = yFor(0);
  const groupW = plotW / Math.max(labels.length, 1);
  const barGap = 4;
  const maxBarW = 28;
  const nSeries = datasets.length;
  const barW = Math.min(maxBarW, Math.max(10, (groupW * 0.42) / Math.max(nSeries, 1)));
  const totalBarsW = nSeries * barW + (nSeries - 1) * barGap;

  const pickHoverIndexFromEvent = (e, allowToggle = false) => {
    const svgEl = e.currentTarget;
    if (!svgEl || labels.length === 0) return;
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((e.clientX - rect.left) / rect.width) * vbW;
    if (relX < padL || relX > vbW - padR) {
      if (allowToggle) setHoverIdx(null);
      return;
    }
    const idx = Math.min(labels.length - 1, Math.max(0, Math.floor((relX - padL) / groupW)));
    setHoverIdx((cur) => (allowToggle && cur === idx ? null : idx));
  };

  const hoverCenterXPct =
    hoverIdx !== null ? ((padL + groupW * (hoverIdx + 0.5)) / vbW) * 100 : 50;
  const placeTooltipLeft = hoverCenterXPct > 62;

  return (
    <div className="qrp-chart-card">
      <div className="qrp-chart-svg-wrap" onMouseLeave={() => setHoverIdx(null)}>
        <svg
          viewBox={`0 0 ${vbW} ${vbH}`}
          className="qrp-chart-svg"
          role="img"
          aria-label="Financial Statement Chart"
          onMouseMove={(e) => pickHoverIndexFromEvent(e, false)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'touch') pickHoverIndexFromEvent(e, false);
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') pickHoverIndexFromEvent(e, true);
          }}
        >
          {ticks.map((tVal, tIdx) => {
            const y = yFor(tVal);
            return (
              <g key={tIdx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={vbW - padR}
                  y2={y}
                  stroke={Math.abs(tVal) < 1e-6 ? '#cbd5e1' : '#e9ecef'}
                  strokeWidth={1}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748b"
                >
                  {formatAxisNum(tVal, currency)}
                </text>
              </g>
            );
          })}

          {isLineChart && labels.length > 1 && datasets.map((ds, dIdx) => {
            const pts = labels
              .map((_, lIdx) => {
                const cx = padL + groupW * (lIdx + 0.5);
                const cy = yFor(ds.values[lIdx] || 0);
                return `${cx},${cy}`;
              })
              .join(' ');
            return (
              <polyline
                key={`line-${ds.name}-${dIdx}`}
                fill="none"
                stroke={ds.color}
                strokeWidth={2}
                points={pts}
              />
            );
          })}

          {labels.map((lbl, lIdx) => {
            const centerX = padL + groupW * (lIdx + 0.5);
            const startX = centerX - totalBarsW / 2;
            const isHovered = hoverIdx === lIdx;
            return (
              <g
                key={lbl + lIdx}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={padL + groupW * lIdx}
                  y={padT}
                  width={groupW}
                  height={plotH}
                  fill={isHovered && !isLineChart ? 'rgba(148, 163, 184, 0.14)' : 'transparent'}
                />
                {isHovered && isLineChart && (
                  <line
                    x1={centerX}
                    y1={padT}
                    x2={centerX}
                    y2={padT + plotH}
                    stroke="#cbd5e1"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                )}
                {isLineChart
                  ? (isHovered || labels.length > 1) &&
                    datasets.map((ds, dIdx) => {
                      const val = ds.values[lIdx] || 0;
                      const cy = yFor(val);
                      return (
                        <circle
                          key={`${ds.name}-${dIdx}`}
                          cx={centerX}
                          cy={cy}
                          r={isHovered ? 4.5 : 3.2}
                          fill={ds.color}
                          stroke="#ffffff"
                          strokeWidth={1}
                        />
                      );
                    })
                  : datasets.map((ds, dIdx) => {
                      const val = ds.values[lIdx] || 0;
                      const bx = startX + dIdx * (barW + barGap);
                      const valY = yFor(val);
                      const topY = Math.min(valY, zeroY);
                      const bh = Math.max(Math.abs(zeroY - valY), val === 0 ? 0 : 2);
                      return (
                        <rect
                          key={ds.name + dIdx}
                          x={bx}
                          y={topY}
                          width={barW}
                          height={bh}
                          rx={3}
                          fill={ds.color}
                        />
                      );
                    })}
                <text
                  x={centerX}
                  y={vbH - 12}
                  textAnchor="middle"
                  fontSize="11.5"
                  fill="#475569"
                >
                  {lbl}
                </text>
              </g>
            );
          })}
        </svg>

        {hoverIdx !== null && labels[hoverIdx] !== undefined && (
          <div
            className="qrp-chart-tooltip"
            style={
              placeTooltipLeft
                ? { right: `${Math.min(62, Math.max(4, 100 - hoverCenterXPct + 2))}%` }
                : { left: `${Math.min(58, Math.max(8, hoverCenterXPct + 2.5))}%` }
            }
          >
            <div className="qrp-chart-tooltip-title">{labels[hoverIdx]}</div>
            {datasets.map((ds, idx) => (
              <div key={ds.name + idx} className="qrp-chart-tooltip-row">
                <span className="qrp-chart-tooltip-name">
                  <span className="qrp-legend-dot" style={{ background: ds.color }} />
                  <span>{ds.name}</span>
                </span>
                <strong>{formatTooltipNum(ds.values[hoverIdx], currency)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="qrp-chart-legend">
        {datasets.map((ds, idx) => (
          <span key={ds.name + idx} className="qrp-legend-item">
            <span className="qrp-legend-dot" style={{ background: ds.color }} />
            <span>{ds.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
