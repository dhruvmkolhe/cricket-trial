import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair } from 'lucide-react';
import { DELIVERY_PRESETS } from '../game/physics';
import type { PitchDeliveryMarker } from '../game/types';

interface PitchMapOverlayProps {
  history: PitchDeliveryMarker[];
}

const SVG_W = 132;
const SVG_H = 166;
const PITCH_X0 = 14;
const PITCH_W = 104;
const PITCH_Y0 = 8;
const PITCH_H = 150;

const Z_MIN = -3.0;
const Z_MAX = 10.6;
const X_MIN = -1.525;
const X_MAX = 1.525;

function worldXToSvg(x: number): number {
  const t = (x - X_MIN) / (X_MAX - X_MIN);
  return PITCH_X0 + Math.max(0.04, Math.min(0.96, t)) * PITCH_W;
}

function worldZToSvg(z: number): number {
  const t = (z - Z_MIN) / (Z_MAX - Z_MIN);
  return PITCH_Y0 + Math.max(0.03, Math.min(0.97, t)) * PITCH_H;
}

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

function diamondPoints(cx: number, cy: number, r: number): string {
  return `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`;
}

export const PitchMapOverlay: React.FC<PitchMapOverlayProps> = ({ history }) => {
  const [expandedDesktop, setExpandedDesktop] = useState(true);
  const [expandedMobile, setExpandedMobile] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const latest = history.length > 0 ? history[history.length - 1] : null;
  const inspected =
    (selectedId !== null ? history.find((m) => m.id === selectedId) : null) ?? latest;

  const poppingY = worldZToSvg(8.84);
  const stumpsY = worldZToSvg(10.06);
  const shortLineY = worldZToSvg(1.8);
  const goodLineY = worldZToSvg(5.4);
  const fullLineY = worldZToSvg(8.0);

  const renderPanelContent = () => (
    <div className="p-2.5 pt-2 space-y-2">
      <div className="relative rounded-md overflow-hidden border border-white/15 bg-[#194a28]">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-[140px] h-[176px] block"
          role="img"
          aria-label={`Pitch delivery map showing ${history.length} previous deliveries`}
          data-testid="pitch-map-svg"
        >
          {/* Outfield border */}
          <rect x="0" y="0" width={SVG_W} height={SVG_H} fill="#164626" />

          {/* Rolled clay pitch */}
          <rect
            x={PITCH_X0}
            y={PITCH_Y0}
            width={PITCH_W}
            height={PITCH_H}
            rx="2"
            fill="#c2a577"
          />

          {/* Subtle length zones */}
          <line
            x1={PITCH_X0}
            y1={shortLineY}
            x2={PITCH_X0 + PITCH_W}
            y2={shortLineY}
            stroke="rgba(15, 23, 42, 0.22)"
            strokeWidth="0.8"
            strokeDasharray="3 2"
          />
          <line
            x1={PITCH_X0}
            y1={goodLineY}
            x2={PITCH_X0 + PITCH_W}
            y2={goodLineY}
            stroke="rgba(15, 23, 42, 0.22)"
            strokeWidth="0.8"
            strokeDasharray="3 2"
          />
          <line
            x1={PITCH_X0}
            y1={fullLineY}
            x2={PITCH_X0 + PITCH_W}
            y2={fullLineY}
            stroke="rgba(15, 23, 42, 0.22)"
            strokeWidth="0.8"
            strokeDasharray="3 2"
          />

          {/* Zone micro labels */}
          <text x={PITCH_X0 + 3} y={shortLineY - 4} fontSize="6.5" fill="rgba(15,23,42,0.58)" fontWeight="700">
            SHORT
          </text>
          <text x={PITCH_X0 + 3} y={goodLineY - 4} fontSize="6.5" fill="rgba(15,23,42,0.58)" fontWeight="700">
            GOOD
          </text>
          <text x={PITCH_X0 + 3} y={fullLineY - 4} fontSize="6.5" fill="rgba(15,23,42,0.58)" fontWeight="700">
            FULL
          </text>

          {/* Off / Leg channel lines aligned with outer stumps */}
          <line
            x1={worldXToSvg(-0.114)}
            y1={PITCH_Y0}
            x2={worldXToSvg(-0.114)}
            y2={stumpsY}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.7"
          />
          <line
            x1={worldXToSvg(0.114)}
            y1={PITCH_Y0}
            x2={worldXToSvg(0.114)}
            y2={stumpsY}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.7"
          />

          {/* Side labels */}
          <text x={PITCH_X0 + 3} y={PITCH_Y0 + 9} fontSize="6.5" fill="rgba(15,23,42,0.55)" fontWeight="700">
            LEG
          </text>
          <text
            x={PITCH_X0 + PITCH_W - 3}
            y={PITCH_Y0 + 9}
            fontSize="6.5"
            fill="rgba(15,23,42,0.55)"
            fontWeight="700"
            textAnchor="end"
          >
            OFF
          </text>

          {/* Popping, bowling & return creases */}
          <line
            x1={PITCH_X0}
            y1={poppingY}
            x2={PITCH_X0 + PITCH_W}
            y2={poppingY}
            stroke="#f8fafc"
            strokeWidth="1.4"
          />
          <line
            x1={PITCH_X0 + 10}
            y1={stumpsY}
            x2={PITCH_X0 + PITCH_W - 10}
            y2={stumpsY}
            stroke="#f8fafc"
            strokeWidth="1.1"
          />
          <line
            x1={PITCH_X0 + 10}
            y1={poppingY}
            x2={PITCH_X0 + 10}
            y2={PITCH_Y0 + PITCH_H}
            stroke="#f8fafc"
            strokeWidth="1"
          />
          <line
            x1={PITCH_X0 + PITCH_W - 10}
            y1={poppingY}
            x2={PITCH_X0 + PITCH_W - 10}
            y2={PITCH_Y0 + PITCH_H}
            stroke="#f8fafc"
            strokeWidth="1"
          />

          {/* 3 Batter Stumps */}
          {[-0.114, 0, 0.114].map((sx) => (
            <circle
              key={sx}
              cx={worldXToSvg(sx)}
              cy={stumpsY}
              r="1.9"
              fill="#fef3c7"
              stroke="#78350f"
              strokeWidth="0.7"
            />
          ))}

          {/* Delivery Markers */}
          {history.map((m, idx) => {
            const cx = worldXToSvg(m.pitchX);
            const cy = worldZToSvg(m.pitchZ);
            const isLatest = idx === history.length - 1;
            const isSelected = inspected?.id === m.id;

            return (
              <g
                key={m.id}
                className="cursor-pointer"
                onMouseEnter={() => setSelectedId(m.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(m.id);
                }}
              >
                {(isLatest || isSelected) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r="8"
                    fill="none"
                    stroke={isSelected ? '#fbbf24' : '#ffffff'}
                    strokeWidth="1.2"
                    strokeOpacity="0.9"
                  />
                )}

                {m.category === 'six' && (
                  <polygon
                    points={starPoints(cx, cy, 6.2, 2.8)}
                    fill="#f59e0b"
                    stroke="#451a03"
                    strokeWidth="0.9"
                  />
                )}

                {m.category === 'four' && (
                  <rect
                    x={cx - 4.2}
                    y={cy - 4.2}
                    width="8.4"
                    height="8.4"
                    rx="1.2"
                    fill="#38bdf8"
                    stroke="#0c4a6e"
                    strokeWidth="1.1"
                  />
                )}

                {m.category === 'runs' && (
                  <polygon
                    points={diamondPoints(cx, cy, 5)}
                    fill="#34d399"
                    stroke="#064e3b"
                    strokeWidth="1"
                  />
                )}

                {m.category === 'dot' && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r="4"
                    fill="#f1f5f9"
                    stroke="#0f172a"
                    strokeWidth="1.1"
                  />
                )}

                {m.category === 'wide' && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r="4.2"
                    fill="rgba(15, 23, 42, 0.45)"
                    stroke="#e2e8f0"
                    strokeWidth="1.5"
                  />
                )}

                {m.category === 'wicket' && (
                  <g stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round">
                    <line x1={cx - 4} y1={cy - 4} x2={cx + 4} y2={cy + 4} />
                    <line x1={cx + 4} y1={cy - 4} x2={cx - 4} y2={cy + 4} />
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Inspected / Latest Ball Summary */}
      <div className="text-[10px] font-mono-tabular text-slate-200 leading-tight min-h-[14px]">
        {inspected ? (
          <span className="truncate block">
            #{inspected.id} · {DELIVERY_PRESETS[inspected.deliveryType].label} ·{' '}
            <strong className="text-amber-300">
              {inspected.label === '0' ? 'Dot' : inspected.label === 'W' ? 'Wicket' : inspected.label}
            </strong>
          </span>
        ) : (
          <span className="text-slate-400">Awaiting deliveries…</span>
        )}
      </div>

      {/* Compact Shape Legend */}
      <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/10 text-[9px] text-slate-300 font-medium">
        <span className="inline-flex items-center gap-0.5">
          <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
            <circle cx="5" cy="5" r="3.8" fill="#f1f5f9" />
          </svg>
          0
        </span>
        <span className="inline-flex items-center gap-0.5">
          <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
            <polygon points="5,1 9,5 5,9 1,5" fill="#34d399" />
          </svg>
          1-3
        </span>
        <span className="inline-flex items-center gap-0.5">
          <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
            <rect x="1.5" y="1.5" width="7" height="7" rx="1" fill="#38bdf8" />
          </svg>
          4
        </span>
        <span className="inline-flex items-center gap-0.5">
          <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden="true">
            <polygon points={starPoints(6, 6, 5.2, 2.3)} fill="#f59e0b" />
          </svg>
          6
        </span>
        <span className="inline-flex items-center gap-0.5">
          <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2,2 L8,8 M8,2 L2,8" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
          </svg>
          W
        </span>
      </div>
    </div>
  );

  return (
    <div className="pointer-events-auto self-end flex flex-col items-end" data-testid="pitch-map-overlay">
      {/* Desktop: expanded by default with collapse toggle */}
      <div className="hidden sm:block bg-[#0a1912]/90 border border-white/15 rounded-lg shadow-lg overflow-hidden w-[162px]">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            setExpandedDesktop((v) => !v);
          }}
          aria-expanded={expandedDesktop}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-white border-b border-white/10 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-amber-400" />
            <span>Pitch Map</span>
          </span>
          <span className="flex items-center gap-1 font-mono-tabular text-[10px] text-slate-400">
            {history.length}
            {expandedDesktop ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </span>
        </button>
        {expandedDesktop && renderPanelContent()}
      </div>

      {/* Mobile: compact button by default, expands overlay cleanly on tap */}
      <div className="sm:hidden flex flex-col items-end">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            setExpandedMobile((v) => !v);
          }}
          aria-expanded={expandedMobile}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0a1912]/90 border border-white/15 text-[11px] font-semibold text-slate-200 cursor-pointer"
        >
          <Crosshair className="w-3 h-3 text-amber-400" />
          <span>Pitch Map ({history.length})</span>
        </button>
        {expandedMobile && (
          <div className="mt-1.5 bg-[#0a1912]/95 border border-white/15 rounded-lg shadow-xl overflow-hidden w-[162px]">
            {renderPanelContent()}
          </div>
        )}
      </div>
    </div>
  );
};
