import {
  BenchmarkDataset,
  CandidateRecord,
  EvidenceVerdict,
  EvidenceVerdictSchema,
  GroundTruthAnnotation,
} from './types';
import { normalizeSkillName } from './skillNormalizer';

export interface PerCandidateBenchmarkResult {
  fileName: string;
  matchedCandidateId: string | null;
  status: string;
  fieldAccuracy: number | null;
  skillPrecision: number | null;
  skillRecall: number | null;
  skillF1: number | null;
  missingInfoPrecision: number | null;
  missingInfoRecall: number | null;
  consistencyPassed: boolean | null;
  latencyMs: number | null;
  referenceRank: number | null;
  systemRank: number | null;
}

export interface BenchmarkMetricsReport {
  datasetId: string;
  datasetName: string;
  source: 'organiser_benchmark' | 'synthetic_test';
  totalAnnotated: number;
  matchedEvaluated: number;
  fieldExtractionAccuracy: number | null;
  skillPrecision: number | null;
  skillRecall: number | null;
  skillF1: number | null;
  missingInfoPrecision: number | null;
  missingInfoRecall: number | null;
  reportConsistencyRate: number | null;
  batchSuccessRate: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  spearmanCorrelation: number | null;
  kendallTau: number | null;
  rankingSampleSize: number;
  rows: PerCandidateBenchmarkResult[];
}

function normalizeFileKey(name: string): string {
  return name.trim().toLowerCase();
}

function normalizeMissingTerm(term: string): string {
  return term
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function missingTermMatches(predicted: string, expected: string): boolean {
  const p = normalizeMissingTerm(predicted);
  const e = normalizeMissingTerm(expected);
  if (!p || !e) return false;
  if (p.includes(e) || e.includes(p)) return true;
  const eTokens = e.split(' ').filter((t) => t.length > 2);
  if (eTokens.length === 0) return false;
  const overlap = eTokens.filter((t) => p.includes(t)).length;
  return overlap / eTokens.length >= 0.6;
}

function computeAverageRanks(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

/**
 * Exact Spearman rank correlation coefficient with tie handling.
 * Returns null if fewer than 2 paired points or zero variance.
 */
export function computeSpearmanCorrelation(
  x: number[],
  y: number[]
): number | null {
  if (x.length !== y.length || x.length < 2) return null;
  const rx = computeAverageRanks(x);
  const ry = computeAverageRanks(y);
  const n = x.length;
  const meanX = rx.reduce((s, v) => s + v, 0) / n;
  const meanY = ry.reduce((s, v) => s + v, 0) / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX === 0 || varY === 0) return null;
  return cov / Math.sqrt(varX * varY);
}

/**
 * Exact Kendall tau-b correlation coefficient with tie adjustments.
 * Returns null if fewer than 2 paired points or all values tied.
 */
export function computeKendallTau(x: number[], y: number[]): number | null {
  if (x.length !== y.length || x.length < 2) return null;
  const n = x.length;
  let concordant = 0;
  let discordant = 0;
  let tiesX = 0;
  let tiesY = 0;

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = x[i] - x[j];
      const dy = y[i] - y[j];
      if (dx === 0 && dy === 0) {
        tiesX++;
        tiesY++;
      } else if (dx === 0) {
        tiesX++;
      } else if (dy === 0) {
        tiesY++;
      } else if (dx * dy > 0) {
        concordant++;
      } else {
        discordant++;
      }
    }
  }

  const totalPairs = (n * (n - 1)) / 2;
  const denom = Math.sqrt((totalPairs - tiesX) * (totalPairs - tiesY));
  if (denom === 0) return null;
  return (concordant - discordant) / denom;
}

/**
 * Evidence-based deterministic ordering score used strictly for comparing
 * against externally supplied organiser reference rankings when requested.
 */
