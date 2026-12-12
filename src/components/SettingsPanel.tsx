import React, { useState } from 'react';
import { Cpu, Eye, Layers, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { ProviderRuntimeConfig } from '../shared/types';
import { NEURAL_CLUSTERS } from '../neural/topology';

interface SettingsPanelProps {
  config: ProviderRuntimeConfig | null;
  reducedMotion: boolean;
  autoRotate: boolean;
  renderMode: '3d' | '2d';
  webglSupported: boolean;
  onToggleReducedMotion: () => void;
  onToggleAutoRotate: () => void;
  onSetRenderMode: (mode: '3d' | '2d') => void;
  onUpdateModelConfig: (
    provider: 'gemini' | 'openai_compatible',
    model: string
  ) => Promise<void>;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  config,
  reducedMotion,
  autoRotate,
  renderMode,
  webglSupported,
  onToggleReducedMotion,
  onToggleAutoRotate,
  onSetRenderMode,
  onUpdateModelConfig,
}) => {
  const [selectedProvider, setSelectedProvider] = useState<
    'gemini' | 'openai_compatible'
  >(config?.provider || 'gemini');
  const [selectedModel, setSelectedModel] = useState(
    config?.model || 'gemini-3.5-flash-lite'
  );
  const [saving, setSaving] = useState(false);

  const activeProviderMeta = config?.availableProviders.find(
    (p) => p.id === selectedProvider
  );

  const handleSaveProvider = async () => {
    setSaving(true);
    try {
      await onUpdateModelConfig(selectedProvider, selectedModel);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-white">
          Platform Settings & Runtime Configuration
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Configure server-side LLM model routing, 3D neural engine preferences, and accessibility controls. API credentials remain strictly server-side in environment variables.
        </p>
      </div>

      {/* LLM Runtime Configuration */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-5">
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3.5">
          <Cpu className="h-4 w-4 text-violet-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-white">
            Server-Side LLM Provider & Model
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="provider-select"
              className="block text-xs font-medium text-slate-300"
            >
              Active Provider
            </label>
            <select
              id="provider-select"
              value={selectedProvider}
              onChange={(e) => {
                const next = e.target.value as 'gemini' | 'openai_compatible';
                setSelectedProvider(next);
                const meta = config?.availableProviders.find(
                  (p) => p.id === next
                );
                if (meta) setSelectedModel(meta.defaultModel);
              }}
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#05060A] px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
            >
              {(config?.availableProviders || []).map((p) => (
                <option key={p.id} value={p.id} disabled={!p.configured}>
                  {p.label} {p.configured ? '(Configured)' : '(Not set in env)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="model-select"
              className="block text-xs font-medium text-slate-300"
            >
              Model Identifier
            </label>
            <select
              id="model-select"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#05060A] px-3 py-2 font-mono text-xs text-white focus:border-violet-400 focus:outline-none"
            >
              {(activeProviderMeta?.suggestedModels || [selectedModel]).map(
                (m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                )
              )}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span>
              Gemini uses Google AI Studio server-side credentials by default. OpenAI-compatible env vars are optional.
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveProvider()}
            className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? 'Applying...' : 'Apply Runtime Config'}
          </button>
        </div>
      </section>

      {/* Neural Engine Visualization & Accessibility */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-5">
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3.5">
          <Eye className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-white">
            3D Neural Engine & Accessibility
          </h2>
        </div>

        <div className="mt-4 divide-y divide-white/[0.06]">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Layers className="h-3.5 w-3.5 text-violet-400" />
                <span>Visualization Renderer</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Choose between the real-time Three.js WebGL 3D neural network and the interactive 2D SVG neural map fallback.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#05060A] p-1 shrink-0">
              <button
                type="button"
                disabled={!webglSupported}
                onClick={() => onSetRenderMode('3d')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  renderMode === '3d' && webglSupported
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white disabled:opacity-40'
                }`}
              >
                3D WebGL
              </button>
              <button
                type="button"
                onClick={() => onSetRenderMode('2d')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  renderMode === '2d' || !webglSupported
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                2D Fallback
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>Reduced Motion Mode</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Calms continuous particle breathing, core rotation, and camera glide animations while preserving full interactivity.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reducedMotion}
              onClick={onToggleReducedMotion}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                reducedMotion
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-white/12 bg-[#05060A] text-slate-300 hover:bg-white/[0.06]'
              }`}
            >
              {reducedMotion ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <RefreshCw className="h-3.5 w-3.5 text-cyan-300" />
                <span>Idle Camera Auto-Rotation</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Gently orbits the 3D digital brain on GPU devices when idle. Automatically pauses when you drag or focus a node.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoRotate}
              onClick={onToggleAutoRotate}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                autoRotate
                  ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                  : 'border-white/12 bg-[#05060A] text-slate-300 hover:bg-white/[0.06]'
              }`}
            >
              {autoRotate ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </div>
      </section>

      {/* Four-Agent LangGraph Architecture Reference */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-5">
        <h2 className="font-display text-sm font-semibold text-white">
          Verified Four-Agent LangGraph Topology
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          All four specialised agents communicate through the central LangGraph Orchestration Hub (state controller, not a 5th AI agent).
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NEURAL_CLUSTERS.map((cluster, idx) => (
            <div
              key={cluster.id}
              className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: cluster.accentHex }}
                />
                <span className="font-mono text-[10px] text-slate-500">
                  AGENT 0{idx + 1}
                </span>
              </div>
              <div className="mt-1 font-display text-xs font-semibold text-white">
                {cluster.label}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                {cluster.role}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
