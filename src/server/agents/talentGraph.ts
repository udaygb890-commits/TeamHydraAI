import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { z } from 'zod';
import {
  AGENT_LABELS,
  AgentId,
  CandidateRecord,
  CandidateReport,
  ContactInfo,
  ContactInfoSchema,
  DocumentedExperienceSchema,
  DocumentedProjectSchema,
  DocumentedSkillSchema,
  EducationRecordSchema,
  EvidenceVerdictSchema,
  ExecutionEvent,
  ExecutionMetrics,
  ExtractedResumeRecord,
  FeedbackLoopRecord,
  FieldStatusEntrySchema,
  JobDescriptionSpec,
  JobRequirement,
  JobRequirementSchema,
  RequirementComparison,
  SkillMatchItem,
  SkillMatchItemSchema,
  ValidationConsistency,
} from '../../shared/types';
import { isQuoteGroundedInDocument } from '../../shared/validation';
import {
  deduplicateExtractedSkills,
  detectCanonicalSkillsInText,
  findRelatedCanonicalSkills,
  normalizeSkillName,
  validateEmailAddress,
} from '../../shared/skillNormalizer';
import { invokeStructuredModel } from '../llm/providerClient';
import { createAgentTools } from './tools';

export const MAX_VALIDATION_FEEDBACK_RETRIES = 2;

export type EventEmitFn = (
  event: Omit<ExecutionEvent, 'id' | 'timestamp'>
) => void;

/**
 * Pure bounded feedback-loop decision function for Report & Validation Agent (Agent 4).
 * Decides whether to terminate, request targeted re-extraction (Agent 1), or
 * request targeted skill/evidence re-verification (Agent 2 -> Agent 3).
 * Strictly bounded by MAX_VALIDATION_FEEDBACK_RETRIES to prevent infinite loops.
 */
export function decideValidationFeedbackRoute(params: {
  validation: ValidationConsistency;
  extraction: ExtractedResumeRecord;
  rawTextLength: number;
  validationRetries: number;
  maxRetries?: number;
}): {
  action: 'complete' | 'retry_extraction' | 'retry_skill_verification';
  reason?: string;
} {
  const maxRetries = params.maxRetries ?? MAX_VALIDATION_FEEDBACK_RETRIES;
  if (params.validation.passed) {
    return { action: 'complete' };
  }
  if (params.validationRetries >= maxRetries) {
    return { action: 'complete' };
  }

  const joinedIssues = params.validation.issues.join(' | ').toLowerCase();

  // Trigger targeted re-extraction if extraction missed core structure or missing-field alignment
  const extractionEmptyOnSubstantialDoc =
    params.rawTextLength > 250 &&
    params.extraction.skills.length === 0 &&
    params.extraction.experience.length === 0;
  const extractionMismatch =
    joinedIssues.includes('skill count mismatch') ||
    joinedIssues.includes('experience count mismatch') ||
    joinedIssues.includes('missing fields');

  if (extractionEmptyOnSubstantialDoc || extractionMismatch) {
    return {
      action: 'retry_extraction',
      reason:
        params.validation.issues[0] ||
        'Extraction yielded incomplete structured fields relative to source length.',
    };
  }

  // Otherwise route to Skill Matching -> Evidence Comparison for targeted quote/verdict verification
  return {
    action: 'retry_skill_verification',
    reason:
      params.validation.issues[0] ||
      'Report consistency audit flagged ungrounded quotes or unsupported exact matches.',
  };
}

// Structured LLM output schemas for each agent
const Agent1ExtractionOutputSchema = z.object({
  contactInfo: z.object({
    fullName: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    location: z.string().nullable(),
    links: z.array(z.string()),
  }),
  summaryOfDocumentedScope: z.string(),
  skills: z.array(DocumentedSkillSchema),
  experience: z.array(DocumentedExperienceSchema),
  education: z.array(EducationRecordSchema),
  projects: z.array(DocumentedProjectSchema).optional().default([]),
  certifications: z.array(z.string()),
  missingFields: z.array(z.string()),
  unsupportedOrVagueClaims: z.array(z.string()),
  fieldStatuses: z.array(FieldStatusEntrySchema).optional().default([]),
});

const Agent2SkillMatchOutputSchema = z.object({
  matches: z.array(SkillMatchItemSchema),
});

const Agent3ComparisonOutputSchema = z.object({
  comparisons: z.array(
    z.object({
      requirementId: z.string(),
      requirementLabel: z.string(),
      priority: z.enum(['mandatory', 'preferred']),
      verdict: EvidenceVerdictSchema,
      rationale: z.string(),
      candidateEvidenceQuotes: z.array(
        z.object({
          quote: z.string(),
          sourceRef: z.string(),
        })
      ),
      missingDetails: z.array(z.string()),
      reviewQuestions: z.array(z.string()),
    })
  ),
});

