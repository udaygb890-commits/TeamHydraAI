import { z } from 'zod';

export const MAX_BATCH_RESUMES = 20;
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per resume
export const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt'] as const;

export const AgentIdSchema = z.enum([
  'resume_extraction',
  'skill_matching',
  'evidence_comparison',
  'report_validation',
]);
export type AgentId = z.infer<typeof AgentIdSchema>;

export const AGENT_LABELS: Record<AgentId, string> = {
  resume_extraction: 'Resume Extraction Agent',
  skill_matching: 'Skill Matching Agent',
  evidence_comparison: 'Candidate Evidence Comparison Agent',
  report_validation: 'Report and Validation Agent',
};

export const ExecutionEventTypeSchema = z.enum([
  'agent_activation',
  'document_processing',
  'model_call',
  'tool_execution',
  'agent_handoff',
  'validation',
  'completion',
  'failure',
]);
export type ExecutionEventType = z.infer<typeof ExecutionEventTypeSchema>;

export const ExecutionEventSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  type: ExecutionEventTypeSchema,
  runId: z.string(),
  candidateId: z.string().optional(),
  fileName: z.string().optional(),
  agentId: AgentIdSchema.optional(),
  targetAgentId: AgentIdSchema.optional(),
  toolName: z.string().optional(),
  model: z.string().optional(),
  provider: z.string().optional(),
  status: z.enum(['started', 'succeeded', 'failed', 'skipped']),
  message: z.string(),
  latencyMs: z.number().optional(),
  attempt: z.number().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;

export const ContactInfoSchema = z.object({
  fullName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  links: z.array(z.string()),
  isolationNote: z.string(),
});
export type ContactInfo = z.infer<typeof ContactInfoSchema>;

export const DocumentedSkillSchema = z.object({
  name: z.string(),
  category: z.string(),
  proficiencyEvidence: z.string(),
  sourceRef: z.string(),
  sourceQuote: z.string(),
});
export type DocumentedSkill = z.infer<typeof DocumentedSkillSchema>;

export const DocumentedExperienceSchema = z.object({
  roleTitle: z.string(),
  organization: z.string().nullable(),
  duration: z.string().nullable(),
  responsibilities: z.array(z.string()),
  sourceRef: z.string(),
  sourceQuote: z.string(),
});
export type DocumentedExperience = z.infer<typeof DocumentedExperienceSchema>;

export const EducationRecordSchema = z.object({
  credential: z.string(),
  institution: z.string().nullable(),
  year: z.string().nullable(),
  sourceRef: z.string(),
  sourceQuote: z.string(),
});
export type EducationRecord = z.infer<typeof EducationRecordSchema>;

export const FieldStatusSchema = z.enum([
  'documented',
  'absent',
  'uncertain',
  'extraction_failed',
]);
export type FieldStatus = z.infer<typeof FieldStatusSchema>;

export const FieldStatusEntrySchema = z.object({
  field: z.string(),
  status: FieldStatusSchema,
  note: z.string().optional(),
});
export type FieldStatusEntry = z.infer<typeof FieldStatusEntrySchema>;

export const DocumentedProjectSchema = z.object({
  name: z.string(),
  description: z.string(),
  technologies: z.array(z.string()),
  sourceRef: z.string(),
  sourceQuote: z.string(),
});
export type DocumentedProject = z.infer<typeof DocumentedProjectSchema>;

export const ExtractedResumeRecordSchema = z.object({
  documentLabel: z.string(),
  summaryOfDocumentedScope: z.string(),
  skills: z.array(DocumentedSkillSchema),
  experience: z.array(DocumentedExperienceSchema),
  education: z.array(EducationRecordSchema),
  projects: z.array(DocumentedProjectSchema).optional(),
  certifications: z.array(z.string()),
  missingFields: z.array(z.string()),
  unsupportedOrVagueClaims: z.array(z.string()),
  fieldStatuses: z.array(FieldStatusEntrySchema).optional(),
  layoutNotes: z.array(z.string()).optional(),
  sourceReferences: z.array(
    z.object({
      refId: z.string(),
      excerpt: z.string(),
    })
  ),
  contentHash: z.string(),
  validatedAt: z.string(),
});
export type ExtractedResumeRecord = z.infer<typeof ExtractedResumeRecordSchema>;

export const RequirementPrioritySchema = z.enum(['mandatory', 'preferred']);
export type RequirementPriority = z.infer<typeof RequirementPrioritySchema>;

export const JobRequirementSchema = z.object({
  id: z.string(),
  label: z.string(),
  category: z.string(),
  priority: RequirementPrioritySchema,
  evidenceCriteria: z.string(),
});
export type JobRequirement = z.infer<typeof JobRequirementSchema>;

export const JobDescriptionSpecSchema = z.object({
  id: z.string(),
  title: z.string(),
  rawText: z.string(),
  requirements: z.array(JobRequirementSchema),
  updatedAt: z.string(),
});
export type JobDescriptionSpec = z.infer<typeof JobDescriptionSpecSchema>;

export const EvidenceVerdictSchema = z.enum([
  'exact_match',
  'related_skill_review',
  'missing_information',
  'unsupported_claim',
]);
export type EvidenceVerdict = z.infer<typeof EvidenceVerdictSchema>;

export const SkillMatchItemSchema = z.object({
  requirementId: z.string(),
  requirementLabel: z.string(),
  candidateMatchedSkills: z.array(z.string()),
  relatedSkillsForReview: z.array(z.string()),
  initialClassification: EvidenceVerdictSchema,
  reasoning: z.string(),
});
export type SkillMatchItem = z.infer<typeof SkillMatchItemSchema>;

