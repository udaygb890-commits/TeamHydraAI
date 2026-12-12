import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  FlaskConical,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AGENT_LABELS,
  CandidateRecord,
  MAX_BATCH_RESUMES,
  ProviderRuntimeConfig,
} from '../shared/types';

interface BatchUploadPanelProps {
  candidates: CandidateRecord[];
  config: ProviderRuntimeConfig | null;
  isRunning: boolean;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onLoadFictionalSuite: () => Promise<void>;
  onRetryCandidate: (id: string) => Promise<void>;
  onDeleteCandidate: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
  onSelectCandidateReport: (id: string) => void;
  onUpdateModelConfig: (
    provider: 'gemini' | 'openai_compatible',
    model: string
  ) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BatchUploadPanel: React.FC<BatchUploadPanelProps> = ({
  candidates,
  config,
  isRunning,
  onUploadFiles,
  onLoadFictionalSuite,
  onRetryCandidate,
  onDeleteCandidate,
  onClearAll,
  onSelectCandidateReport,
  onUpdateModelConfig,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [customModel, setCustomModel] = useState(config?.model || 'gemini-3.5-flash-lite');
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'openai_compatible'>(
    config?.provider || 'gemini'
  );
  const [configSaving, setConfigSaving] = useState(false);

  React.useEffect(() => {
    if (config) {
      setSelectedProvider(config.provider);
      setCustomModel(config.model);
    }
  }, [config]);

  const handleFilesSelected = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await onUploadFiles(files);
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleProviderChange = async (
    nextProvider: 'gemini' | 'openai_compatible'
  ) => {
    setSelectedProvider(nextProvider);
    const preset = config?.availableProviders.find((p) => p.id === nextProvider);
    const nextModel = preset?.defaultModel || customModel;
    setCustomModel(nextModel);
    setConfigSaving(true);
    try {
      await onUpdateModelConfig(nextProvider, nextModel);
    } finally {
      setConfigSaving(false);
    }
  };

  const handleModelApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customModel.trim()) return;
    setConfigSaving(true);
    try {
      await onUpdateModelConfig(selectedProvider, customModel.trim());
    } finally {
      setConfigSaving(false);
    }
  };

  const completedCount = candidates.filter((c) => c.status === 'completed').length;
  const failedCount = candidates.filter((c) => c.status === 'failed').length;
  const inProgressCount = candidates.filter(
    (c) => c.status === 'queued' || c.status === 'extracting' || c.status === 'evaluating'
  ).length;

  const activeProviderMeta = config?.availableProviders.find(
    (p) => p.id === selectedProvider
  );

