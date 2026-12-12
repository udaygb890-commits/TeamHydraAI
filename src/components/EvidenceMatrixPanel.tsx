import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';
import {
  CandidateRecord,
  EvidenceVerdict,
  JobDescriptionSpec,
  RequirementComparison,
} from '../shared/types';

interface EvidenceMatrixPanelProps {
  jobDescription: JobDescriptionSpec;
  candidates: CandidateRecord[];
  onInspectCandidate: (candidateId: string) => void;
}

const VERDICT_META: Record<
  EvidenceVerdict,
  {
    label: string;
    shortLabel: string;
    textColor: string;
    cellBg: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  exact_match: {
    label: 'Exact Match',
    shortLabel: 'Exact Match',
    textColor: 'text-emerald-400',
    cellBg: 'bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/15',
    Icon: CheckCircle2,
  },
  related_skill_review: {
    label: 'Related Skill (Review)',
    shortLabel: 'Related · Review',
    textColor: 'text-cyan-300',
    cellBg: 'bg-cyan-500/10 border-cyan-500/25 hover:bg-cyan-500/15',
    Icon: HelpCircle,
  },
  missing_information: {
    label: 'Missing Information',
    shortLabel: 'Missing Info',
    textColor: 'text-amber-300',
    cellBg: 'bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/15',
    Icon: AlertCircle,
  },
  unsupported_claim: {
    label: 'Unsupported Claim',
    shortLabel: 'Unsupported',
    textColor: 'text-rose-400',
    cellBg: 'bg-rose-500/10 border-rose-500/25 hover:bg-rose-500/15',
    Icon: ShieldAlert,
  },
};