export const ReviewerOverrideSchema = z.object({
  verdict: EvidenceVerdictSchema,
  note: z.string(),
  updatedAt: z.string(),
});
export type ReviewerOverride = z.infer<typeof ReviewerOverrideSchema>;

export const RequirementComparisonSchema = z.object({
  requirementId: z.string(),
  requirementLabel: z.string(),
  priority: RequirementPrioritySchema,
  verdict: EvidenceVerdictSchema,
  rationale: z.string(),
  candidateEvidenceQuotes: z.array(
    z.object({
      quote: z.string(),
      sourceRef: z.string(),
      verifiedInDocument: z.boolean(),
    })
  ),
  missingDetails: z.array(z.string()),
  reviewQuestions: z.array(z.string()),
  reviewerOverride: ReviewerOverrideSchema.optional(),
});
export type RequirementComparison = z.infer<typeof RequirementComparisonSchema>;

export const ValidationConsistencySchema = z.object({
  passed: z.boolean(),
  issues: z.array(z.string()),
  verifiedQuoteCount: z.number(),
  totalQuoteCount: z.number(),
  checkedAt: z.string(),
});
export type ValidationConsistency = z.infer<typeof ValidationConsistencySchema>;

export const CandidateReportSchema = z.object({
  candidateId: z.string(),
  documentName: z.string(),
  generatedAt: z.string(),
  executiveSummary: z.string(),
  extractedQualifications: z.object({
    skillsCount: z.number(),
    experienceCount: z.number(),
    educationCount: z.number(),
    highlights: z.array(z.string()),
  }),
  documentedExperience: z.array(DocumentedExperienceSchema),
  matchedRequirements: z.array(RequirementComparisonSchema),
  missingInformation: z.array(z.string()),
  uncertainties: z.array(z.string()),
  sourceReferences: z.array(
    z.object({
      refId: z.string(),
      excerpt: z.string(),
    })
  ),
  validationConsistency: ValidationConsistencySchema,
});
export type CandidateReport = z.infer<typeof CandidateReportSchema>;

export interface FeedbackLoopRecord {
  from: AgentId;
  to: AgentId;
  reason: string;
  attempt: number;
  resolved: boolean;
}

export interface ExecutionMetrics {
  totalDurationMs: number;
  validationRetries: number;
  extractionRetries: number;
  skillVerificationRetries: number;
  validationFailures: number;
  successfulCorrections: number;
  feedbackLoops: FeedbackLoopRecord[];
}

export type CandidateProcessingStatus =
  | 'queued'
  | 'extracting'
  | 'extracted'
  | 'evaluating'
  | 'completed'
  | 'failed';

export interface CandidateRecord {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt';
  fileSize: number;
  uploadedAt: string;
  contentHash: string;
  pageCount: number;
  rawText: string;
  redactedText: string;
  status: CandidateProcessingStatus;
  activeAgent?: AgentId;
  error?: string;
  contactInfo: ContactInfo;
  extraction?: ExtractedResumeRecord;
  skillMatches?: SkillMatchItem[];
  comparisons?: RequirementComparison[];
  report?: CandidateReport;
  selectedForReview?: boolean;
  reviewNotes?: string;
  executionMetrics?: ExecutionMetrics;
}

export interface GroundTruthAnnotation {
  fileName: string;
  expectedSkills: string[];
  expectedExperienceCount?: number;
  expectedEducationCount?: number;
  expectedEmail?: string | null;
  expectedMissingFields?: string[];
  expectedRequirementVerdicts?: Record<string, EvidenceVerdict>;
  referenceRank?: number;
}

export interface BenchmarkDataset {
  id: string;
  name: string;
  source: 'organiser_benchmark' | 'synthetic_test';
  format: 'json' | 'csv';
  importedAt: string;
  annotations: GroundTruthAnnotation[];
}

export type EmailDeliveryStatus =
  | 'sent'
  | 'failed'
  | 'test_mode_sent'
  | 'test_mode_blocked';

export interface EmailCommunicationRecord {
  id: string;
  candidateId: string;
  candidateFileName: string;
  candidateName: string;
  jobTitle: string;
  organisationName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  transport: 'smtp' | 'gmail_api' | 'unconfigured';
  mode: 'live' | 'test';
  status: EmailDeliveryStatus;
  messageId?: string;
  error?: string;
  createdAt: string;
  confirmedByUser: boolean;
}

export interface EmailRuntimeConfig {
  smtpConfigured: boolean;
  gmailApiConfigured: boolean;
  activeTransport: 'smtp' | 'gmail_api' | 'unconfigured';
  defaultFrom: string | null;
  allowedTestRecipients: string[];
  configurationNote: string;
}

export interface ProviderRuntimeConfig {
  provider: 'gemini' | 'openai_compatible';
  model: string;
  availableProviders: Array<{
    id: 'gemini' | 'openai_compatible';
    label: string;
    configured: boolean;
    defaultModel: string;
    suggestedModels: string[];
  }>;
}

export interface WorkspaceStateSnapshot {
  jobDescription: JobDescriptionSpec;
  candidates: CandidateRecord[];
  config: ProviderRuntimeConfig;
  emailConfig?: EmailRuntimeConfig;
  communications?: EmailCommunicationRecord[];
  benchmarks?: BenchmarkDataset[];
  recentEvents: ExecutionEvent[];
  isRunning: boolean;
  activeRunId: string | null;
}