function computeEvidenceOrderingScore(cand: CandidateRecord): number {
  const comps = cand.comparisons || [];
  let score = 0;
  for (const comp of comps) {
    const effectiveVerdict = comp.reviewerOverride?.verdict || comp.verdict;
    const weight = comp.priority === 'mandatory' ? 3 : 1;
    if (effectiveVerdict === 'exact_match') score += 10 * weight;
    else if (effectiveVerdict === 'related_skill_review') score += 4 * weight;
    else if (effectiveVerdict === 'unsupported_claim') score -= 2 * weight;
  }
  return score;
}

/**
 * Evaluates actual measured benchmark metrics against real CandidateRecords.
 * Never fabricates or extrapolates results when candidates are missing/unprocessed.
 */
export function evaluateBenchmark(
  dataset: BenchmarkDataset,
  candidates: CandidateRecord[]
): BenchmarkMetricsReport {
  const byFileName = new Map<string, CandidateRecord>();
  for (const c of candidates) {
    byFileName.set(normalizeFileKey(c.fileName), c);
  }

  let totalFieldChecks = 0;
  let passedFieldChecks = 0;

  let skillTP = 0;
  let skillFP = 0;
  let skillFN = 0;

  let missingTP = 0;
  let missingFP = 0;
  let missingFN = 0;

  let consistencyChecked = 0;
  let consistencyPassedCount = 0;

  const latencies: number[] = [];
  const rows: PerCandidateBenchmarkResult[] = [];
  const rankablePairs: Array<{
    rowIndex: number;
    referenceRank: number;
    systemScore: number;
  }> = [];

  let matchedCount = 0;
  let matchedCompletedCount = 0;

  for (const ann of dataset.annotations) {
    const cand = byFileName.get(normalizeFileKey(ann.fileName));
    if (!cand) {
      rows.push({
        fileName: ann.fileName,
        matchedCandidateId: null,
        status: 'not_uploaded',
        fieldAccuracy: null,
        skillPrecision: null,
        skillRecall: null,
        skillF1: null,
        missingInfoPrecision: null,
        missingInfoRecall: null,
        consistencyPassed: null,
        latencyMs: null,
        referenceRank: ann.referenceRank ?? null,
        systemRank: null,
      });
      continue;
    }

    matchedCount++;
    if (cand.status === 'completed') matchedCompletedCount++;

    if (cand.executionMetrics?.totalDurationMs !== undefined) {
      latencies.push(cand.executionMetrics.totalDurationMs);
    }

    // 1. Field-level extraction accuracy
    let rowFieldTotal = 0;
    let rowFieldCorrect = 0;
    if (cand.extraction) {
      if (ann.expectedEmail !== undefined) {
        rowFieldTotal++;
        const actualEmail = (cand.contactInfo.email || '').trim().toLowerCase() || null;
        const expectedEmail = (ann.expectedEmail || '').trim().toLowerCase() || null;
        if (actualEmail === expectedEmail) rowFieldCorrect++;
      }
      if (typeof ann.expectedExperienceCount === 'number') {
        rowFieldTotal++;
        if (cand.extraction.experience.length === ann.expectedExperienceCount) {
          rowFieldCorrect++;
        }
      }
      if (typeof ann.expectedEducationCount === 'number') {
        rowFieldTotal++;
        if (cand.extraction.education.length === ann.expectedEducationCount) {
          rowFieldCorrect++;
        }
      }
      if (ann.expectedRequirementVerdicts && cand.comparisons) {
        for (const [reqId, expectedVerdict] of Object.entries(
          ann.expectedRequirementVerdicts
        )) {
          const found = cand.comparisons.find((c) => c.requirementId === reqId);
          if (found) {
            rowFieldTotal++;
            const actual = found.reviewerOverride?.verdict || found.verdict;
            if (actual === expectedVerdict) rowFieldCorrect++;
          }
        }
      }
    }
    totalFieldChecks += rowFieldTotal;
    passedFieldChecks += rowFieldCorrect;

    // 2. Skill matching precision, recall, F1
    let rowSkillPrec: number | null = null;
    let rowSkillRec: number | null = null;
    let rowSkillF1: number | null = null;

    if (cand.extraction && ann.expectedSkills.length > 0) {
      const expectedSet = new Set(
        ann.expectedSkills.map(normalizeSkillName).filter(Boolean)
      );
      const predictedSet = new Set(
        cand.extraction.skills.map((s) => normalizeSkillName(s.name)).filter(Boolean)
      );

      let tp = 0;
      for (const s of predictedSet) {
        if (expectedSet.has(s)) tp++;
      }
      const fp = predictedSet.size - tp;
      const fn = expectedSet.size - tp;
      skillTP += tp;
      skillFP += fp;
      skillFN += fn;

      rowSkillPrec = predictedSet.size > 0 ? tp / predictedSet.size : 0;
      rowSkillRec = expectedSet.size > 0 ? tp / expectedSet.size : 0;
      rowSkillF1 =
        rowSkillPrec + rowSkillRec > 0
          ? (2 * rowSkillPrec * rowSkillRec) / (rowSkillPrec + rowSkillRec)
          : 0;
    }

    // 3. Missing-information detection precision & recall
    let rowMissPrec: number | null = null;
    let rowMissRec: number | null = null;
    if (
      cand.report &&
      Array.isArray(ann.expectedMissingFields) &&
      ann.expectedMissingFields.length > 0
    ) {
      const predictedMissing = cand.report.missingInformation;
      const expectedMissing = ann.expectedMissingFields;

      let matchedExpected = 0;
      for (const exp of expectedMissing) {
        if (predictedMissing.some((pred) => missingTermMatches(pred, exp))) {
          matchedExpected++;
        }
      }
      let matchedPredicted = 0;
      for (const pred of predictedMissing) {
        if (expectedMissing.some((exp) => missingTermMatches(pred, exp))) {
          matchedPredicted++;
        }
      }

      const tp = matchedExpected;
      const fn = expectedMissing.length - matchedExpected;
      const fp = Math.max(0, predictedMissing.length - matchedPredicted);
      missingTP += tp;
      missingFN += fn;
      missingFP += fp;

      rowMissRec = expectedMissing.length > 0 ? tp / expectedMissing.length : 1;
      rowMissPrec =
        predictedMissing.length > 0
          ? matchedPredicted / predictedMissing.length
          : 0;
    }

    // 4. Report consistency
    const consistencyPassed = cand.report
      ? cand.report.validationConsistency.passed
      : null;
    if (consistencyPassed !== null) {
      consistencyChecked++;
      if (consistencyPassed) consistencyPassedCount++;
    }

    const rowIndex = rows.length;
    rows.push({
      fileName: ann.fileName,
      matchedCandidateId: cand.id,
      status: cand.status,
      fieldAccuracy:
        rowFieldTotal > 0 ? rowFieldCorrect / rowFieldTotal : null,
      skillPrecision: rowSkillPrec,
      skillRecall: rowSkillRec,
      skillF1: rowSkillF1,
      missingInfoPrecision: rowMissPrec,
      missingInfoRecall: rowMissRec,
      consistencyPassed,
      latencyMs: cand.executionMetrics?.totalDurationMs ?? null,
      referenceRank: ann.referenceRank ?? null,
      systemRank: null,
    });

    if (
      typeof ann.referenceRank === 'number' &&
      cand.status === 'completed' &&
      cand.comparisons &&
      cand.comparisons.length > 0
    ) {
      rankablePairs.push({
        rowIndex,
        referenceRank: ann.referenceRank,
        systemScore: computeEvidenceOrderingScore(cand),
      });
    }
  }

  // Assign deterministic 1..K system ranks (higher score -> rank 1) for rank correlation
  let spearmanCorrelation: number | null = null;
  let kendallTau: number | null = null;
  if (rankablePairs.length >= 2) {
    const sortedBySystem = [...rankablePairs].sort(
      (a, b) => b.systemScore - a.systemScore
    );
    const systemRankByRow = new Map<number, number>();
    sortedBySystem.forEach((item, idx) => {
      systemRankByRow.set(item.rowIndex, idx + 1);
      rows[item.rowIndex].systemRank = idx + 1;
    });

    const refRanks = rankablePairs.map((p) => p.referenceRank);
    const sysRanks = rankablePairs.map(
      (p) => systemRankByRow.get(p.rowIndex) || 1
    );
    spearmanCorrelation = computeSpearmanCorrelation(refRanks, sysRanks);
    kendallTau = computeKendallTau(refRanks, sysRanks);
  }

  const skillPrecision =
    skillTP + skillFP > 0 ? skillTP / (skillTP + skillFP) : null;
  const skillRecall =
    skillTP + skillFN > 0 ? skillTP / (skillTP + skillFN) : null;
  const skillF1 =
    skillPrecision !== null &&
    skillRecall !== null &&
    skillPrecision + skillRecall > 0
      ? (2 * skillPrecision * skillRecall) / (skillPrecision + skillRecall)
      : null;

  const missingInfoPrecision =
    missingTP + missingFP > 0 ? missingTP / (missingTP + missingFP) : null;
  const missingInfoRecall =
    missingTP + missingFN > 0 ? missingTP / (missingTP + missingFN) : null;

  const sortedLatencies = [...latencies].sort((a, b) => a - b);
  const avgLatencyMs =
    sortedLatencies.length > 0
      ? Math.round(
          sortedLatencies.reduce((s, v) => s + v, 0) / sortedLatencies.length
        )
      : null;
  const p95LatencyMs =
    sortedLatencies.length > 0
      ? sortedLatencies[
          Math.min(
            sortedLatencies.length - 1,
            Math.floor(sortedLatencies.length * 0.95)
          )
        ]
      : null;

  return {
    datasetId: dataset.id,
    datasetName: dataset.name,
    source: dataset.source,
    totalAnnotated: dataset.annotations.length,
    matchedEvaluated: matchedCount,
    fieldExtractionAccuracy:
      totalFieldChecks > 0 ? passedFieldChecks / totalFieldChecks : null,
    skillPrecision,
    skillRecall,
    skillF1,
    missingInfoPrecision,
    missingInfoRecall,
    reportConsistencyRate:
      consistencyChecked > 0
        ? consistencyPassedCount / consistencyChecked
        : null,
    batchSuccessRate:
      matchedCount > 0 ? matchedCompletedCount / matchedCount : null,
    avgLatencyMs,
    p95LatencyMs,
    spearmanCorrelation,
    kendallTau,
    rankingSampleSize: rankablePairs.length,
    rows,
  };
}