export const EvidenceMatrixPanel: React.FC<EvidenceMatrixPanelProps> = ({
  jobDescription,
  candidates,
  onInspectCandidate,
}) => {
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'mandatory' | 'preferred'>('all');
  const [verdictFilter, setVerdictFilter] = useState<'all' | EvidenceVerdict>('all');
  const [anonymizeHeaders, setAnonymizeHeaders] = useState(true);
  const [selectedCell, setSelectedCell] = useState<{
    candidate: CandidateRecord;
    comparison: RequirementComparison;
  } | null>(null);

  const evaluatedCandidates = useMemo(
    () => candidates.filter((c) => c.status === 'completed' && c.comparisons),
    [candidates]
  );

  const filteredRequirements = useMemo(() => {
    return jobDescription.requirements.filter((req) => {
      if (priorityFilter !== 'all' && req.priority !== priorityFilter) {
        return false;
      }
      if (verdictFilter !== 'all' && evaluatedCandidates.length > 0) {
        return evaluatedCandidates.some((c) =>
          c.comparisons?.some(
            (comp) =>
              comp.requirementId === req.id && comp.verdict === verdictFilter
          )
        );
      }
      return true;
    });
  }, [jobDescription.requirements, priorityFilter, verdictFilter, evaluatedCandidates]);

  if (evaluatedCandidates.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1018] p-12 text-center">
        <h1 className="font-display text-lg font-semibold text-white">
          Evidence Comparison Matrix
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
          No completed candidate evaluations yet. Upload resumes or run the fictional test suite from Batch & Queue to populate grounded comparisons.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & filter controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0D1018] p-5">
        <div>
          <h1 className="font-display text-lg font-semibold text-white">
            Evidence Comparison Matrix
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Source-grounded comparison of documented candidate qualifications against job requirements. Contact info is excluded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#07080D] p-1">
            {(['all', 'mandatory', 'preferred'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  priorityFilter === p
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter matrix by verdict"
            value={verdictFilter}
            onChange={(e) =>
              setVerdictFilter(e.target.value as 'all' | EvidenceVerdict)
            }
            className="rounded-lg border border-white/10 bg-[#07080D] px-3 py-1.5 text-xs text-slate-200 focus:border-violet-400 focus:outline-none"
          >
            <option value="all">All Verdicts</option>
            <option value="exact_match">Exact Match</option>
            <option value="related_skill_review">Related Skill (Review)</option>
            <option value="missing_information">Missing Information</option>
            <option value="unsupported_claim">Unsupported Claim</option>
          </select>

          <button
            type="button"
            onClick={() => setAnonymizeHeaders((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#07080D] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Eye className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            {anonymizeHeaders ? 'Blind Labels Active' : 'Showing Filenames'}
          </button>
        </div>
      </div>

      {/* Matrix table */}
      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0D1018]">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#090B11]">
              <th className="min-w-[260px] px-4 py-3 text-xs font-semibold text-slate-300">
                Job Requirement
              </th>
              <th className="w-28 px-4 py-3 text-xs font-semibold text-slate-300">
                Priority
              </th>
              {evaluatedCandidates.map((cand, idx) => (
                <th
                  key={cand.id}
                  className="min-w-[180px] px-4 py-3 text-xs font-semibold text-white"
                >
                  <button
                    type="button"
                    onClick={() => onInspectCandidate(cand.id)}
                    className="text-left hover:text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-400"
                  >
                    <div className="font-mono">
                      {anonymizeHeaders
                        ? `Candidate ${String(idx + 1).padStart(2, '0')}`
                        : cand.fileName}
                    </div>
                    <div className="mt-0.5 text-[11px] font-normal text-slate-400 tabular-nums">
                      {cand.comparisons?.filter((c) => c.verdict === 'exact_match')
                        .length || 0}{' '}
                      exact ·{' '}
                      {cand.comparisons?.filter(
                        (c) => c.verdict === 'related_skill_review'
                      ).length || 0}{' '}
                      review
                    </div>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {filteredRequirements.map((req) => (
              <tr key={req.id} className="hover:bg-white/[0.015]">
                <td className="px-4 py-3 align-top">
                  <div className="text-sm font-medium text-white">
                    {req.label}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {req.category}
                  </div>
                </td>
                <td className="px-4 py-3 align-top">
                  <span
                    className={`text-xs font-semibold capitalize ${
                      req.priority === 'mandatory'
                        ? 'text-amber-300'
                        : 'text-cyan-300'
                    }`}
                  >
                    {req.priority}
                  </span>
                </td>
                {evaluatedCandidates.map((cand) => {
                  const comp = cand.comparisons?.find(
                    (c) => c.requirementId === req.id
                  );
                  if (!comp) {
                    return (
                      <td
                        key={cand.id}
                        className="px-4 py-3 text-xs text-slate-500"
                      >
                        Not evaluated
                      </td>
                    );
                  }
                  const meta = VERDICT_META[comp.verdict];
                  const Icon = meta.Icon;
                  const isSelected =
                    selectedCell?.candidate.id === cand.id &&
                    selectedCell?.comparison.requirementId === req.id;

                  return (
                    <td key={cand.id} className="px-3 py-2.5 align-top">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCell({ candidate: cand, comparison: comp })
                        }
                        className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${meta.cellBg} ${
                          isSelected ? 'ring-2 ring-violet-400' : ''
                        }`}
                      >
                        <div
                          className={`flex items-center gap-1.5 text-xs font-semibold ${meta.textColor}`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{meta.shortLabel}</span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                          {comp.candidateEvidenceQuotes.length} quote(s)
                        </div>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected cell grounded evidence inspector */}
      {selectedCell && (
        <div className="rounded-xl border border-violet-500/30 bg-[#0D1018] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-3">
            <div>
              <div className="text-xs text-slate-400">
                <span>{selectedCell.candidate.fileName}</span>
                <span aria-hidden="true"> · </span>
                <span className="capitalize">
                  {selectedCell.comparison.priority} Requirement
                </span>
              </div>
              <h3 className="mt-1 font-display text-base font-semibold text-white">
                {selectedCell.comparison.requirementLabel}
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`text-xs font-semibold ${
                  VERDICT_META[selectedCell.comparison.verdict].textColor
                }`}
              >
                {VERDICT_META[selectedCell.comparison.verdict].label}
              </span>
              <button
                type="button"
                onClick={() => onInspectCandidate(selectedCell.candidate.id)}
                className="rounded-lg border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.12]"
              >
                Open Full Report
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-300">
                Evaluation Rationale
              </h4>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {selectedCell.comparison.rationale}
              </p>

              {selectedCell.comparison.missingDetails.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-xs font-semibold text-amber-300">
                    Missing Details
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-300">
                    {selectedCell.comparison.missingDetails.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedCell.comparison.reviewQuestions.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-xs font-semibold text-cyan-300">
                    Human Review Questions
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-300">
                    {selectedCell.comparison.reviewQuestions.map((q, i) => (
                      <li key={i}>• {q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-300">
                Source-Grounded Quotes
              </h4>
              {selectedCell.comparison.candidateEvidenceQuotes.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  No verbatim quotes documented for this requirement.
                </p>
              ) : (
                <div className="mt-2 space-y-2.5">
                  {selectedCell.comparison.candidateEvidenceQuotes.map(
                    (q, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-white/[0.08] bg-[#07080D] p-3"
                      >
                        <p className="font-mono text-xs leading-relaxed text-slate-200">
                          “{q.quote}”
                        </p>
                        <div className="mt-2 flex items-center gap-2 text-[11px]">
                          <span className="font-mono text-slate-400">
                            {q.sourceRef}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              q.verifiedInDocument
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }
                          >
                            {q.verifiedInDocument
                              ? 'Verified verbatim in document'
                              : 'Unverified quote'}
                          </span>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
