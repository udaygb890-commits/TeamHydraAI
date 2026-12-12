import React, { useMemo } from 'react';
import { Layers, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { AgentId, CandidateRecord, ExecutionEvent } from '../../shared/types';
import {
  AgentRuntimeTelemetry,
  buildNeuralTopology,
  DocumentNodeLayout,
  NEURAL_CLUSTERS,
} from '../../neural/topology';
import { SelectedNeuralTarget } from './NeuralBrainCanvas';

interface NeuralBrainFallback2DProps {
  candidates: CandidateRecord[];
  events: ExecutionEvent[];
  agentStates: Record<AgentId, AgentRuntimeTelemetry>;
  documentLayouts: DocumentNodeLayout[];
  selectedTarget: SelectedNeuralTarget;
  onSelectTarget: (target: SelectedNeuralTarget) => void;
  onInspectTarget: (target: SelectedNeuralTarget) => void;
  reducedMotion: boolean;
  isFullscreen: boolean;
  webglSupported: boolean;
  onToggleReducedMotion: () => void;
  onToggleFullscreen: () => void;
  onSwitchTo3D: () => void;
}

// Project 3D world coordinates cleanly onto 1000x640 SVG viewport
function to2D(pos: [number, number, number]): [number, number] {
  const x = 500 + pos[0] * 28.5 + pos[2] * 4.5;
  const y = 320 - pos[1] * 31.5 + pos[2] * 4.2;
  return [x, y];
}

export const NeuralBrainFallback2D: React.FC<NeuralBrainFallback2DProps> = ({
  agentStates,
  documentLayouts,
  selectedTarget,
  onSelectTarget,
  onInspectTarget,
  reducedMotion,
  isFullscreen,
  webglSupported,
  onToggleReducedMotion,
  onToggleFullscreen,
  onSwitchTo3D,
}) => {
  const topology = useMemo(() => buildNeuralTopology(202604), []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05060A]">
      {/* Toolbar */}
      <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#080A12]/92 p-1.5 shadow-xl">
        <span className="px-2 font-mono text-[10px] text-slate-400">
          2D Neural Map
        </span>

        <button
          type="button"
          onClick={onToggleReducedMotion}
          aria-pressed={reducedMotion}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
            reducedMotion
              ? 'bg-amber-500/20 text-amber-200'
              : 'text-slate-400 hover:bg-white/[0.08] hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{reducedMotion ? 'Calm' : 'Motion'}</span>
        </button>

        {webglSupported && (
          <button
            type="button"
            onClick={onSwitchTo3D}
            className="inline-flex items-center gap-1 rounded-md bg-violet-600/80 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-violet-500"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>3D WebGL</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className="inline-flex items-center rounded-md px-2 py-1.5 text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      <svg
        viewBox="0 0 1000 640"
        className="h-full w-full"
        role="img"
        aria-label="2D Multi-Agent Neural Architecture Map"
      >
        <defs>
          <radialGradient id="hubGlow2D" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#05060A" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Subtle ambient hub glow */}
        <circle cx="500" cy="320" r="145" fill="url(#hubGlow2D)" />

        {/* Fine branching neural filaments */}
        <g opacity="0.36">
          {topology.filaments.map((f, idx) => {
            const [x1, y1] = to2D(f.start);
            const [x2, y2] = to2D(f.end);
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={f.colorHex}
                strokeWidth={f.clusterId === 'bridge' ? 0.9 : 0.6}
                strokeOpacity={f.opacity}
              />
            );
          })}
        </g>

        {/* Decorative neural particles */}
        <g>
          {topology.particles.map((p) => {
            const [x, y] = to2D(p.position);
            return (
              <circle
                key={p.id}
                cx={x}
                cy={y}
                r={p.baseRadius * 16}
                fill={p.colorHex}
                fillOpacity={0.62}
              />
            );
          })}
        </g>

        {/* Live Document-to-Agent Synaptic Tethers */}
        <g>
          {documentLayouts.map((doc) => {
            const [x1, y1] = to2D(doc.position);
            const [x2, y2] = to2D(doc.anchorPosition);
            return (
              <line
                key={`tether_${doc.candidateId}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={doc.colorHex}
                strokeWidth={1.35}
                strokeDasharray="4 4"
                strokeOpacity={0.75}
              />
            );
          })}
        </g>

        {/* Central Orchestration Hub */}
        <g
          className="cursor-pointer"
          onClick={() => onSelectTarget({ kind: 'hub' })}
          onDoubleClick={() => onInspectTarget({ kind: 'hub' })}
        >
          <circle
            cx="500"
            cy="320"
            r="34"
            fill="#0A0D16"
            stroke={
              selectedTarget?.kind === 'hub' ? '#FFFFFF' : '#94A3B8'
            }
            strokeWidth={selectedTarget?.kind === 'hub' ? 2.4 : 1.5}
          />
          <circle
            cx="500"
            cy="320"
            r="22"
            fill="none"
            stroke="#38BDF8"
            strokeOpacity="0.45"
            strokeDasharray="5 4"
          />
          <text
            x="500"
            y="316"
            textAnchor="middle"
            fill="#F8FAFC"
            fontSize="10"
            fontWeight="600"
          >
            HUB
          </text>
          <text
            x="500"
            y="330"
            textAnchor="middle"
            fill="#94A3B8"
            fontSize="8.5"
          >
            Controller
          </text>
        </g>

        {/* 4 Specialised Agent Cores */}
        {NEURAL_CLUSTERS.map((cluster) => {
          const [cx, cy] = to2D(cluster.center);
          const st = agentStates[cluster.id];
          const isSelected =
            selectedTarget?.kind === 'agent' &&
            selectedTarget.agentId === cluster.id;
          const strokeColor =
            st.state === 'failed'
              ? '#F43F5E'
              : st.state === 'completed'
                ? '#34D399'
                : cluster.accentHex;

          return (
            <g
              key={cluster.id}
              className="cursor-pointer"
              onClick={() =>
                onSelectTarget({ kind: 'agent', agentId: cluster.id })
              }
              onDoubleClick={() =>
                onInspectTarget({ kind: 'agent', agentId: cluster.id })
              }
            >
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 42 : 36}
                fill="#080A12"
                fillOpacity="0.92"
                stroke={strokeColor}
                strokeWidth={
                  isSelected || st.state === 'processing' ? 2.6 : 1.6
                }
              />
              <circle
                cx={cx}
                cy={cy}
                r="14"
                fill={cluster.colorHex}
                fillOpacity={st.state === 'processing' ? 0.95 : 0.72}
              />
              <text
                x={cx}
                y={cy - 44}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="11.5"
                fontWeight="600"
              >
                {cluster.label}
              </text>
              <text
                x={cx}
                y={cy + 52}
                textAnchor="middle"
                fill={strokeColor}
                fontSize="9.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                {st.state.toUpperCase()} · {st.completedCount} done
              </text>
            </g>
          );
        })}

        {/* 1-to-1 Identifiable Document Nodes */}
        {documentLayouts.map((doc) => {
          const [dx, dy] = to2D(doc.position);
          const isSelected =
            selectedTarget?.kind === 'document' &&
            selectedTarget.candidateId === doc.candidateId;
          return (
            <g
              key={doc.candidateId}
              className="cursor-pointer"
              onClick={() =>
                onSelectTarget({ kind: 'document', candidateId: doc.candidateId })
              }
              onDoubleClick={() =>
                onInspectTarget({ kind: 'document', candidateId: doc.candidateId })
              }
            >
              <polygon
                points={`${dx},${dy - 11} ${dx + 9},${dy} ${dx},${dy + 11} ${dx - 9},${dy}`}
                fill={doc.colorHex}
                stroke={
                  isSelected
                    ? '#FFFFFF'
                    : doc.selectedForReview
                      ? '#FBBF24'
                      : '#05060A'
                }
                strokeWidth={isSelected ? 2.2 : 1.4}
              />
              <text
                x={dx}
                y={dy + 22}
                textAnchor="middle"
                fill="#CBD5E1"
                fontSize="9"
                fontFamily="IBM Plex Mono, monospace"
              >
                {doc.shortLabel.slice(0, 14)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
