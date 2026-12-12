import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CandidateRecord,
  ExecutionEvent,
  JobDescriptionSpec,
  ProviderRuntimeConfig,
  WorkspaceStateSnapshot,
} from './shared/types';
import { TopNav, WorkspaceTab } from './components/TopNav';
import { MissionControlView } from './components/MissionControlView';
import { BatchUploadPanel } from './components/BatchUploadPanel';
import { JobDescriptionPanel } from './components/JobDescriptionPanel';
import { EvidenceMatrixPanel } from './components/EvidenceMatrixPanel';
import { CandidateExplorerPanel } from './components/CandidateExplorerPanel';
import { LiveActivityRail } from './components/LiveActivityRail';
import { SettingsPanel } from './components/SettingsPanel';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('mission_control');
  const [jobDescription, setJobDescription] =
    useState<JobDescriptionSpec | null>(null);
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [config, setConfig] = useState<ProviderRuntimeConfig | null>(null);
  const [events, setEvents] = useState<ExecutionEvent[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null
  );
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Visual & Accessibility preferences for the 3D Neural Brain
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  });
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [renderMode, setRenderMode] = useState<'3d' | '2d'>('3d');
  const [webglSupported, setWebglSupported] = useState<boolean>(true);

  // Authentic elapsed processing time tracker
  const [elapsedMs, setElapsedMs] = useState(0);
  const runStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (isRunning) {
      if (runStartRef.current === null) {
        runStartRef.current = Date.now();
        setElapsedMs(0);
      }
      const id = window.setInterval(() => {
        if (runStartRef.current !== null) {
          setElapsedMs(Date.now() - runStartRef.current);
        }
      }, 100);
      return () => clearInterval(id);
    } else if (runStartRef.current !== null) {
      setElapsedMs(Date.now() - runStartRef.current);
      runStartRef.current = null;
    }
  }, [isRunning]);

  const fetchWorkspace = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace');
      if (!res.ok) {
        throw new Error(`Failed to load workspace (${res.status})`);
      }
      const data = (await res.json()) as WorkspaceStateSnapshot;
      setJobDescription(data.jobDescription);
      setCandidates(data.candidates);
      setConfig(data.config);
      setEvents(data.recentEvents || []);
      setIsRunning(Boolean(data.isRunning));
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to reach backend server.'
      );
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    void fetchWorkspace();
  }, [fetchWorkspace]);

  // Connect to live SSE execution stream
  useEffect(() => {
    const source = new EventSource('/api/events');

    source.onopen = () => {
      setSseConnected(true);
    };

    source.onerror = () => {
      setSseConnected(false);
    };

    source.addEventListener('snapshot', (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data) as {
          candidates?: CandidateRecord[];
          recentEvents?: ExecutionEvent[];
          isRunning?: boolean;
        };
        if (payload.candidates) setCandidates(payload.candidates);
        if (payload.recentEvents) setEvents(payload.recentEvents);
        if (typeof payload.isRunning === 'boolean') {
          setIsRunning(payload.isRunning);
        }
        setSseConnected(true);
      } catch {
        // Ignore malformed SSE payload
      }
    });

    source.addEventListener('execution_event', (e) => {
      try {
        const ev = JSON.parse((e as MessageEvent).data) as ExecutionEvent;
        setEvents((prev) => {
          if (prev.some((existing) => existing.id === ev.id)) return prev;
          return [...prev.slice(-249), ev];
        });
      } catch {
        // Ignore
      }
    });

    source.addEventListener('candidates_sync', (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data) as {
          candidates?: CandidateRecord[];
          isRunning?: boolean;
        };
        if (payload.candidates) setCandidates(payload.candidates);
        if (typeof payload.isRunning === 'boolean') {
          setIsRunning(payload.isRunning);
        }
      } catch {
        // Ignore
      }
    });

    return () => {
      source.close();
    };
  }, []);

  const handleUploadFiles = async (files: FileList | File[]) => {
    setBannerError(null);
    const formData = new FormData();
    Array.from(files).forEach((file) => {
      formData.append('resumes', file);
    });

    const res = await fetch('/api/resumes/upload', {
      method: 'POST',
      body: formData,
    });
    const data = (await res.json()) as {
      error?: string;
      rejectedFiles?: Array<{ fileName: string; error: string }>;
      candidates?: CandidateRecord[];
      acceptedIds?: string[];
    };

    if (!res.ok) {
      setBannerError(data.error || 'Batch upload failed.');
      return;
    }

    if (data.rejectedFiles && data.rejectedFiles.length > 0) {
      setBannerError(
        `Rejected ${data.rejectedFiles.length} file(s): ${data.rejectedFiles
          .map((r) => `${r.fileName} (${r.error})`)
          .join('; ')}`
      );
    }

    if (data.candidates) {
      setCandidates(data.candidates);
    }
    if (data.acceptedIds && data.acceptedIds.length > 0) {
      setSelectedCandidateId(data.acceptedIds[0]);
      setIsRunning(true);
    }
  };

  const handleLoadFictionalSuite = async () => {
    setBannerError(null);
    const res = await fetch('/api/resumes/load-fictional-suite', {
      method: 'POST',
    });
    const data = (await res.json()) as {
      error?: string;
      candidates?: CandidateRecord[];
      acceptedIds?: string[];
    };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to load fictional test suite.');
      return;
    }
    if (data.candidates) setCandidates(data.candidates);
    if (data.acceptedIds?.[0]) setSelectedCandidateId(data.acceptedIds[0]);
    setIsRunning(true);
  };

  const handleReevaluateAll = async () => {
    setBannerError(null);
    const res = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reuseExtraction: true }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to start analysis.');
      return;
    }
    setIsRunning(true);
  };

  const handleRetryCandidate = async (id: string) => {
    setBannerError(null);
    const res = await fetch(`/api/resumes/${id}/retry`, { method: 'POST' });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to retry candidate.');
      return;
    }
    setIsRunning(true);
  };

  const handleDeleteCandidate = async (id: string) => {
    setBannerError(null);
    const res = await fetch(`/api/resumes/${id}`, { method: 'DELETE' });
    const data = (await res.json()) as {
      error?: string;
      candidates?: CandidateRecord[];
    };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to delete document.');
      return;
    }
    if (data.candidates) {
      setCandidates(data.candidates);
      if (selectedCandidateId === id) {
        setSelectedCandidateId(data.candidates[0]?.id || null);
      }
    }
  };

  const handleUpdateReview = async (
    id: string,
    payload: { selectedForReview?: boolean; reviewNotes?: string }
  ) => {
    setBannerError(null);
    const res = await fetch(`/api/resumes/${id}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      error?: string;
      candidates?: CandidateRecord[];
    };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to update human review selection.');
      return;
    }
    if (data.candidates) {
      setCandidates(data.candidates);
    }
  };

  const handleClearAll = async () => {
    setBannerError(null);
    const res = await fetch('/api/resumes', { method: 'DELETE' });
    if (res.ok) {
      setCandidates([]);
      setSelectedCandidateId(null);
    }
  };

  const handleSaveJobDescription = async (jd: JobDescriptionSpec) => {
    setBannerError(null);
    const res = await fetch('/api/job-description', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(jd),
    });
    const data = (await res.json()) as {
      error?: string;
      jobDescription?: JobDescriptionSpec;
    };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to save job description.');
      return;
    }
    if (data.jobDescription) setJobDescription(data.jobDescription);
  };

  const handleExtractRequirements = async (rawText: string, title: string) => {
    setBannerError(null);
    const res = await fetch('/api/job-description/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText, title }),
    });
    const data = (await res.json()) as {
      error?: string;
      jobDescription?: JobDescriptionSpec;
    };
    if (!res.ok) {
      setBannerError(data.error || 'Job requirement extraction failed.');
      return;
    }
    if (data.jobDescription) setJobDescription(data.jobDescription);
  };

  const handleUpdateModelConfig = async (
    provider: 'gemini' | 'openai_compatible',
    model: string
  ) => {
    setBannerError(null);
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, model }),
    });
    const data = (await res.json()) as {
      error?: string;
      config?: ProviderRuntimeConfig;
    };
    if (!res.ok) {
      setBannerError(data.error || 'Failed to update model configuration.');
      return;
    }
    if (data.config) setConfig(data.config);
  };

  const handleClearEvents = async () => {
    await fetch('/api/events', { method: 'DELETE' });
    setEvents([]);
  };

  const handleInspectCandidate = (candidateId: string) => {
    setSelectedCandidateId(candidateId);
    setActiveTab('candidate_explorer');
  };

  const handleWebglUnavailable = useCallback(() => {
    setWebglSupported(false);
    setRenderMode('2d');
  }, []);

  const reviewShortlistCount = candidates.filter(
    (c) => c.selectedForReview
  ).length;

  return (
    <div className="min-h-screen bg-[#05060A] text-[#E6E8F0]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        candidateCount={candidates.length}
        reviewShortlistCount={reviewShortlistCount}
        isRunning={isRunning}
      />

      {bannerError && (
        <div
          role="alert"
          className="border-b border-rose-500/35 bg-rose-950/80 px-6 py-2.5 text-xs text-rose-200"
        >
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
            <span className="break-words">{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="font-semibold text-rose-300 hover:text-white whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loadingInitial || !jobDescription ? (
        <div className="flex h-[calc(100vh-54px)] items-center justify-center text-sm text-slate-400">
          Initializing Talent Nexus Neural Mission Control...
        </div>
      ) : activeTab === 'mission_control' ? (
        <MissionControlView
          jobDescription={jobDescription}
          candidates={candidates}
          config={config}
          events={events}
          isRunning={isRunning}
          sseConnected={sseConnected}
          elapsedMs={elapsedMs}
          reducedMotion={reducedMotion}
          autoRotate={autoRotate}
          renderMode={renderMode}
          webglSupported={webglSupported}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          onToggleAutoRotate={() => setAutoRotate((v) => !v)}
          onSetRenderMode={setRenderMode}
          onWebglUnavailable={handleWebglUnavailable}
          onUploadFiles={handleUploadFiles}
          onLoadFictionalSuite={handleLoadFictionalSuite}
          onStartAnalysis={handleReevaluateAll}
          onRetryCandidate={handleRetryCandidate}
          onDeleteCandidate={handleDeleteCandidate}
          onOpenJobRequirements={() => setActiveTab('job_requirements')}
          onOpenCandidateExplorer={handleInspectCandidate}
          onOpenSettings={() => setActiveTab('settings')}
        />
      ) : (
        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
          {activeTab === 'documents' && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <BatchUploadPanel
                  candidates={candidates}
                  config={config}
                  isRunning={isRunning}
                  onUploadFiles={handleUploadFiles}
                  onLoadFictionalSuite={handleLoadFictionalSuite}
                  onRetryCandidate={handleRetryCandidate}
                  onDeleteCandidate={handleDeleteCandidate}
                  onClearAll={handleClearAll}
                  onSelectCandidateReport={handleInspectCandidate}
                  onUpdateModelConfig={handleUpdateModelConfig}
                />
              </div>
              <div className="xl:col-span-4">
                <LiveActivityRail
                  events={events}
                  candidates={candidates}
                  sseConnected={sseConnected}
                  isRunning={isRunning}
                  onClearEvents={handleClearEvents}
                />
              </div>
            </div>
          )}

          {activeTab === 'job_requirements' && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <JobDescriptionPanel
                  jobDescription={jobDescription}
                  candidateCount={candidates.length}
                  isRunning={isRunning}
                  onSaveJobDescription={handleSaveJobDescription}
                  onExtractRequirements={handleExtractRequirements}
                  onReevaluateWithReuse={handleReevaluateAll}
                />
              </div>
              <div className="xl:col-span-4">
                <LiveActivityRail
                  events={events}
                  candidates={candidates}
                  sseConnected={sseConnected}
                  isRunning={isRunning}
                  onClearEvents={handleClearEvents}
                />
              </div>
            </div>
          )}

          {activeTab === 'candidate_explorer' && (
            <CandidateExplorerPanel
              candidates={candidates}
              selectedCandidateId={selectedCandidateId}
              onSelectCandidate={setSelectedCandidateId}
              onDeleteCandidate={handleDeleteCandidate}
              onRetryCandidate={handleRetryCandidate}
              onUpdateReview={handleUpdateReview}
            />
          )}

          {activeTab === 'reports' && (
            <div className="space-y-6">
              <EvidenceMatrixPanel
                jobDescription={jobDescription}
                candidates={candidates}
                onInspectCandidate={handleInspectCandidate}
              />
            </div>
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              config={config}
              reducedMotion={reducedMotion}
              autoRotate={autoRotate}
              renderMode={renderMode}
              webglSupported={webglSupported}
              onToggleReducedMotion={() => setReducedMotion((v) => !v)}
              onToggleAutoRotate={() => setAutoRotate((v) => !v)}
              onSetRenderMode={setRenderMode}
              onUpdateModelConfig={handleUpdateModelConfig}
            />
          )}
        </main>
      )}
    </div>
  );
}
