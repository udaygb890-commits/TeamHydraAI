import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditReportConsistency,
  isQuoteGroundedInDocument,
  redactContactInfoFromText,
  validateBatchCapacity,
  validateResumeFile,
} from './validation';
import { ExtractedResumeRecord, RequirementComparison } from './types';

test('validateResumeFile accepts pdf, docx, txt within size limits', () => {
  assert.equal(validateResumeFile('candidate_a.pdf', 1024).valid, true);
  assert.equal(validateResumeFile('candidate_b.DOCX', 2048).extension, 'docx');
  assert.equal(validateResumeFile('candidate_c.txt', 500).extension, 'txt');
});

test('validateResumeFile rejects unsupported extensions and empty files', () => {
  const exeResult = validateResumeFile('payload.exe', 1024);
  assert.equal(exeResult.valid, false);
  const emptyResult = validateResumeFile('empty.txt', 0);
  assert.equal(emptyResult.valid, false);
});

test('validateBatchCapacity enforces maximum of 20 simultaneous resumes', () => {
  assert.equal(validateBatchCapacity(0, 20).allowed, true);
  assert.equal(validateBatchCapacity(15, 6).allowed, false);
  assert.equal(validateBatchCapacity(0, 21).allowed, false);
});

test('redactContactInfoFromText isolates PII before qualification comparison', () => {
  const raw =
    'Elena Vance\nEmail: elena.vance@example.org\nPhone: +1-555-019-2834\nGitHub: https://github.com/elenavance\nBuilt distributed TypeScript services.';
  const redacted = redactContactInfoFromText(raw, {
    fullName: 'Elena Vance',
    email: 'elena.vance@example.org',
    phone: '+1-555-019-2834',
    location: null,
    links: ['https://github.com/elenavance'],
    isolationNote: 'Isolated from comparison',
  });

  assert.equal(redacted.includes('Elena Vance'), false);
  assert.equal(redacted.includes('elena.vance@example.org'), false);
  assert.equal(redacted.includes('555-019-2834'), false);
  assert.equal(redacted.includes('https://github.com'), false);
  assert.equal(redacted.includes('Built distributed TypeScript services'), true);
});

test('isQuoteGroundedInDocument verifies verbatim and normalized quotes', () => {
  const doc =
    '[Page 1] Senior Backend Engineer at Northstar Labs (2021-2025). Designed PostgreSQL schemas and Node.js microservices.';
  assert.equal(
    isQuoteGroundedInDocument(
      'Designed PostgreSQL schemas and Node.js microservices',
      doc
    ),
    true
  );
  assert.equal(
    isQuoteGroundedInDocument(
      'Led 50-person Kubernetes platform migration at Acme',
      doc
    ),
    false
  );
});

test('auditReportConsistency catches ungrounded quotes and count mismatches', () => {
  const extraction: ExtractedResumeRecord = {
    documentLabel: 'FICTIONAL_CANDIDATE_01',
    summaryOfDocumentedScope: 'Backend Node.js work.',
    skills: [
      {
        name: 'Node.js',
        category: 'Runtime',
        proficiencyEvidence: '4 years production APIs',
        sourceRef: 'Page 1',
        sourceQuote: 'Built Node.js APIs',
      },
    ],
    experience: [],
    education: [],
    certifications: [],
    missingFields: ['Graduation year'],
    unsupportedOrVagueClaims: [],
    sourceReferences: [{ refId: 'S1', excerpt: 'Built Node.js APIs' }],
    contentHash: 'abc123',
    validatedAt: '2026-01-01T00:00:00.000Z',
  };

  const comparisons: RequirementComparison[] = [
    {
      requirementId: 'req_1',
      requirementLabel: 'Node.js experience',
      priority: 'mandatory',
      verdict: 'exact_match',
      rationale: 'Documented directly.',
      candidateEvidenceQuotes: [
        {
          quote: 'Built Node.js APIs',
          sourceRef: 'Page 1',
          verifiedInDocument: true,
        },
      ],
      missingDetails: [],
      reviewQuestions: [],
    },
  ];

  const validAudit = auditReportConsistency(
    {
      candidateId: 'c1',
      documentName: 'resume.txt',
      generatedAt: '2026-01-01T00:00:00.000Z',
      executiveSummary: 'Grounded summary.',
      extractedQualifications: {
        skillsCount: 1,
        experienceCount: 0,
        educationCount: 0,
        highlights: ['Node.js'],
      },
      documentedExperience: [],
      matchedRequirements: comparisons,
      missingInformation: ['Graduation year'],
      uncertainties: [],
      sourceReferences: [{ refId: 'S1', excerpt: 'Built Node.js APIs' }],
    },
    extraction,
    comparisons,
    'Built Node.js APIs for billing.'
  );
  assert.equal(validAudit.passed, true);
  assert.equal(validAudit.verifiedQuoteCount, 1);

  const badAudit = auditReportConsistency(
    {
      candidateId: 'c1',
      documentName: 'resume.txt',
      generatedAt: '2026-01-01T00:00:00.000Z',
      executiveSummary: 'Summary.',
      extractedQualifications: {
        skillsCount: 99,
        experienceCount: 0,
        educationCount: 0,
        highlights: [],
      },
      documentedExperience: [],
      matchedRequirements: comparisons,
      missingInformation: [],
      uncertainties: [],
      sourceReferences: [],
    },
    extraction,
    comparisons,
    'Built Node.js APIs for billing.'
  );
  assert.equal(badAudit.passed, false);
  assert.ok(badAudit.issues.length >= 2);
});