const Agent4ReportOutputSchema = z.object({
  executiveSummary: z.string(),
  qualificationHighlights: z.array(z.string()),
  additionalMissingInformation: z.array(z.string()),
  uncertainties: z.array(z.string()),
});

const JobRequirementsExtractionOutputSchema = z.object({
  title: z.string(),
  requirements: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      category: z.string(),
      priority: z.enum(['mandatory', 'preferred']),
      evidenceCriteria: z.string(),
    })
  ),
});

// Shared LangGraph.js state definition (strictly 4 agents, with bounded feedback metadata)
const TalentGraphState = Annotation.Root({
  runId: Annotation<string>(),
  candidateId: Annotation<string>(),
  fileName: Annotation<string>(),
  contentHash: Annotation<string>(),
  rawText: Annotation<string>(),
  redactedText: Annotation<string>(),
  reuseExtraction: Annotation<boolean>(),
  jobDescription: Annotation<JobDescriptionSpec>(),
  contactInfo: Annotation<ContactInfo | undefined>(),
  extraction: Annotation<ExtractedResumeRecord | undefined>(),
  skillMatches: Annotation<SkillMatchItem[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  comparisons: Annotation<RequirementComparison[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  report: Annotation<CandidateReport | undefined>(),
  validationRetries: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  extractionRetries: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  skillVerificationRetries: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  validationFailures: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  successfulCorrections: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  feedbackDirective: Annotation<string | undefined>(),
  nextRoute: Annotation<'complete' | 'retry_extraction' | 'retry_skill_verification'>({
    reducer: (_prev, next) => next,
    default: () => 'complete',
  }),
  feedbackLoops: Annotation<FeedbackLoopRecord[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  error: Annotation<string | undefined>(),
});

type GraphStateType = typeof TalentGraphState.State;

export async function extractJobRequirementsFromText(options: {
  runId: string;
  rawText: string;
  titleHint?: string;
  emit: EventEmitFn;
}): Promise<{ title: string; requirements: JobRequirement[] }> {
  const { runId, rawText, titleHint, emit } = options;

  emit({
    type: 'agent_activation',
    runId,
    agentId: 'skill_matching',
    status: 'started',
    message: 'Parsing job description into mandatory and preferred requirements',
  });

  const parsed = await invokeStructuredModel({
    taskLabel: 'Extract Job Description Requirements',
    schema: JobRequirementsExtractionOutputSchema,
    systemInstruction: `You are a precision technical recruiting specification parser.
Extract ONLY explicit requirements documented in the job description text.
Distinguish strictly between "mandatory" (required, must-have, minimum qualifications) and "preferred" (nice-to-have, bonus, preferred qualifications).
Generate concise, stable IDs like "req_1", "req_2", etc.
Do NOT invent requirements not present in the input text.
Return JSON matching: { "title": string, "requirements": [{ "id": string, "label": string, "category": string, "priority": "mandatory" | "preferred", "evidenceCriteria": string }] }.`,
    userPrompt: `Title hint: ${titleHint || 'Not specified'}\n\nJob Description:\n${rawText}`,
    telemetry: {
      runId,
      agentId: 'skill_matching',
      onEvent: (ev) => {
        emit({
          type: 'model_call',
          runId,
          agentId: 'skill_matching',
          provider: ev.provider,
          model: ev.model,
          status: ev.status,
          latencyMs: ev.latencyMs,
          attempt: ev.attempt,
          message: ev.message,
          details: ev.details,
        });
      },
    },
  });

  const validatedReqs = parsed.requirements.map((r, idx) =>
    JobRequirementSchema.parse({
      ...r,
      id: r.id || `req_${idx + 1}`,
    })
  );

  emit({
    type: 'completion',
    runId,
    agentId: 'skill_matching',
    status: 'succeeded',
    message: `Extracted ${validatedReqs.length} explicit job requirements`,
    details: {
      mandatoryCount: validatedReqs.filter((r) => r.priority === 'mandatory')
        .length,
      preferredCount: validatedReqs.filter((r) => r.priority === 'preferred')
        .length,
    },
  });

  return {
    title: parsed.title || titleHint || 'Untitled Role',
    requirements: validatedReqs,
  };
}

export async function runCandidateEvaluationGraph(options: {
  runId: string;
  candidate: CandidateRecord;
  jobDescription: JobDescriptionSpec;
  reuseExtraction: boolean;
  emit: EventEmitFn;
}): Promise<{
  contactInfo: ContactInfo;
  redactedText: string;
  extraction: ExtractedResumeRecord;
  skillMatches: SkillMatchItem[];
  comparisons: RequirementComparison[];
  report: CandidateReport;
  executionMetrics: ExecutionMetrics;
}> {
  const { runId, candidate, jobDescription, reuseExtraction, emit } = options;
  const startedAt = Date.now();

  const tools = createAgentTools({
    onToolEvent: (toolName, status, message, details) => {
      emit({
        type: 'tool_execution',
        runId,
        candidateId: candidate.id,
        fileName: candidate.fileName,
        toolName,
        status,
        message,
        details,
      });
    },
  });

  const makeModelTelemetry = (agentId: AgentId) => ({
    runId,
    candidateId: candidate.id,
    fileName: candidate.fileName,
    agentId,
    onEvent: (ev: {
      status: 'started' | 'succeeded' | 'failed';
      provider: string;
      model: string;
      latencyMs?: number;
      attempt: number;
      message: string;
      details?: Record<string, unknown>;
    }) => {
      emit({
        type: 'model_call',
        runId,
        candidateId: candidate.id,
        fileName: candidate.fileName,
        agentId,
        provider: ev.provider,
        model: ev.model,
        status: ev.status,
        latencyMs: ev.latencyMs,
        attempt: ev.attempt,
        message: ev.message,
        details: ev.details,
      });
    },
  });

  // 1. Resume Extraction Agent Node
  const resumeExtractionNode = async (
    state: GraphStateType
  ): Promise<Partial<GraphStateType>> => {
    const agentId: AgentId = 'resume_extraction';
    const isFeedbackRetry = state.nextRoute === 'retry_extraction';

    emit({
      type: 'agent_activation',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: 'started',
      message: isFeedbackRetry
        ? `${AGENT_LABELS[agentId]} re-extracting after validation feedback (attempt ${state.extractionRetries + 1})`
        : `${AGENT_LABELS[agentId]} activated for ${state.fileName}`,
    });

    if (
      !isFeedbackRetry &&
      state.reuseExtraction &&
      state.extraction &&
      state.contactInfo &&
      state.redactedText
    ) {
      emit({
        type: 'document_processing',
        runId,
        candidateId: state.candidateId,
        fileName: state.fileName,
        agentId,
        status: 'skipped',
        message: `Reused validated extraction cache (${state.extraction.skills.length} skills, ${state.extraction.experience.length} roles)`,
      });
      emit({
        type: 'agent_handoff',
        runId,
        candidateId: state.candidateId,
        fileName: state.fileName,
        agentId,
        targetAgentId: 'skill_matching',
        status: 'succeeded',
        message:
          'Handoff: Resume Extraction Agent -> Skill Matching Agent (cached extraction)',
      });
      return {};
    }

    const sectionsJson = await tools.segmentDocumentTool.invoke({
      rawText: state.rawText,
    });
    const sections = JSON.parse(sectionsJson) as Array<{
      refId: string;
      excerpt: string;
    }>;

    const feedbackPromptNote =
      isFeedbackRetry && state.feedbackDirective
        ? `\n\nTARGETED VALIDATION FEEDBACK DIRECTIVE (fix these exact issues while staying strictly grounded):\n${state.feedbackDirective}`
        : '';

    const extracted = await invokeStructuredModel({
      taskLabel: isFeedbackRetry
        ? 'Targeted Resume Re-Extraction'
        : 'Resume Extraction',
      schema: Agent1ExtractionOutputSchema,
      telemetry: makeModelTelemetry(agentId),
      systemInstruction: `You are the Resume Extraction Agent (Agent 1 of 4).
Your job is STRICTLY factual extraction from PDF, DOCX, or TXT resumes, including multi-column layouts, pipe-delimited tables, bullet points, and inconsistent formatting.
Rules:
1. Separate contact details (fullName, email, phone, location, links) into contactInfo. Never include the candidate's name inside summaryOfDocumentedScope.
2. Extract ALL documented skills (deduplicate repeats), ALL employment entries, projects, education, and certifications ONLY if explicitly stated.
3. For every skill, experience, project, and education item, copy a verbatim "sourceQuote" directly from the text and its "sourceRef" (e.g. "Page 1" or "Section 1").
4. NEVER fabricate missing values. Use null for missing organization/duration/year/email/phone.
5. In "fieldStatuses", explicitly classify core fields (email, phone, employment_dates, education_year, projects, certifications) as "documented", "absent", "uncertain", or "extraction_failed".
6. Explicitly list absent/ambiguous fields in "missingFields" and vague/unsubstantiated assertions in "unsupportedOrVagueClaims".
7. NEVER infer protected characteristics, personality traits, age, gender, ethnicity, or suitability from names or personal info.
Return valid JSON matching:
{
  "contactInfo": { "fullName": string|null, "email": string|null, "phone": string|null, "location": string|null, "links": string[] },
  "summaryOfDocumentedScope": string,
  "skills": [{ "name": string, "category": string, "proficiencyEvidence": string, "sourceRef": string, "sourceQuote": string }],
  "experience": [{ "roleTitle": string, "organization": string|null, "duration": string|null, "responsibilities": string[], "sourceRef": string, "sourceQuote": string }],
  "education": [{ "credential": string, "institution": string|null, "year": string|null, "sourceRef": string, "sourceQuote": string }],
  "projects": [{ "name": string, "description": string, "technologies": string[], "sourceRef": string, "sourceQuote": string }],
  "certifications": string[],
  "missingFields": string[],
  "unsupportedOrVagueClaims": string[],
  "fieldStatuses": [{ "field": string, "status": "documented"|"absent"|"uncertain"|"extraction_failed", "note": string }]
}`,
      userPrompt: `Document Filename: ${state.fileName}\n\nDocument Text:\n${state.rawText}${feedbackPromptNote}`,
    });

    // Deterministic skill canonicalization + deduplication & email validation
    const deduplicatedSkills = deduplicateExtractedSkills(extracted.skills);
    const emailValidation = validateEmailAddress(extracted.contactInfo.email);
    const normalizedEmail = emailValidation.valid
      ? emailValidation.normalized
      : null;

    const missingFieldsSet = new Set(extracted.missingFields);
    const fieldStatuses = [...(extracted.fieldStatuses || [])];
    if (!normalizedEmail) {
      const hasEmailStatus = fieldStatuses.some((f) =>
        f.field.toLowerCase().includes('email')
      );
      if (!hasEmailStatus) {
        fieldStatuses.push({
          field: 'contact.email',
          status: extracted.contactInfo.email ? 'uncertain' : 'absent',
          note: emailValidation.reason,
        });
      }
      if (extracted.contactInfo.email) {
        missingFieldsSet.add(
          `Contact email appears malformed (${extracted.contactInfo.email})`
        );
      }
    }

    const isolationResultJson = await tools.isolateContactPiiTool.invoke({
      rawText: state.rawText,
      fullName: extracted.contactInfo.fullName,
      email: normalizedEmail || extracted.contactInfo.email,
      phone: extracted.contactInfo.phone,
      location: extracted.contactInfo.location,
      links: extracted.contactInfo.links,
    });
    const isolationResult = JSON.parse(isolationResultJson) as {
      redactedText: string;
      contactInfo: ContactInfo;
    };

    const contactInfo = ContactInfoSchema.parse({
      ...isolationResult.contactInfo,
      email: normalizedEmail,
    });

    const extractionRecord: ExtractedResumeRecord = {
      documentLabel: `Candidate Document ${state.candidateId.slice(0, 8)}`,
      summaryOfDocumentedScope: extracted.summaryOfDocumentedScope,
      skills: deduplicatedSkills,
      experience: extracted.experience,
      education: extracted.education,
      projects: extracted.projects || [],
      certifications: extracted.certifications,
      missingFields: Array.from(missingFieldsSet),
      unsupportedOrVagueClaims: extracted.unsupportedOrVagueClaims,
      fieldStatuses,
      sourceReferences: sections,
      contentHash: state.contentHash,
      validatedAt: new Date().toISOString(),
    };

    emit({
      type: 'document_processing',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: 'succeeded',
      message: `Extracted ${extractionRecord.skills.length} unique skills, ${extractionRecord.experience.length} roles, ${(extractionRecord.projects || []).length} project(s), ${extractionRecord.missingFields.length} missing field(s)`,
    });

    emit({
      type: 'agent_handoff',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      targetAgentId: 'skill_matching',
      status: 'succeeded',
      message: 'Handoff: Resume Extraction Agent -> Skill Matching Agent',
    });

    return {
      contactInfo,
      redactedText: isolationResult.redactedText,
      extraction: extractionRecord,
      extractionRetries: isFeedbackRetry
        ? state.extractionRetries + 1
        : state.extractionRetries,
    };
  };

  // 2. Skill Matching Agent Node
  const skillMatchingNode = async (
    state: GraphStateType
  ): Promise<Partial<GraphStateType>> => {
    const agentId: AgentId = 'skill_matching';
    const isFeedbackRetry = state.nextRoute === 'retry_skill_verification';

    emit({
      type: 'agent_activation',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: 'started',
      message: isFeedbackRetry
        ? `${AGENT_LABELS[agentId]} re-verifying skills after validation feedback (attempt ${state.skillVerificationRetries + 1})`
        : `${AGENT_LABELS[agentId]} evaluating ${state.jobDescription.requirements.length} job requirements`,
    });

    if (!state.extraction) {
      throw new Error('Missing extracted resume record during Skill Matching.');
    }

    // Deterministic canonical skill normalization & anti-substring verification hints
    const canonicalSkillsFromText = detectCanonicalSkillsInText(
      state.redactedText
    );
    const canonicalExtractedSkills = Array.from(
      new Set([
        ...state.extraction.skills.map((s) => normalizeSkillName(s.name)),
        ...canonicalSkillsFromText,
      ])
    ).filter(Boolean);

    const relatedSkillHints: Record<string, string[]> = {};
    for (const sk of canonicalExtractedSkills) {
      const related = findRelatedCanonicalSkills(sk);
      if (related.length > 0) {
        relatedSkillHints[sk] = related;
      }
    }

    const feedbackPromptNote =
      isFeedbackRetry && state.feedbackDirective
        ? `\n\nVALIDATION FEEDBACK DIRECTIVE (correct these issues strictly):\n${state.feedbackDirective}`
        : '';

    const result = await invokeStructuredModel({
      taskLabel: isFeedbackRetry
        ? 'Targeted Skill Re-Verification'
        : 'Skill Matching',
      schema: Agent2SkillMatchOutputSchema,
      telemetry: makeModelTelemetry(agentId),
      systemInstruction: `You are the Skill Matching Agent (Agent 2 of 4).
Compare ONLY the anonymized candidate qualification record against every job requirement.
Normalization & Anti-False-Positive Rules:
1. Use canonical skill equivalence for abbreviations/aliases (e.g., TS=TypeScript, PG/Postgres=PostgreSQL, K8s=Kubernetes, GCP=Google Cloud Platform, SSE=Server-Sent Events, JS=JavaScript).
2. NEVER commit substring false positives: "JavaScript" is NOT "Java"; "NoSQL" is NOT "SQL"; "Google"/"Django" is NOT "Go"; "C++" or "CSS" is NOT "C"; "React" is NOT "R".
3. Distinguish strictly:
   - "exact_match": Documented skill/experience directly satisfies the requirement with concrete project or role evidence.
   - "related_skill_review": Adjacent or transferable skill exists and requires human reviewer judgment (e.g., MySQL vs PostgreSQL, AWS vs GCP, pytest vs Vitest).
   - "missing_information": Resume does not document this skill or required depth/tenure.
   - "unsupported_claim": Resume lists the keyword/buzzword without supporting role, project, or context evidence.
4. Contact details are isolated and MUST NOT influence evaluation.
Return JSON: { "matches": [{ "requirementId": string, "requirementLabel": string, "candidateMatchedSkills": string[], "relatedSkillsForReview": string[], "initialClassification": "exact_match"|"related_skill_review"|"missing_information"|"unsupported_claim", "reasoning": string }] }.`,
      userPrompt: `Job Role: ${state.jobDescription.title}
Requirements:
${JSON.stringify(state.jobDescription.requirements, null, 2)}

Canonical Normalized Skills Detected (substring-safe):
${JSON.stringify(canonicalExtractedSkills)}

Adjacent Skill Graph Hints:
${JSON.stringify(relatedSkillHints)}

Anonymized Extracted Qualifications:
${JSON.stringify(
  {
    summaryOfDocumentedScope: state.extraction.summaryOfDocumentedScope,
    skills: state.extraction.skills,
    experience: state.extraction.experience,
    projects: state.extraction.projects || [],
    education: state.extraction.education,
    certifications: state.extraction.certifications,
    missingFields: state.extraction.missingFields,
    unsupportedOrVagueClaims: state.extraction.unsupportedOrVagueClaims,
  },
  null,
  2
)}${feedbackPromptNote}`,
    });

    emit({
      type: 'agent_handoff',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      targetAgentId: 'evidence_comparison',
      status: 'succeeded',
      message:
        'Handoff: Skill Matching Agent -> Candidate Evidence Comparison Agent',
    });

    return {
      skillMatches: result.matches,
      skillVerificationRetries: isFeedbackRetry
        ? state.skillVerificationRetries + 1
        : state.skillVerificationRetries,
    };
  };

  // 3. Candidate Evidence Comparison Agent Node
  const evidenceComparisonNode = async (
    state: GraphStateType
  ): Promise<Partial<GraphStateType>> => {
    const agentId: AgentId = 'evidence_comparison';
    emit({
      type: 'agent_activation',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: 'started',
      message: `${AGENT_LABELS[agentId]} verifying source-grounded evidence`,
    });

    if (!state.extraction) {
      throw new Error('Missing extraction record in Evidence Comparison.');
    }

    const feedbackPromptNote =
      state.feedbackDirective && state.validationRetries > 0
        ? `\n\nVALIDATION CORRECTION REQUIRED: Ensure EVERY quote in candidateEvidenceQuotes is copied CHARACTER-FOR-CHARACTER from the Anonymized Source Text below, and do not assign "exact_match" without at least one verbatim quote.\nPrevious Audit Issue: ${state.feedbackDirective}`
        : '';

    const comparisonResult = await invokeStructuredModel({
      taskLabel: 'Evidence Comparison',
      schema: Agent3ComparisonOutputSchema,
      telemetry: makeModelTelemetry(agentId),
      systemInstruction: `You are the Candidate Evidence Comparison Agent (Agent 3 of 4).
Produce an impartial, source-grounded comparison for EVERY job requirement using ONLY the anonymized resume text and structured extraction.
Strict Ethical & Grounding Rules:
1. NEVER infer protected characteristics, personality traits, cultural fit, or suitability from names, locations, or unrelated personal facts.
2. Every quote in candidateEvidenceQuotes MUST be copied VERBATIM from the Anonymized Source Text plus its sourceRef.
3. Explicitly distinguish:
   - "exact_match": Clear, documented verbatim evidence meets the requirement.
   - "related_skill_review": Related/adjacent skill documented; specify human reviewQuestions.
   - "missing_information": Not documented in the resume; list exact missingDetails.
   - "unsupported_claim": Self-asserted buzzword or vague claim lacking project/role/duration evidence.
4. Cover ALL requirements in the job description.
Return JSON:
{ "comparisons": [{ "requirementId": string, "requirementLabel": string, "priority": "mandatory"|"preferred", "verdict": "exact_match"|"related_skill_review"|"missing_information"|"unsupported_claim", "rationale": string, "candidateEvidenceQuotes": [{ "quote": string, "sourceRef": string }], "missingDetails": string[], "reviewQuestions": string[] }] }`,
      userPrompt: `Job Requirements:
${JSON.stringify(state.jobDescription.requirements, null, 2)}

Preliminary Skill Matches:
${JSON.stringify(state.skillMatches, null, 2)}

Anonymized Source Text:
${state.redactedText}${feedbackPromptNote}`,
    });

    const allQuotes = comparisonResult.comparisons.flatMap((c) =>
      c.candidateEvidenceQuotes.map((q) => q.quote)
    );

    if (allQuotes.length > 0) {
      await tools.verifyQuoteGroundingTool.invoke({
        sourceText: state.redactedText,
        quotes: allQuotes,
      });
    }

    const byId = new Map(
      comparisonResult.comparisons.map((c) => [c.requirementId, c])
    );

    const normalizedComparisons: RequirementComparison[] =
      state.jobDescription.requirements.map((req) => {
        const found = byId.get(req.id);
        if (!found) {
          return {
            requirementId: req.id,
            requirementLabel: req.label,
            priority: req.priority,
            verdict: 'missing_information',
            rationale:
              'Requirement was not evidenced in the candidate document.',
            candidateEvidenceQuotes: [],
            missingDetails: [`No documented evidence found for "${req.label}".`],
            reviewQuestions: [],
          };
        }

        const verifiedQuotes = found.candidateEvidenceQuotes.map((q) => ({
          quote: q.quote,
          sourceRef: q.sourceRef,
          verifiedInDocument: isQuoteGroundedInDocument(
            q.quote,
            state.redactedText
          ),
        }));

        let verdict = found.verdict;
        let rationale = found.rationale;
        if (
          verdict === 'exact_match' &&
          (verifiedQuotes.length === 0 ||
            verifiedQuotes.every((q) => !q.verifiedInDocument))
        ) {
          verdict = 'unsupported_claim';
          rationale = `${found.rationale} (Flagged: quoted evidence could not be verbatim-verified in source document.)`;
        }

        return {
          requirementId: req.id,
          requirementLabel: req.label,
          priority: req.priority,
          verdict,
          rationale,
          candidateEvidenceQuotes: verifiedQuotes,
          missingDetails: found.missingDetails,
          reviewQuestions: found.reviewQuestions,
        };
      });

    emit({
      type: 'agent_handoff',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      targetAgentId: 'report_validation',
      status: 'succeeded',
      message:
        'Handoff: Candidate Evidence Comparison Agent -> Report and Validation Agent',
    });

    return {
      comparisons: normalizedComparisons,
    };
  };

  // 4. Report and Validation Agent Node (with bounded feedback loop trigger)
  const reportValidationNode = async (
    state: GraphStateType
  ): Promise<Partial<GraphStateType>> => {
    const agentId: AgentId = 'report_validation';
    emit({
      type: 'agent_activation',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: 'started',
      message: `${AGENT_LABELS[agentId]} compiling and validating evidence report`,
    });

    if (!state.extraction) {
      throw new Error('Missing extraction record in Report and Validation.');
    }

    const reportDraft = await invokeStructuredModel({
      taskLabel: 'Report Synthesis',
      schema: Agent4ReportOutputSchema,
      telemetry: makeModelTelemetry(agentId),
      systemInstruction: `You are the Report and Validation Agent (Agent 4 of 4).
Synthesize an objective, evidence-grounded human evaluation briefing based STRICTLY on the extracted record and requirement comparisons.
Rules:
1. Do NOT invent scores, rankings, personality assessments, or demographic inferences.
2. Clearly summarize documented scope, missing information, and uncertainties requiring interviewer verification.
Return JSON:
{ "executiveSummary": string, "qualificationHighlights": string[], "additionalMissingInformation": string[], "uncertainties": string[] }`,
      userPrompt: `Document Label: ${state.extraction.documentLabel}
Job Role: ${state.jobDescription.title}

Extracted Qualifications:
${JSON.stringify(state.extraction, null, 2)}

Verified Requirement Comparisons:
${JSON.stringify(state.comparisons, null, 2)}`,
    });

    const combinedMissing = Array.from(
      new Set([
        ...state.extraction.missingFields,
        ...state.comparisons.flatMap((c) => c.missingDetails),
        ...reportDraft.additionalMissingInformation,
      ])
    ).filter(Boolean);

    const combinedUncertainties = Array.from(
      new Set([
        ...state.extraction.unsupportedOrVagueClaims,
        ...state.comparisons.flatMap((c) => c.reviewQuestions),
        ...reportDraft.uncertainties,
      ])
    ).filter(Boolean);

    const draftReport: Omit<CandidateReport, 'validationConsistency'> = {
      candidateId: state.candidateId,
      documentName: state.fileName,
      generatedAt: new Date().toISOString(),
      executiveSummary: reportDraft.executiveSummary,
      extractedQualifications: {
        skillsCount: state.extraction.skills.length,
        experienceCount: state.extraction.experience.length,
        educationCount: state.extraction.education.length,
        highlights: reportDraft.qualificationHighlights,
      },
      documentedExperience: state.extraction.experience,
      matchedRequirements: state.comparisons,
      missingInformation: combinedMissing,
      uncertainties: combinedUncertainties,
      sourceReferences: state.extraction.sourceReferences,
    };

    const auditJson = await tools.auditConsistencyTool.invoke({
      reportJson: JSON.stringify(draftReport),
      extractionJson: JSON.stringify(state.extraction),
      comparisonsJson: JSON.stringify(state.comparisons),
      sourceText: state.redactedText,
    });
    const validationConsistency = JSON.parse(auditJson) as ValidationConsistency;

    const finalReport: CandidateReport = {
      ...draftReport,
      validationConsistency,
    };

    const decision = decideValidationFeedbackRoute({
      validation: validationConsistency,
      extraction: state.extraction,
      rawTextLength: state.rawText.length,
      validationRetries: state.validationRetries,
    });

    const updatedFeedbackLoops = state.feedbackLoops.map((loop, idx) =>
      idx === state.feedbackLoops.length - 1 && validationConsistency.passed
        ? { ...loop, resolved: true }
        : loop
    );

    const newValidationFailures = validationConsistency.passed
      ? state.validationFailures
      : state.validationFailures + 1;

    const newSuccessfulCorrections =
      validationConsistency.passed && state.validationRetries > 0
        ? state.successfulCorrections + 1
        : state.successfulCorrections;

    emit({
      type: 'validation',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: validationConsistency.passed ? 'succeeded' : 'failed',
      message: validationConsistency.passed
        ? state.validationRetries > 0
          ? `Validation passed after ${state.validationRetries} feedback correction(s) (${validationConsistency.verifiedQuoteCount}/${validationConsistency.totalQuoteCount} quotes grounded)`
          : `Validation passed (${validationConsistency.verifiedQuoteCount}/${validationConsistency.totalQuoteCount} quotes grounded)`
        : `Validation flagged ${validationConsistency.issues.length} issue(s): ${validationConsistency.issues[0]?.slice(0, 120)}`,
      details: {
        ...validationConsistency,
        validationRetries: state.validationRetries,
        decision: decision.action,
      },
    });

    if (decision.action !== 'complete') {
      const targetAgentId: AgentId =
        decision.action === 'retry_extraction'
          ? 'resume_extraction'
          : 'skill_matching';
      const attempt = state.validationRetries + 1;
      const reason =
        decision.reason || 'Validation detected factual or grounding mismatch.';

      updatedFeedbackLoops.push({
        from: 'report_validation',
        to: targetAgentId,
        reason,
        attempt,
        resolved: false,
      });

      emit({
        type: 'agent_handoff',
        runId,
        candidateId: state.candidateId,
        fileName: state.fileName,
        agentId: 'report_validation',
        targetAgentId,
        status: 'started',
        attempt,
        message: `Validation Feedback Loop (${attempt}/${MAX_VALIDATION_FEEDBACK_RETRIES}): Report & Validation -> ${AGENT_LABELS[targetAgentId]} (${reason.slice(0, 100)})`,
        details: {
          isFeedbackLoop: true,
          attempt,
          reason,
        },
      });

      return {
        report: finalReport,
        validationRetries: attempt,
        validationFailures: newValidationFailures,
        successfulCorrections: newSuccessfulCorrections,
        feedbackDirective: validationConsistency.issues.join('\n'),
        nextRoute: decision.action,
        feedbackLoops: updatedFeedbackLoops,
      };
    }

    emit({
      type: 'completion',
      runId,
      candidateId: state.candidateId,
      fileName: state.fileName,
      agentId,
      status: 'succeeded',
      message: `Completed 4-agent pipeline for ${state.fileName}${
        state.validationRetries > 0
          ? ` (${state.validationRetries} feedback cycle(s))`
          : ''
      }`,
    });

    return {
      report: finalReport,
      validationFailures: newValidationFailures,
      successfulCorrections: newSuccessfulCorrections,
      nextRoute: 'complete',
      feedbackLoops: updatedFeedbackLoops,
    };
  };

  // Assemble LangGraph StateGraph with explicit 4-agent topology + bounded validation feedback edges
  const workflow = new StateGraph(TalentGraphState)
    .addNode('resume_extraction_agent', resumeExtractionNode)
    .addNode('skill_matching_agent', skillMatchingNode)
    .addNode('evidence_comparison_agent', evidenceComparisonNode)
    .addNode('report_validation_agent', reportValidationNode)
    .addEdge(START, 'resume_extraction_agent')
    .addEdge('resume_extraction_agent', 'skill_matching_agent')
    .addEdge('skill_matching_agent', 'evidence_comparison_agent')
    .addEdge('evidence_comparison_agent', 'report_validation_agent')
    .addConditionalEdges(
      'report_validation_agent',
      (state: GraphStateType) => state.nextRoute,
      {
        retry_extraction: 'resume_extraction_agent',
        retry_skill_verification: 'skill_matching_agent',
        complete: END,
      }
    );

  const compiledGraph = workflow.compile();

  const initialState: GraphStateType = {
    runId,
    candidateId: candidate.id,
    fileName: candidate.fileName,
    contentHash: candidate.contentHash,
    rawText: candidate.rawText,
    redactedText: candidate.redactedText,
    reuseExtraction: Boolean(reuseExtraction && candidate.extraction),
    jobDescription,
    contactInfo: reuseExtraction ? candidate.contactInfo : undefined,
    extraction: reuseExtraction ? candidate.extraction : undefined,
    skillMatches: [],
    comparisons: [],
    report: undefined,
    validationRetries: 0,
    extractionRetries: 0,
    skillVerificationRetries: 0,
    validationFailures: 0,
    successfulCorrections: 0,
    feedbackDirective: undefined,
    nextRoute: 'complete',
    feedbackLoops: [],
    error: undefined,
  };

  const finalState = await compiledGraph.invoke(initialState);

  if (
    !finalState.contactInfo ||
    !finalState.extraction ||
    !finalState.report
  ) {
    throw new Error(
      `LangGraph execution did not produce complete outputs for ${candidate.fileName}`
    );
  }

  const executionMetrics: ExecutionMetrics = {
    totalDurationMs: Date.now() - startedAt,
    validationRetries: finalState.validationRetries,
    extractionRetries: finalState.extractionRetries,
    skillVerificationRetries: finalState.skillVerificationRetries,
    validationFailures: finalState.validationFailures,
    successfulCorrections: finalState.successfulCorrections,
    feedbackLoops: finalState.feedbackLoops,
  };

  return {
    contactInfo: finalState.contactInfo,
    redactedText: finalState.redactedText,
    extraction: finalState.extraction,
    skillMatches: finalState.skillMatches,
    comparisons: finalState.comparisons,
    report: finalState.report,
    executionMetrics,
  };
}
