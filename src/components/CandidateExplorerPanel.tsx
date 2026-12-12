import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  FileText,
  Lock,
  Search,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { CandidateRecord, EvidenceVerdict } from '../shared/types';

interface CandidateExplorerPanelProps {
  candidates: CandidateRecord[];
  selectedCandidateId: string | null;
  onSelectCandidate: (id: string) => void;
  onDeleteCandidate: (id: string) => Promise<void>;
  onRetryCandidate: (id: string) => Promise<void>;
  onUpdateReview: (
    id: string,
    payload: { selectedForReview?: boolean; reviewNotes?: string }
  ) => Promise<void>;
}

type InspectorSubTab =
  | 'overview'
  | 'comparisons'
  | 'document_preview'
  | 'contact';

export const CandidateExplorerPanel: React.FC<CandidateExplorerPanelProps> = ({
  candidates,
  selectedCandidateId,
  onSelectCandidate,
  onDeleteCandidate,
  onRetryCandidate,
  onUpdateReview,
}) => {
  const [subTab, setSubTab] = useState<InspectorSubTab>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'shortlisted' | 'completed' | 'failed' | 'missing_info'
  >('all');
  const [verdictFilter, setVerdictFilter] = useState<'all' | EvidenceVerdict>('all');
  const [previewMode, setPreviewMode] = useState<'original' | 'redacted' | 'refs'>(
    'original'
  );
  const [notesDraft, setNotesDraft] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return candidates.filter((cand) => {
      if (statusFilter === 'shortlisted' && !cand.selectedForReview) return false;
      if (statusFilter === 'completed' && cand.status !== 'completed') return false;
      if (statusFilter === 'failed' && cand.status !== 'failed') return false;
      if (
        statusFilter === 'missing_info' &&
        (cand.report?.missingInformation.length || 0) === 0
      ) {
        return false;
      }

      if (q) {
        const hay = [
          cand.fileName,
          cand.extraction?.summaryOfDocumentedScope || '',
          ...(cand.extraction?.skills.map((s) => s.name) || []),
          ...(cand.extraction?.experience.map((e) => e.roleTitle) || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [candidates, searchQuery, statusFilter]);

  const selected =
    filteredCandidates.find((c) => c.id === selectedCandidateId) ||
    candidates.find((c) => c.id === selectedCandidateId) ||
    filteredCandidates[0] ||
    candidates[0] ||
    null;

  useEffect(() => {
    setNotesDraft(selected?.reviewNotes || '');
  }, [selected?.id, selected?.reviewNotes]);

  if (candidates.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-12 text-center">
        <h1 className="font-display text-lg font-semibold text-white">
          Candidate Explorer
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
          Upload resumes in Mission Control or Documents to inspect original text previews, extracted qualifications, job requirement coverage, and source-grounded evidence reports.
        </p>
      </div>
    );
  }

  const report = selected?.report;
  const extraction = selected?.extraction;
  const comparisons = report?.matchedRequirements || selected?.comparisons || [];

  const coverageStats = useMemo(() => {
    const total = comparisons.length;
    const exact = comparisons.filter((c) => c.verdict === 'exact_match').length;
    const related = comparisons.filter(
      (c) => c.verdict === 'related_skill_review'
    ).length;
    const missing = comparisons.filter(
      (c) => c.verdict === 'missing_information'
    ).length;
    const unsupported = comparisons.filter(
      (c) => c.verdict === 'unsupported_claim'
    ).length;

    const mandatoryTotal = comparisons.filter(
      (c) => c.priority === 'mandatory'
    ).length;
    const mandatoryExact = comparisons.filter(
      (c) => c.priority === 'mandatory' && c.verdict === 'exact_match'
    ).length;

    return {
      total,
      exact,
      related,
      missing,
      unsupported,
      mandatoryTotal,
      mandatoryExact,
      coveragePct: total > 0 ? Math.round((exact / total) * 100) : 0,
    };
  }, [comparisons]);

  const filteredComparisons = useMemo(() => {
    if (verdictFilter === 'all') return comparisons;
    return comparisons.filter((c) => c.verdict === verdictFilter);
  }, [comparisons, verdictFilter]);

  const handleToggleShortlist = async (cand: CandidateRecord) => {
    setSavingReview(true);
    try {
      await onUpdateReview(cand.id, {
        selectedForReview: !cand.selectedForReview,
      });
    } finally {
      setSavingReview(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selected) return;
    setSavingReview(true);
    try {
      await onUpdateReview(selected.id, { reviewNotes: notesDraft });
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Explorer Rail with Search & Filtering */}
      <aside className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0B0E16] lg:col-span-4">
        <div className="space-y-3 border-b border-white/[0.08] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">
              Candidates ({filteredCandidates.length}/{candidates.length})
            </h2>
            <span className="font-mono text-[11px] text-amber-300 tabular-nums">
              {candidates.filter((c) => c.selectedForReview).length} shortlisted
            </span>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search filename, skill, or role..."
              aria-label="Search candidates"
              className="w-full rounded-lg border border-white/[0.1] bg-[#05060A] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All'],
                ['shortlisted', 'Human Review'],
                ['completed', 'Completed'],
                ['missing_info', 'Missing Info'],
                ['failed', 'Failed'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  statusFilter === id
                    ? 'bg-violet-600 text-white'
                    : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[680px] divide-y divide-white/[0.06] overflow-y-auto">
          {filteredCandidates.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No candidate documents match your search and filter criteria.
            </div>
          ) : (
            filteredCandidates.map((cand) => {
              const isSelected = selected?.id === cand.id;
              const candExact =
                cand.comparisons?.filter((c) => c.verdict === 'exact_match')
                  .length || 0;
              const candTotal = cand.comparisons?.length || 0;
              const candMissing = cand.report?.missingInformation.length || 0;

              return (
                <div
                  key={cand.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3 transition-colors ${
                    isSelected ? 'bg-violet-500/12' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectCandidate(cand.id)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-violet-400"
                  >
                    <FileText
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isSelected ? 'text-violet-300' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-white">
                          {cand.fileName}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        <span
                          className={
                            cand.status === 'completed'
                              ? 'text-emerald-400'
                              : cand.status === 'failed'
                                ? 'text-rose-400'
                                : 'text-cyan-300'
                          }
                        >
                          {cand.status}
                        </span>
                        {candTotal > 0 && (
                          <span>
                            {candExact}/{candTotal} exact
                          </span>
                        )}
                        {candMissing > 0 && (
                          <span className="text-amber-300">
                            {candMissing} missing
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleShortlist(cand)}
                      title={
                        cand.selectedForReview
                          ? 'Remove from human review shortlist'
                          : 'Select for human review'
                      }
                      className={`rounded-md p-1.5 transition-colors ${
                        cand.selectedForReview
                          ? 'text-amber-400 hover:bg-amber-500/15'
                          : 'text-slate-500 hover:bg-white/[0.06] hover:text-amber-300'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          cand.selectedForReview ? 'fill-current' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteCandidate(cand.id)}
                      aria-label={`Delete ${cand.fileName}`}
                      className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Detailed Candidate Workspace */}
      <div className="space-y-5 lg:col-span-8">
        {selected && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0E16] p-5">
            {/* Top Header & Human Review Action */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
              <div className="min-w-0">
                <h1 className="truncate font-display text-lg font-semibold text-white">
                  {selected.fileName}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-400 tabular-nums">
                  <span className="uppercase">{selected.fileType}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selected.pageCount} page(s)</span>
                  <span aria-hidden="true">·</span>
                  <span>SHA256 {selected.contentHash.slice(0, 10)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={savingReview}
                onClick={() => void handleToggleShortlist(selected)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  selected.selectedForReview
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.09]'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    selected.selectedForReview ? 'fill-amber-400 text-amber-400' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {selected.selectedForReview
                    ? 'Selected for Human Review'
                    : 'Select for Human Review'}
                </span>
              </button>
            </div>

            {/* Sub-Navigation Tabs */}
            <div className="mt-4 flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.08] bg-[#05060A] p-1">
              {(
                [
                  ['overview', 'Qualifications & Report'],
                  ['comparisons', `Skill Comparisons (${comparisons.length})`],
                  ['document_preview', 'Original Document Preview'],
                  ['contact', 'Isolated Contact'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subTab === id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {id === 'contact' && <Lock className="h-3 w-3" aria-hidden="true" />}
                  {id === 'document_preview' && (
                    <FileCode2 className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Error Recovery Banner */}
            {selected.status === 'failed' && (
              <div className="mt-4 rounded-lg border border-rose-500/35 bg-rose-500/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-rose-300">
                      Processing Failed
                    </div>
                    <p className="mt-1 text-xs text-rose-200/90 break-words">
                      {selected.error || 'An error occurred during pipeline execution.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRetryCandidate(selected.id)}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                  >
                    Retry Pipeline
                  </button>
                </div>
              </div>
            )}

            {/* Job Requirement Coverage Summary Bar */}
            {coverageStats.total > 0 && subTab !== 'contact' && (
              <div className="mt-5 rounded-lg border border-white/[0.08] bg-[#05060A] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Job Requirement Coverage
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      Mandatory exact: {coverageStats.mandatoryExact}/
                      {coverageStats.mandatoryTotal} · Overall exact:{' '}
                      {coverageStats.exact}/{coverageStats.total} (
                      {coverageStats.coveragePct}%)
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                    <span className="text-emerald-400">
                      {coverageStats.exact} exact
                    </span>
                    <span className="text-cyan-300">
                      {coverageStats.related} related
                    </span>
                    <span className="text-amber-300">
                      {coverageStats.missing} missing
                    </span>
                    <span className="text-rose-400">
                      {coverageStats.unsupported} unsupported
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    style={{
                      width: `${(coverageStats.exact / coverageStats.total) * 100}%`,
                    }}
                    className="bg-emerald-400"
                    title="Exact Match"
                  />
                  <div
                    style={{
                      width: `${(coverageStats.related / coverageStats.total) * 100}%`,
                    }}
                    className="bg-cyan-400"
                    title="Related Skill (Review)"
                  />
                  <div
                    style={{
                      width: `${(coverageStats.missing / coverageStats.total) * 100}%`,
                    }}
                    className="bg-amber-400"
                    title="Missing Information"
                  />
                  <div
                    style={{
                      width: `${(coverageStats.unsupported / coverageStats.total) * 100}%`,
                    }}
                    className="bg-rose-500"
                    title="Unsupported Claim"
                  />
                </div>
              </div>
            )}

            {/* TAB 1: Qualifications & Individual Report */}
            {subTab === 'overview' && (
              <div className="mt-5 space-y-6">
                {!report || !extraction ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    {selected.status === 'queued' ||
                    selected.status === 'extracting' ||
                    selected.status === 'evaluating'
                      ? 'Multi-agent evaluation is currently running for this document...'
                      : 'No validated report generated yet.'}
                  </div>
                ) : (
                  <>
                    {/* Validation Consistency Audit */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 ${
                        report.validationConsistency.passed
                          ? 'border-emerald-500/25 bg-emerald-500/10'
                          : 'border-amber-500/30 bg-amber-500/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {report.validationConsistency.passed ? (
                          <ShieldCheck
                            className="h-4 w-4 text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="h-4 w-4 text-amber-300"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-xs font-semibold text-white">
                          {report.validationConsistency.passed
                            ? 'Report Consistency Audit Passed'
                            : `Consistency Audit Flagged ${report.validationConsistency.issues.length} Issue(s)`}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-300 tabular-nums">
                        {report.validationConsistency.verifiedQuoteCount} /{' '}
                        {report.validationConsistency.totalQuoteCount} quotes verified
                      </div>
                    </div>

                    {/* Executive Summary */}
                    <div>
                      <h2 className="text-xs font-semibold text-slate-300">
                        Evidence-Grounded Briefing
                      </h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                        {report.executiveSummary}
                      </p>
                    </div>

                    {/* Extracted Structured Skills */}
                    <div>
                      <h2 className="text-xs font-semibold text-slate-300">
                        Extracted Qualifications & Skills ({extraction.skills.length})
                      </h2>
                      {extraction.skills.length === 0 ? (
                        <p className="mt-1.5 text-xs text-slate-500">
                          No verifiable skills documented.
                        </p>
                      ) : (
                        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {extraction.skills.map((sk, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  {sk.name}
                                </span>
                                <span className="font-mono text-[10px] text-violet-300">
                                  {sk.sourceRef}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                {sk.category}
                              </div>
                              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                                {sk.proficiencyEvidence}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Documented Experience */}
                    <div>
                      <h2 className="text-xs font-semibold text-slate-300">
                        Documented Experience ({report.documentedExperience.length})
                      </h2>
                      {report.documentedExperience.length === 0 ? (
                        <p className="mt-1.5 text-xs text-slate-500">
                          No structured work experience roles documented.
                        </p>
                      ) : (
                        <div className="mt-2.5 space-y-3">
                          {report.documentedExperience.map((exp, i) => (
                            <div
                              key={i}
                              className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-sm font-medium text-white">
                                  {exp.roleTitle}
                                </span>
                                <span className="font-mono text-xs text-slate-400">
                                  {exp.duration || 'Duration omitted'}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs text-slate-400">
                                {exp.organization || 'Organization omitted'} ·{' '}
                                <span className="font-mono">{exp.sourceRef}</span>
                              </div>
                              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                                {exp.responsibilities.map((resp, ri) => (
                                  <li key={ri}>• {resp}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Missing Information & Uncertainties */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="rounded-lg border border-amber-500/20 bg-[#05060A] p-4">
                        <h3 className="text-xs font-semibold text-amber-300">
                          Missing Information Indicators ({report.missingInformation.length})
                        </h3>
                        {report.missingInformation.length === 0 ? (
                          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            No missing baseline fields flagged.
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                            {report.missingInformation.map((item, idx) => (
                              <li key={idx}>• {item}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="rounded-lg border border-cyan-500/20 bg-[#05060A] p-4">
                        <h3 className="text-xs font-semibold text-cyan-300">
                          Uncertainties & Review Questions ({report.uncertainties.length})
                        </h3>
                        {report.uncertainties.length === 0 ? (
                          <p className="mt-2 text-xs text-slate-400">
                            No unresolved uncertainties flagged.
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                            {report.uncertainties.map((item, idx) => (
                              <li key={idx}>• {item}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Manual Human Reviewer Notes */}
                    <div className="rounded-lg border border-white/[0.08] bg-[#05060A] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="human-review-notes"
                          className="text-xs font-semibold text-slate-200"
                        >
                          Human Reviewer Notes
                        </label>
                        <button
                          type="button"
                          disabled={savingReview}
                          onClick={() => void handleSaveNotes()}
                          className="rounded-md bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                        >
                          {savingReview ? 'Saving...' : 'Save Notes'}
                        </button>
                      </div>
                      <textarea
                        id="human-review-notes"
                        rows={3}
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        placeholder="Record structured follow-up questions or evaluation notes for human review..."
                        className="mt-2 w-full rounded-lg border border-white/[0.09] bg-[#0B0E16] p-2.5 text-xs text-slate-200 placeholder-slate-500 focus:border-violet-400 focus:outline-none"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 2: Source-Grounded Skill Comparisons */}
            {subTab === 'comparisons' && (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-400">
                    Each requirement verdict is grounded strictly in extracted evidence without inferring protected characteristics.
                  </p>
                  <select
                    aria-label="Filter requirement verdicts"
                    value={verdictFilter}
                    onChange={(e) =>
                      setVerdictFilter(e.target.value as 'all' | EvidenceVerdict)
                    }
                    className="rounded-lg border border-white/10 bg-[#05060A] px-3 py-1.5 text-xs text-slate-200 focus:border-violet-400 focus:outline-none"
                  >
                    <option value="all">All Verdicts ({comparisons.length})</option>
                    <option value="exact_match">Exact Match</option>
                    <option value="related_skill_review">Related Skill (Review)</option>
                    <option value="missing_information">Missing Information</option>
                    <option value="unsupported_claim">Unsupported Claim</option>
                  </select>
                </div>

                {filteredComparisons.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No requirement comparisons match this filter.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredComparisons.map((comp) => (
                      <div
                        key={comp.requirementId}
                        className="rounded-lg border border-white/[0.08] bg-[#05060A] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-white">
                              {comp.requirementLabel}
                            </span>
                            <span className="font-mono text-[10px] uppercase text-slate-500">
                              {comp.priority}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-xs font-semibold ${
                              comp.verdict === 'exact_match'
                                ? 'text-emerald-400'
                                : comp.verdict === 'related_skill_review'
                                  ? 'text-cyan-300'
                                  : comp.verdict === 'missing_information'
                                    ? 'text-amber-300'
                                    : 'text-rose-400'
                            }`}
                          >
                            {comp.verdict.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                          {comp.rationale}
                        </p>
                        {comp.candidateEvidenceQuotes.map((q, qi) => (
                          <div
                            key={qi}
                            className="mt-2 rounded border border-white/[0.06] bg-[#0B0E16] px-3 py-2 font-mono text-[11px] text-slate-300"
                          >
                            “{q.quote}”{' '}
                            <span className="text-slate-500">
                              — {q.sourceRef}{' '}
                              {q.verifiedInDocument ? '(verified)' : '(unverified)'}
                            </span>
                          </div>
                        ))}
                        {comp.reviewQuestions.length > 0 && (
                          <div className="mt-2.5 text-[11px] text-cyan-300/90">
                            <span className="font-semibold">Review Prompt: </span>
                            {comp.reviewQuestions.join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Original Document Preview & Source Sections */}
            {subTab === 'document_preview' && (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-400">
                    Inspect original parsed text alongside the PII-redacted text consumed by Skill Matching and Evidence Comparison agents.
                  </p>
                  <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#05060A] p-1">
                    {(
                      [
                        ['original', 'Original Parsed Text'],
                        ['redacted', 'Anonymized Agent Input'],
                        ['refs', 'Indexed Sections'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPreviewMode(mode)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          previewMode === mode
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {previewMode === 'original' && (
                  <pre className="max-h-[540px] overflow-auto whitespace-pre-wrap rounded-lg border border-white/[0.08] bg-[#05060A] p-4 font-mono text-xs leading-relaxed text-slate-200">
                    {selected.rawText || 'Original document text unavailable.'}
                  </pre>
                )}

                {previewMode === 'redacted' && (
                  <pre className="max-h-[540px] overflow-auto whitespace-pre-wrap rounded-lg border border-cyan-500/20 bg-[#05060A] p-4 font-mono text-xs leading-relaxed text-cyan-100/90">
                    {selected.redactedText ||
                      'Redacted text will appear once Resume Extraction completes.'}
                  </pre>
                )}

                {previewMode === 'refs' && (
                  <div className="space-y-2.5">
                    {(extraction?.sourceReferences || []).length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        No indexed source references available yet.
                      </div>
                    ) : (
                      (extraction?.sourceReferences || []).map((ref) => (
                        <div
                          key={ref.refId}
                          className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5"
                        >
                          <div className="font-mono text-xs font-semibold text-violet-300">
                            [{ref.refId}]
                          </div>
                          <p className="mt-1 whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300">
                            {ref.excerpt}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: Isolated Contact Information */}
            {subTab === 'contact' && (
              <div className="mt-5 space-y-4">
                <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/8 p-4 text-xs text-cyan-200">
                  {selected.contactInfo.isolationNote}
                </div>
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5">
                    <dt className="text-xs text-slate-400">Full Name</dt>
                    <dd className="mt-1 text-sm font-medium text-white">
                      {selected.contactInfo.fullName || 'Not documented'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5">
                    <dt className="text-xs text-slate-400">Email</dt>
                    <dd className="mt-1 font-mono text-sm text-white">
                      {selected.contactInfo.email || 'Not documented'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5">
                    <dt className="text-xs text-slate-400">Phone</dt>
                    <dd className="mt-1 font-mono text-sm text-white">
                      {selected.contactInfo.phone || 'Not documented'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-white/[0.07] bg-[#05060A] p-3.5">
                    <dt className="text-xs text-slate-400">Location</dt>
                    <dd className="mt-1 text-sm text-white">
                      {selected.contactInfo.location || 'Not documented'}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
