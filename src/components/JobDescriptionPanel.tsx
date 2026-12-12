import React, { useEffect, useState } from 'react';
import { Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { JobDescriptionSpec, JobRequirement } from '../shared/types';

interface JobDescriptionPanelProps {
  jobDescription: JobDescriptionSpec;
  candidateCount: number;
  isRunning: boolean;
  onSaveJobDescription: (jd: JobDescriptionSpec) => Promise<void>;
  onExtractRequirements: (rawText: string, title: string) => Promise<void>;
  onReevaluateWithReuse: () => Promise<void>;
}

export const JobDescriptionPanel: React.FC<JobDescriptionPanelProps> = ({
  jobDescription,
  candidateCount,
  isRunning,
  onSaveJobDescription,
  onExtractRequirements,
  onReevaluateWithReuse,
}) => {
  const [title, setTitle] = useState(jobDescription.title);
  const [rawText, setRawText] = useState(jobDescription.rawText);
  const [requirements, setRequirements] = useState<JobRequirement[]>(
    jobDescription.requirements
  );
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setTitle(jobDescription.title);
    setRawText(jobDescription.rawText);
    setRequirements(jobDescription.requirements);
    setDirty(false);
  }, [jobDescription]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveJobDescription({
        ...jobDescription,
        title,
        rawText,
        requirements,
        updatedAt: new Date().toISOString(),
      });
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExtract = async () => {
    setExtracting(true);
    try {
      await onExtractRequirements(rawText, title);
      setDirty(false);
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveAndReevaluate = async () => {
    if (dirty) {
      await handleSave();
    }
    await onReevaluateWithReuse();
  };

  const updateRequirement = (
    idx: number,
    patch: Partial<JobRequirement>
  ) => {
    setRequirements((prev) =>
      prev.map((req, i) => (i === idx ? { ...req, ...patch } : req))
    );
    setDirty(true);
  };

  const addRequirement = (priority: 'mandatory' | 'preferred') => {
    const nextIdx = requirements.length + 1;
    setRequirements((prev) => [
      ...prev,
      {
        id: `req_${Date.now().toString(36)}_${nextIdx}`,
        label: 'New requirement',
        category: 'Technical',
        priority,
        evidenceCriteria: 'Specify observable document evidence required.',
      },
    ]);
    setDirty(true);
  };

  const removeRequirement = (idx: number) => {
    setRequirements((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  };

  const mandatoryCount = requirements.filter(
    (r) => r.priority === 'mandatory'
  ).length;
  const preferredCount = requirements.filter(
    (r) => r.priority === 'preferred'
  ).length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Raw Job Description editor */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1018] p-5 lg:col-span-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-semibold text-white">
              Job Description Workspace
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Edit job text or extract requirements, then re-evaluate cached resumes without re-uploading.
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="jd-title-input"
              className="block text-xs font-medium text-slate-300"
            >
              Role Title
            </label>
            <input
              id="jd-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#07080D] px-3 py-2 text-sm text-white focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="jd-raw-textarea"
              className="block text-xs font-medium text-slate-300"
            >
              Job Description Source Text
            </label>
            <textarea
              id="jd-raw-textarea"
              rows={14}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setDirty(true);
              }}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#07080D] p-3 text-xs leading-relaxed text-slate-200 focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleExtract()}
              disabled={extracting || rawText.trim().length < 20}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:opacity-40 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {extracting ? 'Extracting via LLM...' : 'Extract Requirements'}
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !dirty}
              className="rounded-lg border border-white/10 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] disabled:opacity-40 whitespace-nowrap"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>

      {/* Extracted Mandatory vs Preferred Qualifications */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D1018] p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Structured Qualifications
            </h2>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 tabular-nums">
              <span className="text-amber-300">{mandatoryCount} Mandatory</span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300">{preferredCount} Preferred</span>
              <span aria-hidden="true">·</span>
              <span>{requirements.length} Total</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => addRequirement('mandatory')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Mandatory
            </button>
            <button
              type="button"
              onClick={() => addRequirement('preferred')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Preferred
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAndReevaluate()}
              disabled={candidateCount === 0 || isRunning}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-slate-500 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Re-evaluate Existing Resumes
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {requirements.map((req, idx) => (
            <div
              key={req.id}
              className="rounded-lg border border-white/[0.08] bg-[#07080D] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-1 items-center gap-2">
                  <select
                    aria-label={`Priority for ${req.label}`}
                    value={req.priority}
                    onChange={(e) =>
                      updateRequirement(idx, {
                        priority: e.target.value as 'mandatory' | 'preferred',
                      })
                    }
                    className={`rounded-md border px-2 py-1 text-xs font-semibold focus:outline-none ${
                      req.priority === 'mandatory'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                        : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
                    }`}
                  >
                    <option value="mandatory">Mandatory</option>
                    <option value="preferred">Preferred</option>
                  </select>

                  <input
                    type="text"
                    aria-label={`Category for requirement ${idx + 1}`}
                    value={req.category}
                    onChange={(e) =>
                      updateRequirement(idx, { category: e.target.value })
                    }
                    className="w-36 rounded-md border border-white/10 bg-[#0D1018] px-2.5 py-1 text-xs text-slate-300 focus:border-violet-400 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => removeRequirement(idx)}
                  aria-label={`Remove requirement ${req.label}`}
                  className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-2.5 space-y-2">
                <input
                  type="text"
                  aria-label={`Label for requirement ${idx + 1}`}
                  value={req.label}
                  onChange={(e) =>
                    updateRequirement(idx, { label: e.target.value })
                  }
                  className="w-full rounded-md border border-white/10 bg-[#0D1018] px-3 py-1.5 text-sm font-medium text-white focus:border-violet-400 focus:outline-none"
                />
                <input
                  type="text"
                  aria-label={`Evidence criteria for requirement ${idx + 1}`}
                  value={req.evidenceCriteria}
                  onChange={(e) =>
                    updateRequirement(idx, { evidenceCriteria: e.target.value })
                  }
                  className="w-full rounded-md border border-white/[0.06] bg-[#0D1018]/60 px-3 py-1.5 text-xs text-slate-400 focus:border-violet-400 focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
