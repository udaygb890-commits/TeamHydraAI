import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  FlaskConical,
  Play,
  RotateCw,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AGENT_LABELS,
  AgentId,
  CandidateRecord,
  ExecutionEvent,
  JobDescriptionSpec,
  MAX_BATCH_RESUMES,
  ProviderRuntimeConfig,
} from '../shared/types';
import {
  CLUSTER_MAP,
  computeAgentStates,
  computeDocumentNodeLayouts,
  NEURAL_CLUSTERS,
} from '../neural/topology';
import {
  CameraFocusRequest,
  NeuralBrainCanvas,
  SelectedNeuralTarget,
} from './neural/NeuralBrainCanvas';
import { NeuralBrainFallback2D } from './neural/NeuralBrainFallback2D';

interface MissionControlViewProps {
  jobDescription: JobDescriptionSpec;
  candidates: CandidateRecord[];
  config: ProviderRuntimeConfig | null;
  events: ExecutionEvent[];
  isRunning: boolean;
  sseConnected: boolean;
  elapsedMs: number;
  reducedMotion: boolean;
  autoRotate: boolean;
  renderMode: '3d' | '2d';
  webglSupported: boolean;
  onToggleReducedMotion: () => void;
  onToggleAutoRotate: () => void;
  onSetRenderMode: (mode: '3d' | '2d') => void;
  onWebglUnavailable: () => void;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onLoadFictionalSuite: () => Promise<void>;
  onStartAnalysis: () => Promise<void>;
  onRetryCandidate: (id: string) => Promise<void>;
  onDeleteCandidate: (id: string) => Promise<void>;
  onOpenJobRequirements: () => void;
  onOpenCandidateExplorer: (candidateId: string) => void;
  onOpenSettings: () => void;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

export const MissionControlView: React.FC<MissionControlViewProps> = ({
  jobDescription,
  candidates,
  config,
  events,
  isRunning,
  sseConnected,
  elapsedMs,
  reducedMotion,
  autoRotate,
  renderMode,
  webglSupported,
  onToggleReducedMotion,
  onToggleAutoRotate,
  onSetRenderMode,
  onWebglUnavailable,
  onUploadFiles,
  onLoadFictionalSuite,
  onStartAnalysis,
  onRetryCandidate,
  onDeleteCandidate,
  onOpenJobRequirements,
  onOpenCandidateExplorer,
  onOpenSettings,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState<'inspector' | 'timeline'>('timeline');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingSuite, setLoadingSuite] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [selectedTarget, setSelectedTarget] = useState<SelectedNeuralTarget>(null);
  const [cameraFocusRequest, setCameraFocusRequest] =
    useState<CameraFocusRequest | null>(null);

  const agentStates = useMemo(
    () => computeAgentStates(candidates, events, isRunning),
    [candidates, events, isRunning]
  );

  const documentLayouts = useMemo(
    () => computeDocumentNodeLayouts(candidates),
    [candidates]
  );

  const completedCount = candidates.filter((c) => c.status === 'completed').length;
  const failedCount = candidates.filter((c) => c.status === 'failed').length;
  const activeAgentCount = Object.values(agentStates).filter(
    (a) => a.state === 'processing'
  ).length;
  const reportsCount = candidates.filter((c) => Boolean(c.report)).length;
  const mandatoryCount = jobDescription.requirements.filter(
    (r) => r.priority === 'mandatory'
  ).length;
  const preferredCount = jobDescription.requirements.filter(
    (r) => r.priority === 'preferred'
  ).length;

  const progressPct =
    candidates.length > 0
      ? Math.round(((completedCount + failedCount) / candidates.length) * 100)
      : 0;

  const latestModelEvent = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i].type === 'model_call') return events[i];
    }
    return null;
  }, [events]);

  const latestFailureEvent = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i].type === 'failure' || events[i].status === 'failed') {
        return events[i];
      }
    }
    return null;
  }, [events]);

  const handleSelectTarget = (target: SelectedNeuralTarget) => {
    setSelectedTarget(target);
    if (target) {
      setRightTab('inspector');
      setRightOpen(true);
    }
  };

  const handleInspectTarget = (target: SelectedNeuralTarget) => {
    if (!target) return;
    setSelectedTarget(target);
    if (target.kind === 'document') {
      onOpenCandidateExplorer(target.candidateId);
      return;
    }
    setRightTab('inspector');
    setRightOpen(true);
  };

  const focusNodeIn3D = (target: SelectedNeuralTarget) => {
    setSelectedTarget(target);
    setCameraFocusRequest({ target, nonce: Date.now() });
  };

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await onUploadFiles(files);
    } finally {
      setUploading(false);
    }
  };

  const handleToggleFullscreen = () => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.()
        .then(() => setIsFullscreen(true))
        .catch(() => setIsFullscreen(false));
    } else {
      document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => setIsFullscreen(false));
    }
  };

  const selectedCandidate =
    selectedTarget?.kind === 'document'
      ? candidates.find((c) => c.id === selectedTarget.candidateId) || null
      : null;

  const selectedAgent: AgentId | null =
    selectedTarget?.kind === 'agent' ? selectedTarget.agentId : null;

  const systemStatus = isRunning
    ? 'Processing'
    : failedCount > 0
      ? 'Attention'
      : sseConnected
        ? 'Nominal'
        : 'Reconnecting';

  return (
    <div
      ref={stageContainerRef}
      className="relative h-[calc(100vh-54px)] min-h-[600px] w-full overflow-hidden bg-[#05060A]"
    >
      {/* Full-bleed Central 3D Neural Network (or 2D Fallback) */}
      <div className="absolute inset-0">
        {renderMode === '3d' && webglSupported ? (
          <NeuralBrainCanvas
            candidates={candidates}
            events={events}
            agentStates={agentStates}
            documentLayouts={documentLayouts}
            selectedTarget={selectedTarget}
            onSelectTarget={handleSelectTarget}
            onInspectTarget={handleInspectTarget}
            cameraFocusRequest={cameraFocusRequest}
            reducedMotion={reducedMotion}
            autoRotate={autoRotate}
            isFullscreen={isFullscreen}
            onToggleAutoRotate={onToggleAutoRotate}
            onToggleReducedMotion={onToggleReducedMotion}
            onToggleFullscreen={handleToggleFullscreen}
            onSwitchTo2D={() => onSetRenderMode('2d')}
            onWebglUnavailable={onWebglUnavailable}
          />
        ) : (
          <NeuralBrainFallback2D
            candidates={candidates}
            events={events}
            agentStates={agentStates}
            documentLayouts={documentLayouts}
            selectedTarget={selectedTarget}
            onSelectTarget={handleSelectTarget}
            onInspectTarget={handleInspectTarget}
            reducedMotion={reducedMotion}
            isFullscreen={isFullscreen}
            webglSupported={webglSupported}
            onToggleReducedMotion={onToggleReducedMotion}
            onToggleFullscreen={handleToggleFullscreen}
            onSwitchTo3D={() => onSetRenderMode('3d')}
          />
        )}
      </div>

      {/* LEFT COLLAPSIBLE PANEL — Batch Upload, Document Queue, JD Access, Start Analysis */}
      <aside
        aria-label="Document ingestion and pipeline control"
        className={`absolute left-3 top-3 bottom-16 z-20 flex flex-col transition-all duration-200 ${
          leftOpen ? 'w-[276px]' : 'w-10'
        }`}
      >
        {!leftOpen ? (
          <button
            type="button"
            onClick={() => setLeftOpen(true)}
            title="Expand Ingestion & Queue Panel"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.12] bg-[#080A12]/92 text-slate-300 shadow-xl hover:bg-[#101422] hover:text-white"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <div className="flex h-full flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#080A12]/92 shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Upload className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                <span className="font-display text-xs font-semibold tracking-wide text-white">
                  Ingestion Queue
                </span>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {candidates.length}/{MAX_BATCH_RESUMES}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                title="Collapse left panel"
                className="rounded p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Compact Drag-and-Drop Zone */}
            <div className="border-b border-white/[0.07] p-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFiles(e.dataTransfer.files);
                }}
                className={`rounded-lg border border-dashed px-3 py-3 text-center transition-colors ${
                  isDragging
                    ? 'border-violet-400 bg-violet-500/15'
                    : 'border-white/[0.14] bg-[#0B0E18]/90 hover:border-violet-400/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt"
                  onChange={(e) => {
                    if (e.target.files) {
                      void handleFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                  className="hidden"
                />
                <div className="text-[11px] font-medium text-slate-200">
                  Drop PDF, DOCX, or TXT resumes
                </div>
                <div className="mt-2 flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    disabled={uploading || candidates.length >= MAX_BATCH_RESUMES}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-md bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-500 disabled:opacity-45"
                  >
                    {uploading ? 'Uploading...' : 'Select Files'}
                  </button>
                  <button
                    type="button"
                    disabled={
                      loadingSuite ||
                      isRunning ||
                      candidates.length + 3 > MAX_BATCH_RESUMES
                    }
                    onClick={async () => {
                      setLoadingSuite(true);
                      try {
                        await onLoadFictionalSuite();
                      } finally {
                        setLoadingSuite(false);
                      }
                    }}
                    title="Load 3 fictional test resumes"
                    className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/[0.05] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.1] disabled:opacity-45"
                  >
                    <FlaskConical className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                    <span>{loadingSuite ? '...' : 'Test Suite'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Uploaded Document List (Synced 1-to-1 with 3D Document Nodes) */}
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {candidates.length === 0 ? (
                <div className="px-2 py-6 text-center text-[11px] leading-relaxed text-slate-500">
                  No resumes loaded. Upload up to {MAX_BATCH_RESUMES} documents to spawn live 3D document nodes in the neural network.
                </div>
              ) : (
                <div className="space-y-1">
                  {candidates.map((cand) => {
                    const isFocused =
                      selectedTarget?.kind === 'document' &&
                      selectedTarget.candidateId === cand.id;
                    return (
                      <div
                        key={cand.id}
                        className={`group flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 transition-colors ${
                          isFocused
                            ? 'border-violet-400/50 bg-violet-500/12'
                            : 'border-transparent bg-white/[0.02] hover:border-white/[0.08] hover:bg-white/[0.05]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            focusNodeIn3D({ kind: 'document', candidateId: cand.id })
                          }
                          onDoubleClick={() => onOpenCandidateExplorer(cand.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <FileText
                              className="h-3.5 w-3.5 shrink-0 text-slate-400"
                              aria-hidden="true"
                            />
                            <span className="truncate text-[11px] font-medium text-slate-100">
                              {cand.fileName}
                            </span>
                            {cand.selectedForReview && (
                              <Star
                                className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400"
                                aria-label="Selected for review"
                              />
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 pl-5 font-mono text-[10px]">
                            <span
                              className={
                                cand.status === 'completed'
                                  ? 'text-emerald-400'
                                  : cand.status === 'failed'
                                    ? 'text-rose-400'
                                    : cand.status === 'extracting' ||
                                        cand.status === 'evaluating'
                                      ? 'text-cyan-300'
                                      : 'text-slate-400'
                              }
                            >
                              {cand.activeAgent
                                ? CLUSTER_MAP[cand.activeAgent].shortName
                                : cand.status}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className="uppercase text-slate-500">
                              {cand.fileType}
                            </span>
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {cand.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => void onRetryCandidate(cand.id)}
                              title="Retry candidate"
                              className="rounded p-1 text-amber-300 hover:bg-white/10"
                            >
                              <RotateCw className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenCandidateExplorer(cand.id)}
                            title="Open in Candidate Explorer"
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteCandidate(cand.id)}
                            title="Delete document"
                            className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Job Description Access & Start Analysis Action */}
            <div className="space-y-2.5 border-t border-white/[0.08] bg-[#06080F]/95 p-3">
              <button
                type="button"
                onClick={onOpenJobRequirements}
                className="w-full rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-left transition-colors hover:border-cyan-400/40 hover:bg-white/[0.06]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                    Active Job Spec
                  </span>
                  <SlidersHorizontal
                    className="h-3 w-3 text-slate-400"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-0.5 truncate text-xs font-medium text-white">
                  {jobDescription.title}
                </div>
                <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                  {mandatoryCount} mandatory · {preferredCount} preferred
                </div>
              </button>

              <button
                type="button"
                disabled={candidates.length === 0 || isRunning}
                onClick={() => void onStartAnalysis()}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-slate-500"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>
                  {isRunning
                    ? 'Multi-Agent Pipeline Active...'
                    : 'Start Analysis'}
                </span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* RIGHT COLLAPSIBLE PANEL — Live Execution Timeline & Active Node Inspector */}
      <aside
        aria-label="Live execution timeline and neural node inspector"
        className={`absolute right-3 top-3 bottom-16 z-20 flex flex-col transition-all duration-200 ${
          rightOpen ? 'w-[300px]' : 'w-10'
        }`}
      >
        {!rightOpen ? (
          <button
            type="button"
            onClick={() => setRightOpen(true)}
            title="Expand Live Telemetry & Inspector"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.12] bg-[#080A12]/92 text-slate-300 shadow-xl hover:bg-[#101422] hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <div className="flex h-full flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#080A12]/92 shadow-2xl">
            {/* Header + Tabs */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-3 py-2">
              <div className="flex items-center gap-1 rounded-md bg-white/[0.04] p-0.5">
                <button
                  type="button"
                  onClick={() => setRightTab('timeline')}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    rightTab === 'timeline'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Live Stream
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('inspector')}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    rightTab === 'inspector'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Inspector
                </button>
              </div>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                title="Collapse right panel"
                className="rounded p-1 text-slate-400 hover:bg-white/[0.08] hover:text-white"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Compact Progress & Model Call Strip */}
            <div className="border-b border-white/[0.07] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Batch Progress</span>
                <span className="font-mono text-white tabular-nums">
                  {completedCount}/{candidates.length} ({progressPct}%)
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {latestModelEvent && (
                <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                  <span className="truncate">
                    Model: {latestModelEvent.model || config?.model || 'gemini'}
                  </span>
                  <span
                    className={
                      latestModelEvent.status === 'failed'
                        ? 'text-rose-400'
                        : latestModelEvent.status === 'started'
                          ? 'text-cyan-300'
                          : 'text-emerald-400'
                    }
                  >
                    {latestModelEvent.latencyMs
                      ? `${latestModelEvent.latencyMs}ms`
                      : latestModelEvent.status}
                  </span>
                </div>
              )}
              {latestFailureEvent && failedCount > 0 && (
                <div className="mt-2 rounded border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-rose-200 break-words">
                  <span className="font-semibold text-rose-300">Error: </span>
                  {latestFailureEvent.message.slice(0, 160)}
                </div>
              )}
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-3">
              {rightTab === 'inspector' ? (
                <div className="space-y-3">
                  {/* Inspect Document Node */}
                  {selectedCandidate && (
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                            Document Node
                          </div>
                          <h3 className="mt-0.5 truncate font-display text-sm font-semibold text-white">
                            {selectedCandidate.fileName}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCandidateExplorer(selectedCandidate.id)
                          }
                          className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-500 shrink-0"
                        >
                          <span>Inspect</span>
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                          <div className="text-[10px] text-slate-400">Status</div>
                          <div className="mt-0.5 capitalize text-white">
                            {selectedCandidate.status}
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                          <div className="text-[10px] text-slate-400">Audit</div>
                          <div className="mt-0.5 text-white">
                            {selectedCandidate.report
                              ? selectedCandidate.report.validationConsistency
                                  .passed
                                ? 'Passed'
                                : 'Flagged'
                              : 'Pending'}
                          </div>
                        </div>
                      </div>

                      {selectedCandidate.error && (
                        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-200 break-words">
                          <div className="font-semibold text-rose-300">
                            Failure Detail
                          </div>
                          <p className="mt-1">{selectedCandidate.error}</p>
                          <button
                            type="button"
                            onClick={() =>
                              void onRetryCandidate(selectedCandidate.id)
                            }
                            className="mt-2 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            Retry Document
                          </button>
                        </div>
                      )}

                      {selectedCandidate.report && (
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Evidence Summary
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-200">
                            {selectedCandidate.report.executiveSummary}
                          </p>
                          <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-2 font-mono text-[10px] text-slate-400 tabular-nums">
                            <span>
                              {
                                selectedCandidate.report.matchedRequirements.filter(
                                  (r) => r.verdict === 'exact_match'
                                ).length
                              }{' '}
                              exact matches
                            </span>
                            <span>
                              {selectedCandidate.report.missingInformation.length}{' '}
                              missing
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inspect Selected Agent */}
                  {selectedAgent && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor:
                                CLUSTER_MAP[selectedAgent].accentHex,
                            }}
                          />
                          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            Specialised Agent Cluster
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-sm font-semibold text-white">
                          {CLUSTER_MAP[selectedAgent].label}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">
                          {CLUSTER_MAP[selectedAgent].role}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                          <div className="text-[10px] text-slate-400">State</div>
                          <div className="mt-0.5 capitalize text-white">
                            {agentStates[selectedAgent].state}
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                          <div className="text-[10px] text-slate-400">Done</div>
                          <div className="mt-0.5 text-emerald-400">
                            {agentStates[selectedAgent].completedCount}
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                          <div className="text-[10px] text-slate-400">Failed</div>
                          <div className="mt-0.5 text-rose-400">
                            {agentStates[selectedAgent].failedCount}
                          </div>
                        </div>
                      </div>

                      {agentStates[selectedAgent].lastError && (
                        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-200 break-words">
                          <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>Latest Error</span>
                          </div>
                          <p className="mt-1">
                            {agentStates[selectedAgent].lastError}
                          </p>
                        </div>
                      )}

                      {agentStates[selectedAgent].lastMessage && (
                        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 text-[11px] text-slate-300">
                          <div className="font-mono text-[10px] text-slate-500">
                            Latest Event
                          </div>
                          <p className="mt-1">
                            {agentStates[selectedAgent].lastMessage}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inspect Central Orchestration Hub or Overview */}
                  {!selectedCandidate && !selectedAgent && (
                    <div className="space-y-2.5">
                      <div>
                        <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          LangGraph State Controller
                        </div>
                        <h3 className="mt-0.5 font-display text-sm font-semibold text-white">
                          Central Orchestration Hub
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">
                          Routes validated structured state and bounded parallel handoffs across the four specialised agents. Click any agent core or document crystal in 3D to inspect.
                        </p>
                      </div>

                      <div className="space-y-1.5 pt-1">
                        {NEURAL_CLUSTERS.map((cluster) => {
                          const st = agentStates[cluster.id];
                          return (
                            <button
                              key={cluster.id}
                              type="button"
                              onClick={() =>
                                focusNodeIn3D({
                                  kind: 'agent',
                                  agentId: cluster.id,
                                })
                              }
                              className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2 text-left transition-colors hover:border-white/[0.16] hover:bg-white/[0.05]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: cluster.accentHex }}
                                />
                                <span className="truncate text-xs font-medium text-slate-200">
                                  {cluster.shortName}
                                </span>
                              </div>
                              <span
                                className={`font-mono text-[10px] capitalize ${
                                  st.state === 'processing'
                                    ? 'text-cyan-300'
                                    : st.state === 'failed'
                                      ? 'text-rose-400'
                                      : st.state === 'completed'
                                        ? 'text-emerald-400'
                                        : 'text-slate-500'
                                }`}
                              >
                                {st.state}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Live SSE Execution Timeline */
                <div className="space-y-1.5">
                  {events.length === 0 ? (
                    <div className="py-8 text-center text-[11px] text-slate-500">
                      Awaiting genuine SSE execution events. Upload documents or start analysis to observe live handoffs.
                    </div>
                  ) : (
                    [...events]
                      .reverse()
                      .slice(0, 45)
                      .map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                            <span
                              className={
                                ev.status === 'failed'
                                  ? 'text-rose-400'
                                  : ev.type === 'agent_handoff'
                                    ? 'text-cyan-300'
                                    : ev.type === 'completion'
                                      ? 'text-emerald-400'
                                      : ev.type === 'validation'
                                        ? 'text-amber-300'
                                        : 'text-violet-300'
                              }
                            >
                              {ev.type.replace(/_/g, ' ')}
                            </span>
                            <span className="text-slate-500 tabular-nums">
                              {new Date(ev.timestamp).toLocaleTimeString([], {
                                hour12: false,
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-slate-200 break-words">
                            {ev.message}
                          </p>
                          {(ev.agentId || ev.latencyMs) && (
                            <div className="mt-1 flex items-center justify-between font-mono text-[9px] text-slate-500">
                              <span className="truncate">
                                {ev.agentId ? AGENT_LABELS[ev.agentId] : 'Orchestrator'}
                              </span>
                              {typeof ev.latencyMs === 'number' && (
                                <span className="tabular-nums">{ev.latencyMs}ms</span>
                              )}
                            </div>
                          )}
                        </div>
                      ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* BOTTOM FLOATING TELEMETRY BAR */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-5 gap-y-1.5 rounded-xl border border-white/[0.11] bg-[#080A12]/94 px-4 py-2 text-[11px] shadow-2xl">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="text-slate-400">Documents</span>
            <span className="font-mono font-semibold text-white tabular-nums">
              {completedCount} / {candidates.length}
            </span>
          </div>

          <span aria-hidden="true" className="hidden sm:inline h-3.5 w-px bg-white/10" />

          <div className="flex items-center gap-2 whitespace-nowrap">
            <Activity className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            <span className="text-slate-400">Active Agents</span>
            <span className="font-mono font-semibold text-white tabular-nums">
              {activeAgentCount} / 4
            </span>
          </div>

          <span aria-hidden="true" className="hidden sm:inline h-3.5 w-px bg-white/10" />

          <div className="flex items-center gap-2 whitespace-nowrap">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span className="text-slate-400">Reports</span>
            <span className="font-mono font-semibold text-white tabular-nums">
              {reportsCount}
            </span>
          </div>

          <span aria-hidden="true" className="hidden md:inline h-3.5 w-px bg-white/10" />

          <div className="hidden md:flex items-center gap-2 whitespace-nowrap">
            <span className="text-slate-400">Elapsed</span>
            <span className="font-mono font-semibold text-slate-200 tabular-nums">
              {formatElapsed(elapsedMs)}
            </span>
          </div>

          <span aria-hidden="true" className="hidden lg:inline h-3.5 w-px bg-white/10" />

          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden lg:flex items-center gap-1.5 text-slate-300 hover:text-white whitespace-nowrap"
          >
            <Cpu className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span className="font-mono text-[11px]">
              {config
                ? `${config.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${config.model}`
                : 'Configuring...'}
            </span>
          </button>

          <span aria-hidden="true" className="hidden sm:inline h-3.5 w-px bg-white/10" />

          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {systemStatus === 'Attention' ? (
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            ) : (
              <span
                className={`h-2 w-2 rounded-full ${
                  systemStatus === 'Processing'
                    ? 'bg-cyan-400'
                    : systemStatus === 'Nominal'
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                }`}
              />
            )}
            <span
              className={`font-mono font-medium ${
                systemStatus === 'Attention'
                  ? 'text-rose-300'
                  : systemStatus === 'Processing'
                    ? 'text-cyan-300'
                    : 'text-emerald-300'
              }`}
            >
              {systemStatus}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