  return (
    <div className="space-y-6">
      {/* Batch summary & server-side model configuration strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1018] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-xl font-semibold text-white">
                Batch Document Ingestion
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Upload up to {MAX_BATCH_RESUMES} resumes simultaneously in PDF, DOCX, or TXT format for parallel 4-agent evaluation.
              </p>
            </div>
            <button
              type="button"
              onClick={onLoadFictionalSuite}
              disabled={isRunning || candidates.length + 3 > MAX_BATCH_RESUMES}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              Load Fictional Test Suite
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-slate-400">Batch Capacity</div>
              <div className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                {candidates.length} / {MAX_BATCH_RESUMES}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Completed</div>
              <div className="mt-1 font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                {completedCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">In Progress</div>
              <div className="mt-1 font-mono text-lg font-semibold text-cyan-400 tabular-nums">
                {inProgressCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Failed</div>
              <div className="mt-1 font-mono text-lg font-semibold text-amber-400 tabular-nums">
                {failedCount}
              </div>
            </div>
          </div>
        </div>

        {/* Server-side provider & model identifier config (no API key inputs) */}
        <form
          onSubmit={handleModelApply}
          className="rounded-xl border border-white/[0.08] bg-[#0D1018] p-5 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-white">
              Server Model Execution
            </h2>
            <span
              className={`text-xs font-medium ${
                activeProviderMeta?.configured
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            >
              {activeProviderMeta?.configured
                ? 'Server credentials active'
                : 'Server secret missing'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Credentials remain strictly server-side. Select provider and model identifier for live calls.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="provider-select"
                className="block text-xs font-medium text-slate-300"
              >
                Provider Environment
              </label>
              <select
                id="provider-select"
                value={selectedProvider}
                onChange={(e) =>
                  void handleProviderChange(
                    e.target.value as 'gemini' | 'openai_compatible'
                  )
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080D] px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
              >
                {(config?.availableProviders || []).map((prov) => (
                  <option key={prov.id} value={prov.id}>
                    {prov.label}{' '}
                    {prov.configured
                      ? '(Configured)'
                      : prov.id === 'openai_compatible'
                        ? '(Optional · Unset)'
                        : '(Unset)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor="model-identifier-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Model Identifier
                </label>
                <input
                  id="model-identifier-input"
                  type="text"
                  list="suggested-models"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="gemini-3.5-flash-lite"
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080D] px-3 py-2 font-mono text-xs text-white focus:border-violet-400 focus:outline-none"
                />
                <datalist id="suggested-models">
                  {(activeProviderMeta?.suggestedModels || []).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <button
                type="submit"
                disabled={configSaving || !customModel.trim()}
                className="rounded-lg border border-white/10 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {configSaving ? 'Saving...' : 'Apply Model'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Drag & drop upload zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFilesSelected(e.dataTransfer.files);
        }}
        className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
          isDragging
            ? 'border-violet-400 bg-violet-500/10'
            : 'border-white/15 bg-[#0D1018]/70 hover:border-white/25'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt"
          aria-label="Upload resume files"
          onChange={(e) => void handleFilesSelected(e.target.files)}
          className="sr-only"
        />
        <div className="mx-auto flex max-w-md flex-col items-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-violet-300">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-medium text-white">
            Drop up to {MAX_BATCH_RESUMES} resume documents here
          </p>
          <p className="mt-1 text-xs text-slate-400">
            PDF · DOCX · TXT · Max 10 MB per document
          </p>
          <button
            type="button"
            disabled={uploading || candidates.length >= MAX_BATCH_RESUMES}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 rounded-lg bg-white/[0.08] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.14] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {uploading ? 'Uploading & Parsing...' : 'Select Resume Files'}
          </button>
        </div>
      </div>

      {/* Document processing queue */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1018]">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-sm font-semibold text-white">
              Document Queue & Processing Status
            </h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {candidates.length} document(s)
            </span>
          </div>
          {candidates.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              disabled={isRunning}
              className="text-xs font-medium text-slate-400 transition-colors hover:text-rose-400 disabled:opacity-40"
            >
              Clear All
            </button>
          )}
        </div>

        {candidates.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-slate-300">
              No candidate documents uploaded yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Upload PDF, DOCX, or TXT files above, or load the labelled fictional test suite to verify live multi-agent orchestration.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {candidates.map((cand) => {
              const isBusy =
                cand.status === 'queued' ||
                cand.status === 'extracting' ||
                cand.status === 'evaluating';

              return (
                <div
                  key={cand.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-white/[0.02]"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#07080D] text-slate-300">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onSelectCandidateReport(cand.id)}
                        className="truncate text-left text-sm font-medium text-white hover:text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-400"
                      >
                        {cand.fileName}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                        <span className="font-mono uppercase">{cand.fileType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{cand.pageCount} page(s)</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(cand.fileSize)}</span>
                        {cand.extraction && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-300">
                              {cand.extraction.skills.length} skills extracted
                            </span>
                          </>
                        )}
                      </div>
                      {cand.error && (
                        <p className="mt-1.5 break-words text-xs text-rose-400">
                          {cand.error}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {/* Explicit status with icon + text (never hue-only) */}
                    <div className="flex items-center gap-2 text-xs font-medium">
                      {cand.status === 'completed' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                      {cand.status === 'failed' && (
                        <span className="inline-flex items-center gap-1.5 text-rose-400">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          Failed
                        </span>
                      )}
                      {cand.status === 'extracted' && (
                        <span className="inline-flex items-center gap-1.5 text-amber-300">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Extraction Cached
                        </span>
                      )}
                      {isBusy && (
                        <span className="inline-flex items-center gap-1.5 text-cyan-300">
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          {cand.activeAgent
                            ? AGENT_LABELS[cand.activeAgent]
                            : 'Queued'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectCandidateReport(cand.id)}
                        className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.06]"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRetryCandidate(cand.id)}
                        disabled={isBusy}
                        aria-label={`Retry evaluation for ${cand.fileName}`}
                        title="Re-run evaluation"
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-cyan-300 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteCandidate(cand.id)}
                        disabled={isBusy}
                        aria-label={`Delete ${cand.fileName}`}
                        title="Delete document"
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-rose-400 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