/**
 * Parses organiser-provided JSON annotations into validated GroundTruthAnnotation[].
 */
export function parseGroundTruthJson(raw: string): GroundTruthAnnotation[] {
  const parsed = JSON.parse(raw) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { annotations?: unknown }).annotations)
      ? (parsed as { annotations: unknown[] }).annotations
      : null;

  if (!arr || arr.length === 0) {
    throw new Error(
      'JSON must be a non-empty array of annotations or an object with an "annotations" array.'
    );
  }

  return arr.map((item, idx) => {
    const obj = item as Record<string, unknown>;
    const fileName = String(obj.fileName || obj.file_name || '').trim();
    if (!fileName) {
      throw new Error(`Annotation at index ${idx} is missing "fileName".`);
    }

    const expectedSkills = Array.isArray(obj.expectedSkills)
      ? obj.expectedSkills.map((s) => String(s).trim()).filter(Boolean)
      : typeof obj.expectedSkills === 'string'
        ? obj.expectedSkills
            .split(/[;|,]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const expectedMissingFields = Array.isArray(obj.expectedMissingFields)
      ? obj.expectedMissingFields.map((s) => String(s).trim()).filter(Boolean)
      : undefined;

    let expectedRequirementVerdicts: Record<string, EvidenceVerdict> | undefined;
    if (
      obj.expectedRequirementVerdicts &&
      typeof obj.expectedRequirementVerdicts === 'object'
    ) {
      expectedRequirementVerdicts = {};
      for (const [reqId, val] of Object.entries(
        obj.expectedRequirementVerdicts as Record<string, unknown>
      )) {
        const parsedVerdict = EvidenceVerdictSchema.safeParse(val);
        if (parsedVerdict.success) {
          expectedRequirementVerdicts[reqId] = parsedVerdict.data;
        }
      }
    }

    return {
      fileName,
      expectedSkills,
      expectedExperienceCount:
        typeof obj.expectedExperienceCount === 'number'
          ? obj.expectedExperienceCount
          : undefined,
      expectedEducationCount:
        typeof obj.expectedEducationCount === 'number'
          ? obj.expectedEducationCount
          : undefined,
      expectedEmail:
        obj.expectedEmail === null
          ? null
          : typeof obj.expectedEmail === 'string'
            ? obj.expectedEmail
            : undefined,
      expectedMissingFields,
      expectedRequirementVerdicts,
      referenceRank:
        typeof obj.referenceRank === 'number' ? obj.referenceRank : undefined,
    };
  });
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses organiser-provided CSV ground-truth annotations.
 * Expected columns: fileName, expectedSkills (semicolon or pipe separated),
 * expectedExperienceCount, expectedEducationCount, expectedEmail,
 * expectedMissingFields (semicolon or pipe separated), referenceRank
 */
export function parseGroundTruthCsv(raw: string): GroundTruthAnnotation[] {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one annotation row.');
  }

  const headers = splitCsvLine(lines[0]).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, '')
  );
  const col = (names: string[]) =>
    headers.findIndex((h) => names.includes(h));

  const fileIdx = col(['filename', 'file', 'document', 'documentname']);
  if (fileIdx === -1) {
    throw new Error('CSV header must include a "fileName" column.');
  }
  const skillsIdx = col(['expectedskills', 'skills']);
  const expIdx = col(['expectedexperiencecount', 'experiencecount', 'roles']);
  const eduIdx = col(['expectededucationcount', 'educationcount']);
  const emailIdx = col(['expectedemail', 'email']);
  const missingIdx = col(['expectedmissingfields', 'missingfields', 'missing']);
  const rankIdx = col(['referencerank', 'rank']);

  const annotations: GroundTruthAnnotation[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = splitCsvLine(lines[r]);
    const fileName = (cells[fileIdx] || '').trim();
    if (!fileName) continue;

    const splitList = (val: string | undefined) =>
      (val || '')
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean);

    const parseOptNum = (val: string | undefined) => {
      if (!val || !val.trim()) return undefined;
      const n = Number(val.trim());
      return Number.isFinite(n) ? n : undefined;
    };

    const rawEmail = emailIdx !== -1 ? cells[emailIdx] : undefined;

    annotations.push({
      fileName,
      expectedSkills: skillsIdx !== -1 ? splitList(cells[skillsIdx]) : [],
      expectedExperienceCount:
        expIdx !== -1 ? parseOptNum(cells[expIdx]) : undefined,
      expectedEducationCount:
        eduIdx !== -1 ? parseOptNum(cells[eduIdx]) : undefined,
      expectedEmail:
        emailIdx !== -1
          ? rawEmail && rawEmail.toLowerCase() !== 'null'
            ? rawEmail.trim()
            : null
          : undefined,
      expectedMissingFields:
        missingIdx !== -1 && cells[missingIdx]
          ? splitList(cells[missingIdx])
          : undefined,
      referenceRank: rankIdx !== -1 ? parseOptNum(cells[rankIdx]) : undefined,
    });
  }

  if (annotations.length === 0) {
    throw new Error('No valid annotation rows found in CSV.');
  }

  return annotations;
}
