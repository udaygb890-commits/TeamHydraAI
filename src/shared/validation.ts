import path from 'node:path';
import {
  ALLOWED_EXTENSIONS,
  ContactInfo,
  ExtractedResumeRecord,
  MAX_BATCH_RESUMES,
  MAX_FILE_SIZE_BYTES,
  RequirementComparison,
  CandidateReport,
  ValidationConsistency,
} from './types';

export interface FileValidationResult {
  valid: boolean;
  extension?: 'pdf' | 'docx' | 'txt';
  error?: string;
}

export function validateResumeFile(
  fileName: string,
  sizeBytes: number
): FileValidationResult {
  const ext = path.extname(fileName || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    return {
      valid: false,
      error: `Unsupported file type "${ext || 'unknown'}". Allowed formats: PDF, DOCX, TXT.`,
    };
  }
  if (sizeBytes <= 0) {
    return {
      valid: false,
      error: `File "${fileName}" is empty (0 bytes).`,
    };
  }
  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File "${fileName}" exceeds the 10 MB limit.`,
    };
  }
  return {
    valid: true,
    extension: ext.slice(1) as 'pdf' | 'docx' | 'txt',
  };
}

export function validateBatchCapacity(
  existingCount: number,
  incomingCount: number
): { allowed: boolean; error?: string } {
  if (incomingCount <= 0) {
    return { allowed: false, error: 'Select at least one resume file to upload.' };
  }
  if (incomingCount > MAX_BATCH_RESUMES) {
    return {
      allowed: false,
      error: `Batch upload is limited to ${MAX_BATCH_RESUMES} resumes at once (received ${incomingCount}).`,
    };
  }
  if (existingCount + incomingCount > MAX_BATCH_RESUMES) {
    return {
      allowed: false,
      error: `Workspace holds up to ${MAX_BATCH_RESUMES} resumes. Delete existing documents before adding ${incomingCount} more (currently ${existingCount}).`,
    };
  }
  return { allowed: true };
}

/**
 * Strips explicit contact fields (email, phone, URLs, and identified candidate name)
 * from raw resume text before passing qualification evidence to comparison agents.
 */
export function redactContactInfoFromText(
  rawText: string,
  contactInfo: ContactInfo
): string {
  let redacted = rawText;

  const emailRegex = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  redacted = redacted.replace(emailRegex, '[REDACTED_EMAIL]');

  const phoneRegex = /(\+?\d{1,3}[\s.-]?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/g;
  redacted = redacted.replace(phoneRegex, '[REDACTED_PHONE]');

  const urlRegex = /https?:\/\/[^\s)]+/gi;
  redacted = redacted.replace(urlRegex, '[REDACTED_LINK]');

  if (contactInfo.fullName && contactInfo.fullName.trim().length >= 3) {
    const escaped = contactInfo.fullName
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRegex = new RegExp(`\\b${escaped}\\b`, 'gi');
    redacted = redacted.replace(nameRegex, '[CANDIDATE]');
  }

  return redacted;
}

/**
 * Normalizes whitespace and punctuation for deterministic quote grounding checks.
 */
export function normalizeForGrounding(input: string): string {
  return input
    .toLowerCase()
    .replace(/\[page\s+\d+\]|\[line\s+\d+\]|\[s\d+\]/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isQuoteGroundedInDocument(
  quote: string,
  documentText: string
): boolean {
  const normQuote = normalizeForGrounding(quote);
  if (normQuote.length < 4) return false;
  const normDoc = normalizeForGrounding(documentText);
  if (normDoc.includes(normQuote)) {
    return true;
  }

  // Fallback for multi-clause quotes: check if at least 75% of meaningful tokens appear sequentially
  const quoteTokens = normQuote.split(' ').filter((t) => t.length > 2);
  if (quoteTokens.length < 3) return false;
  let docIndex = 0;
  let matched = 0;
  for (const token of quoteTokens) {
    const foundAt = normDoc.indexOf(token, docIndex);
    if (foundAt !== -1) {
      matched++;
      docIndex = foundAt + token.length;
    }
  }
  return matched / quoteTokens.length >= 0.75;
}

/**
 * Deterministically validates report consistency against the extracted resume record
 * and requirement comparison records.
 */
export function auditReportConsistency(
  report: Omit<CandidateReport, 'validationConsistency'>,
  extraction: ExtractedResumeRecord,
  comparisons: RequirementComparison[],
  sourceText: string
): ValidationConsistency {
  const issues: string[] = [];

  if (report.extractedQualifications.skillsCount !== extraction.skills.length) {
    issues.push(
      `Skill count mismatch: report lists ${report.extractedQualifications.skillsCount}, extraction contains ${extraction.skills.length}.`
    );
  }
  if (
    report.extractedQualifications.experienceCount !== extraction.experience.length
  ) {
    issues.push(
      `Experience count mismatch: report lists ${report.extractedQualifications.experienceCount}, extraction contains ${extraction.experience.length}.`
    );
  }
  if (
    report.extractedQualifications.educationCount !== extraction.education.length
  ) {
    issues.push(
      `Education count mismatch: report lists ${report.extractedQualifications.educationCount}, extraction contains ${extraction.education.length}.`
    );
  }
  if (report.matchedRequirements.length !== comparisons.length) {
    issues.push(
      `Requirement comparison count mismatch: report lists ${report.matchedRequirements.length}, comparison stage produced ${comparisons.length}.`
    );
  }

  let verifiedQuoteCount = 0;
  let totalQuoteCount = 0;

  for (const comp of comparisons) {
    for (const q of comp.candidateEvidenceQuotes) {
      totalQuoteCount++;
      const grounded = isQuoteGroundedInDocument(q.quote, sourceText);
      if (grounded) {
        verifiedQuoteCount++;
      } else {
        issues.push(
          `Ungrounded evidence quote for requirement "${comp.requirementLabel}": "${q.quote.slice(0, 80)}"`
        );
      }
    }
    if (
      comp.verdict === 'exact_match' &&
      comp.candidateEvidenceQuotes.length === 0
    ) {
      issues.push(
        `Requirement "${comp.requirementLabel}" is marked exact_match without supporting source quotes.`
      );
    }
  }

  if (
    extraction.missingFields.length > 0 &&
    report.missingInformation.length === 0
  ) {
    issues.push(
      'Extraction flagged missing fields, but report missingInformation is empty.'
    );
  }

  return {
    passed: issues.length === 0,
    issues,
    verifiedQuoteCount,
    totalQuoteCount,
    checkedAt: new Date().toISOString(),
  };
}
