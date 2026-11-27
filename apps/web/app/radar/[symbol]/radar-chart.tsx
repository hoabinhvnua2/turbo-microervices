'use client';

import { SCORE_GROUPS, GROUP_LABELS, type ScoreGroup } from './helpers';

export interface RadarScores {
  technical: number;
  derivatives: number;
  onchain: number;
  narrative: number;
  fundamental: number;
}

interface Props {
  scores: RadarScores;
}

const SIZE = 260;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = 90;
const LABEL_R = R + 30;
const N = SCORE_GROUPS.length;

function polarToXY(angleDeg: number, r: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) };
}

// Pentagon starting at top (-90°), each axis 72° apart
const ANGLES = SCORE_GROUPS.map((_, i) => -90 + (360 / N) * i);

const GRID_LEVELS = [0.25, 0.5, 0.75, 1.0];

function gridPath(level: number): string {
  const pts = ANGLES.map((a) => polarToXY(a, R * level));
  return (
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ') + 'Z'
  );
}

export function RadarChart({ scores }: Props) {
  const dataPoints = SCORE_GROUPS.map((key, i) => {
    const val = Math.max(0, Math.min(100, scores[key as ScoreGroup] ?? 50));
    return polarToXY(ANGLES[i], R * (val / 100));
  });

  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      aria-label="Sub-score radar chart"
      role="img"
    >
      {/* Grid web */}
      {GRID_LEVELS.map((level) => (
        <path key={level} d={gridPath(level)} fill="none" stroke="#1e2535" strokeWidth={1} />
      ))}

      {/* Axis lines */}
      {ANGLES.map((a, i) => {
        const ep = polarToXY(a, R);
        return (
          <line
            key={i}
            x1={CX}
            y1={CY}
            x2={ep.x.toFixed(2)}
            y2={ep.y.toFixed(2)}
            stroke="#1e2535"
            strokeWidth={1}
          />
        );
      })}

      {/* Data fill polygon */}
      <polygon
        points={polygonPoints}
        fill="#00F0FF18"
        stroke="#00F0FF"
        strokeWidth={2}
        strokeLinejoin="round"
      />

      {/* Data dots */}
      {dataPoints.map((p, i) => (
        <circle key={i} cx={p.x.toFixed(2)} cy={p.y.toFixed(2)} r={4} fill="#00F0FF" />
      ))}

      {/* Axis labels + values */}
      {SCORE_GROUPS.map((key, i) => {
        const lp = polarToXY(ANGLES[i], LABEL_R);
        const val = Math.max(0, Math.min(100, scores[key as ScoreGroup] ?? 50));
        return (
          <g key={key}>
            <text
              x={lp.x.toFixed(2)}
              y={(lp.y - 4).toFixed(2)}
              textAnchor="middle"
              fill="#6b7280"
              fontSize={10}
            >
              {GROUP_LABELS[key as ScoreGroup]}
            </text>
            <text
              x={lp.x.toFixed(2)}
              y={(lp.y + 10).toFixed(2)}
              textAnchor="middle"
              fill="#00F0FF"
              fontSize={11}
              fontWeight="bold"
            >
              {val.toFixed(0)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
