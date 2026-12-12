import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import {
  auditReportConsistency,
  isQuoteGroundedInDocument,
  redactContactInfoFromText,
} from '../../shared/validation';
import {
  CandidateReport,
  ContactInfo,
  ExtractedResumeRecord,
  RequirementComparison,
} from '../../shared/types';

export interface ToolTelemetryEmitter {
  onToolEvent: (
    toolName: string,
    status: 'started' | 'succeeded' | 'failed',
    message: string,
    details?: Record<string, unknown>
  ) => void;
}

export function createAgentTools(emitter: ToolTelemetryEmitter) {
  const segmentDocumentTool = new DynamicStructuredTool({
    name: 'segment_document_sections',
    description:
      'Splits raw resume text into numbered source sections for exact citation tracking.',
    schema: z.object({
      rawText: z.string(),
    }),
    func: async ({ rawText }) => {
      emitter.onToolEvent(
        'segment_document_sections',
        'started',
        'Segmenting document into verifiable source references'
      );
      const blocks = rawText
        .split(/\n{2,}/)
        .map((b) => b.trim())
        .filter(Boolean);
      const sections = blocks.map((text, idx) => ({
        refId: `S${idx + 1}`,
        excerpt: text.slice(0, 260),
      }));
      emitter.onToolEvent(
        'segment_document_sections',
        'succeeded',
        `Indexed ${sections.length} source sections`,
        { sectionCount: sections.length }
      );
      return JSON.stringify(sections);
    },
  });

  const isolateContactPiiTool = new DynamicStructuredTool({
    name: 'isolate_contact_pii',
    description:
      'Separates contact information from qualification text so downstream comparison agents evaluate evidence without personal identifiers.',
    schema: z.object({
      rawText: z.string(),
      fullName: z.string().nullable(),
      email: z.string().nullable(),
      phone: z.string().nullable(),
      location: z.string().nullable(),
      links: z.array(z.string()),
    }),
    func: async (input) => {
      emitter.onToolEvent(
        'isolate_contact_pii',
        'started',
        'Redacting contact identifiers from qualification comparison input'
      );
      const contactInfo: ContactInfo = {
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        location: input.location,
        links: input.links,
        isolationNote:
          'Contact metadata isolated prior to Skill Matching and Evidence Comparison.',
      };
      const redactedText = redactContactInfoFromText(input.rawText, contactInfo);
      emitter.onToolEvent(
        'isolate_contact_pii',
        'succeeded',
        'Contact fields isolated; anonymized qualification text ready',
        { originalLength: input.rawText.length, redactedLength: redactedText.length }
      );
      return JSON.stringify({ redactedText, contactInfo });
    },
  });

  const verifyQuoteGroundingTool = new DynamicStructuredTool({
    name: 'verify_quote_grounding',
    description:
      'Verifies whether candidate evidence quotes actually exist in the uploaded source document.',
    schema: z.object({
      sourceText: z.string(),
      quotes: z.array(z.string()),
    }),
    func: async ({ sourceText, quotes }) => {
      emitter.onToolEvent(
        'verify_quote_grounding',
        'started',
        `Verifying ${quotes.length} evidence quote(s) against source document`
      );
      const results = quotes.map((quote) => ({
        quote,
        verified: isQuoteGroundedInDocument(quote, sourceText),
      }));
      const verifiedCount = results.filter((r) => r.verified).length;
      emitter.onToolEvent(
        'verify_quote_grounding',
        'succeeded',
        `Verified ${verifiedCount}/${quotes.length} quote(s) directly in source text`,
        { verifiedCount, total: quotes.length }
      );
      return JSON.stringify(results);
    },
  });

  const auditConsistencyTool = new DynamicStructuredTool({
    name: 'audit_report_consistency',
    description:
      'Validates report counts, requirement alignment, missing-info flags, and quote grounding against extracted records.',
    schema: z.object({
      reportJson: z.string(),
      extractionJson: z.string(),
      comparisonsJson: z.string(),
      sourceText: z.string(),
    }),
    func: async ({
      reportJson,
      extractionJson,
      comparisonsJson,
      sourceText,
    }) => {
      emitter.onToolEvent(
        'audit_report_consistency',
        'started',
        'Running deterministic consistency audit on generated candidate report'
      );
      const report = JSON.parse(reportJson) as Omit<
        CandidateReport,
        'validationConsistency'
      >;
      const extraction = JSON.parse(extractionJson) as ExtractedResumeRecord;
      const comparisons = JSON.parse(comparisonsJson) as RequirementComparison[];
      const audit = auditReportConsistency(
        report,
        extraction,
        comparisons,
        sourceText
      );
      emitter.onToolEvent(
        'audit_report_consistency',
        audit.passed ? 'succeeded' : 'failed',
        audit.passed
          ? `Consistency audit passed (${audit.verifiedQuoteCount}/${audit.totalQuoteCount} quotes grounded)`
          : `Consistency audit flagged ${audit.issues.length} discrepancy(s)`,
        {
          passed: audit.passed,
          issueCount: audit.issues.length,
          verifiedQuoteCount: audit.verifiedQuoteCount,
        }
      );
      return JSON.stringify(audit);
    },
  });

  return {
    segmentDocumentTool,
    isolateContactPiiTool,
    verifyQuoteGroundingTool,
    auditConsistencyTool,
  };
}
