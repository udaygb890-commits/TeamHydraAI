import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  BenchmarkDataset,
  CandidateRecord,
  EvidenceVerdictSchema,
  JobDescriptionSpecSchema,
  MAX_BATCH_RESUMES,
  MAX_FILE_SIZE_BYTES,
} from './src/shared/types';
import {
  validateBatchCapacity,
  validateResumeFile,
} from './src/shared/validation';
import {
  evaluateBenchmark,
  parseGroundTruthCsv,
  parseGroundTruthJson,
} from './src/shared/benchmarkEngine';
import { extractJobRequirementsFromText } from './src/server/agents/talentGraph';
import { batchOrchestrator } from './src/server/batch/batchRunner';
import {
  getEmailRuntimeConfig,
  sendInterviewEmail,
  validateInterviewEmailRequest,
} from './src/server/email/emailService';
import {
  getProviderRuntimeConfig,
  setProviderSelection,
} from './src/server/llm/providerClient';
import { parseResumeBuffer } from './src/server/parsers/documentParser';
import {
  getFictional15ResumeSuite,
  getSynthetic15GroundTruthDataset,
} from './src/server/store/fictionalSuite15';
import {
  getFictionalTestResumes,
  workspaceStore,
} from './src/server/store/workspaceStore';

const PORT = Number(process.env.PORT || 3000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: MAX_BATCH_RESUMES,
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/workspace', (_req: Request, res: Response) => {
    const runState = workspaceStore.getRunState();
    res.json({
      jobDescription: workspaceStore.getJobDescription(),
      candidates: workspaceStore.getCandidates(),
      config: getProviderRuntimeConfig(),
      emailConfig: getEmailRuntimeConfig(),
      communications: workspaceStore.getCommunications(),
      benchmarks: workspaceStore.getBenchmarks(),
      recentEvents: workspaceStore.getRecentEvents(),
      isRunning: runState.isRunning,
      activeRunId: runState.activeRunId,
    });
  });

  // Server-Sent Events (SSE) live execution stream
  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSse = (eventName: string, data: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendSse('snapshot', {
      candidates: workspaceStore.getCandidates(),
      recentEvents: workspaceStore.getRecentEvents().slice(-60),
      ...workspaceStore.getRunState(),
    });

    const onExecutionEvent = (event: unknown) => {
      sendSse('execution_event', event);
      sendSse('candidates_sync', {
        candidates: workspaceStore.getCandidates(),
        ...workspaceStore.getRunState(),
      });
    };

    batchOrchestrator.on('execution_event', onExecutionEvent);

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      batchOrchestrator.off('execution_event', onExecutionEvent);
    });
  });

  // Update active server-side provider/model identifier (credentials stay strictly in process.env)
  app.post('/api/config', (req: Request, res: Response) => {
    try {
      const { provider, model } = req.body as {
        provider?: 'gemini' | 'openai_compatible';
        model?: string;
      };
      if (provider !== 'gemini' && provider !== 'openai_compatible') {
        res.status(400).json({ error: 'Invalid provider identifier.' });
        return;
      }
      if (!model || typeof model !== 'string') {
        res.status(400).json({ error: 'Model identifier is required.' });
        return;
      }
      const config = setProviderSelection(provider, model);
      res.json({ config });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update model config.',
      });
    }
  });

  // Save/update Job Description directly (allows modifying mandatory/preferred reqs without re-uploading resumes)
  app.put('/api/job-description', (req: Request, res: Response) => {
    try {
      const parsed = JobDescriptionSpecSchema.parse({
        ...req.body,
        updatedAt: new Date().toISOString(),
      });
      workspaceStore.setJobDescription(parsed);
      res.json({ jobDescription: parsed });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Invalid job description payload.',
      });
    }
  });

  // Extract explicit mandatory & preferred requirements from JD text via live LLM call
  app.post('/api/job-description/extract', async (req: Request, res: Response) => {
    try {
      const { rawText, title } = req.body as {
        rawText?: string;
        title?: string;
      };
      if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 20) {
        res.status(400).json({
          error: 'Please enter a job description with at least 20 characters.',
        });
        return;
      }

      const runId = `jd_${crypto.randomUUID().slice(0, 8)}`;
      const extracted = await extractJobRequirementsFromText({
        runId,
        rawText,
        titleHint: title,
        emit: (ev) => {
          batchOrchestrator.emitExecutionEvent(ev);
        },
      });

      const updated = {
        id: workspaceStore.getJobDescription().id,
        title: extracted.title,
        rawText,
        requirements: extracted.requirements,
        updatedAt: new Date().toISOString(),
      };
      workspaceStore.setJobDescription(updated);
      res.json({ jobDescription: updated });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to extract job requirements.';
      batchOrchestrator.emitExecutionEvent({
        type: 'failure',
        runId: `jd_${crypto.randomUUID().slice(0, 8)}`,
        agentId: 'skill_matching',
        status: 'failed',
        message: `Job description extraction failed: ${msg}`,
      });
      res.status(500).json({ error: msg });
    }
  });

  // Batch resume upload (up to 20 PDF, DOCX, TXT files)
  app.post(
    '/api/resumes/upload',
    (req, res, next) => {
      upload.array('resumes', MAX_BATCH_RESUMES)(req, res, (err) => {
        if (err) {
          res.status(400).json({
            error:
              err instanceof Error
                ? err.message
                : 'File upload validation failed.',
          });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const files = (req.files as Express.Multer.File[]) || [];
      const existingCount = workspaceStore.getCandidates().length;
      const capacityCheck = validateBatchCapacity(existingCount, files.length);
      if (!capacityCheck.allowed) {
        res.status(400).json({ error: capacityCheck.error });
        return;
      }

      const acceptedIds: string[] = [];
      const rejectedFiles: Array<{ fileName: string; error: string }> = [];

      for (const file of files) {
        const validation = validateResumeFile(file.originalname, file.size);
        if (!validation.valid) {
          rejectedFiles.push({
            fileName: file.originalname,
            error: validation.error || 'Invalid file.',
          });
          continue;
        }

        try {
          const parsed = await parseResumeBuffer(
            file.originalname,
            file.buffer
          );
          const candidateId = `cand_${crypto.randomUUID().slice(0, 8)}`;
          const record: CandidateRecord = {
            id: candidateId,
            fileName: parsed.fileName,
            fileType: parsed.fileType,
            fileSize: parsed.fileSize,
            uploadedAt: new Date().toISOString(),
            contentHash: parsed.contentHash,
            pageCount: parsed.pageCount,
            rawText: parsed.rawText,
            redactedText: '',
            status: 'queued',
            contactInfo: {
              fullName: null,
              email: null,
              phone: null,
              location: null,
              links: [],
              isolationNote:
                'Pending extraction; contact metadata remains isolated from comparisons.',
            },
          };
          workspaceStore.upsertCandidate(record);
          acceptedIds.push(candidateId);
        } catch (err) {
          rejectedFiles.push({
            fileName: file.originalname,
            error:
              err instanceof Error ? err.message : 'Failed to parse document.',
          });
        }
      }

      if (acceptedIds.length > 0) {
        // Run async so SSE streams live updates immediately
        void batchOrchestrator.runBatch(acceptedIds, {
          reuseExtraction: false,
        });
      }

      res.json({
        acceptedIds,
        rejectedFiles,
        candidates: workspaceStore.getCandidates(),
      });
    }
  );

  // Load clearly labelled fictional test resumes and run through the live multi-agent pipeline
  app.post('/api/resumes/load-fictional-suite', async (_req: Request, res: Response) => {
    const suite = getFictionalTestResumes();
    const existingCount = workspaceStore.getCandidates().length;
    const capacityCheck = validateBatchCapacity(existingCount, suite.length);
    if (!capacityCheck.allowed) {
      res.status(400).json({ error: capacityCheck.error });
      return;
    }

    const acceptedIds: string[] = [];
    for (const item of suite) {
      const parsed = await parseResumeBuffer(
        item.fileName,
        Buffer.from(item.content, 'utf8')
      );
      const candidateId = `cand_${crypto.randomUUID().slice(0, 8)}`;
      const record: CandidateRecord = {
        id: candidateId,
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        fileSize: parsed.fileSize,
        uploadedAt: new Date().toISOString(),
        contentHash: parsed.contentHash,
        pageCount: parsed.pageCount,
        rawText: parsed.rawText,
        redactedText: '',
        status: 'queued',
        contactInfo: {
          fullName: null,
          email: null,
          phone: null,
          location: null,
          links: [],
          isolationNote:
            'Pending extraction; contact metadata remains isolated from comparisons.',
        },
      };
      workspaceStore.upsertCandidate(record);
      acceptedIds.push(candidateId);
    }

    void batchOrchestrator.runBatch(acceptedIds, { reuseExtraction: false });

    res.json({
      acceptedIds,
      candidates: workspaceStore.getCandidates(),
    });
  });

  // Re-evaluate existing candidates against updated JD without re-uploading resumes
  app.post('/api/evaluate', (req: Request, res: Response) => {
    const { candidateIds, reuseExtraction = true } = (req.body || {}) as {
      candidateIds?: string[];
      reuseExtraction?: boolean;
    };

    const allCandidates = workspaceStore.getCandidates();
    const targetIds =
      Array.isArray(candidateIds) && candidateIds.length > 0
        ? candidateIds.filter((id) => Boolean(workspaceStore.getCandidate(id)))
        : allCandidates.map((c) => c.id);

    if (targetIds.length === 0) {
      res.status(400).json({ error: 'No candidate resumes available to evaluate.' });
      return;
    }

    void batchOrchestrator.runBatch(targetIds, {
      reuseExtraction: Boolean(reuseExtraction),
    });

    res.json({
      started: true,
      targetCount: targetIds.length,
      reuseExtraction: Boolean(reuseExtraction),
    });
  });

  // Error recovery: retry a single candidate document
  app.post('/api/resumes/:id/retry', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const existing = workspaceStore.getCandidate(id);
    if (!existing) {
      res.status(404).json({ error: 'Candidate document not found.' });
      return;
    }

    const reuseExtraction = Boolean(existing.extraction);
    void batchOrchestrator.runBatch([id], { reuseExtraction });
    res.json({ started: true, candidateId: id, reuseExtraction });
  });

  // Manual candidate selection and reviewer notes for human evaluation
  app.patch('/api/resumes/:id/review', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const body = (req.body || {}) as {
      selectedForReview?: unknown;
      reviewNotes?: unknown;
    };
    if (
      body.selectedForReview !== undefined &&
      typeof body.selectedForReview !== 'boolean'
    ) {
      res.status(400).json({ error: 'selectedForReview must be a boolean.' });
      return;
    }
    if (
      body.reviewNotes !== undefined &&
      (typeof body.reviewNotes !== 'string' || body.reviewNotes.length > 2000)
    ) {
      res.status(400).json({
        error: 'reviewNotes must be a string up to 2000 characters.',
      });
      return;
    }

    const updated = workspaceStore.updateCandidate(id, (prev) => ({
      ...prev,
      selectedForReview:
        typeof body.selectedForReview === 'boolean'
          ? body.selectedForReview
          : prev.selectedForReview,
      reviewNotes:
        typeof body.reviewNotes === 'string'
          ? body.reviewNotes
          : prev.reviewNotes,
    }));

    if (!updated) {
      res.status(404).json({ error: 'Candidate document not found.' });
      return;
    }

    res.json({
      candidate: updated,
      candidates: workspaceStore.getCandidates(),
    });
  });

  // Delete an individual resume document
  app.delete('/api/resumes/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const removed = workspaceStore.deleteCandidate(id);
    if (!removed) {
      res.status(404).json({ error: 'Candidate document not found.' });
      return;
    }
    res.json({ deleted: true, candidates: workspaceStore.getCandidates() });
  });

  // Clear all uploaded resumes
  app.delete('/api/resumes', (_req: Request, res: Response) => {
    workspaceStore.clearCandidates();
    res.json({ cleared: true, candidates: [] });
  });

  // Load 15 clearly labelled fictional test resumes (replaces existing workspace if requested)
  app.post('/api/resumes/load-fictional-15', async (req: Request, res: Response) => {
    const { replaceExisting = true } = (req.body || {}) as {
      replaceExisting?: boolean;
    };
    const suite = getFictional15ResumeSuite();
    if (replaceExisting) {
      workspaceStore.clearCandidates();
    }
    const existingCount = workspaceStore.getCandidates().length;
    const capacityCheck = validateBatchCapacity(existingCount, suite.length);
    if (!capacityCheck.allowed) {
      res.status(400).json({ error: capacityCheck.error });
      return;
    }

    const acceptedIds: string[] = [];
    for (const item of suite) {
      const parsed = await parseResumeBuffer(
        item.fileName,
        Buffer.from(item.content, 'utf8')
      );
      const candidateId = `cand_${crypto.randomUUID().slice(0, 8)}`;
      const record: CandidateRecord = {
        id: candidateId,
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        fileSize: parsed.fileSize,
        uploadedAt: new Date().toISOString(),
        contentHash: parsed.contentHash,
        pageCount: parsed.pageCount,
        rawText: parsed.rawText,
        redactedText: '',
        status: 'queued',
        contactInfo: {
          fullName: null,
          email: null,
          phone: null,
          location: null,
          links: [],
          isolationNote:
            'Pending extraction; contact metadata remains isolated from comparisons.',
        },
      };
      workspaceStore.upsertCandidate(record);
      acceptedIds.push(candidateId);
    }

    void batchOrchestrator.runBatch(acceptedIds, { reuseExtraction: false });

    res.json({
      acceptedIds,
      candidates: workspaceStore.getCandidates(),
    });
  });

  // Allow human reviewers to inspect and correct individual skill comparisons
  app.patch(
    '/api/resumes/:id/comparisons/:requirementId',
    (req: Request, res: Response) => {
      const id = String(req.params.id);
      const requirementId = String(req.params.requirementId);
      const body = (req.body || {}) as { verdict?: unknown; note?: unknown };
      const parsedVerdict = EvidenceVerdictSchema.safeParse(body.verdict);
      if (!parsedVerdict.success) {
        res.status(400).json({ error: 'Invalid requirement verdict value.' });
        return;
      }
      const note = typeof body.note === 'string' ? body.note.slice(0, 1000) : '';

      const updated = workspaceStore.updateCandidate(id, (prev) => {
        const override = {
          verdict: parsedVerdict.data,
          note,
          updatedAt: new Date().toISOString(),
        };
        const updateList = (list?: CandidateRecord['comparisons']) =>
          list?.map((comp) =>
            comp.requirementId === requirementId
              ? { ...comp, reviewerOverride: override }
              : comp
          );
        return {
          ...prev,
          comparisons: updateList(prev.comparisons),
          report: prev.report
            ? {
                ...prev.report,
                matchedRequirements:
                  updateList(prev.report.matchedRequirements) ||
                  prev.report.matchedRequirements,
              }
            : prev.report,
        };
      });

      if (!updated) {
        res.status(404).json({ error: 'Candidate document not found.' });
        return;
      }

      res.json({
        candidate: updated,
        candidates: workspaceStore.getCandidates(),
      });
    }
  );

  // Accuracy Lab — Ground-Truth Benchmark Endpoints
  app.get('/api/benchmarks', (_req: Request, res: Response) => {
    const datasets = workspaceStore.getBenchmarks();
    const candidates = workspaceStore.getCandidates();
    const reports = datasets.map((d) => evaluateBenchmark(d, candidates));
    res.json({ datasets, reports });
  });

  app.post('/api/benchmarks/import', (req: Request, res: Response) => {
    try {
      const { name, format, content, source } = (req.body || {}) as {
        name?: string;
        format?: 'json' | 'csv';
        content?: string;
        source?: 'organiser_benchmark' | 'synthetic_test';
      };

      if (!content || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ error: 'Annotation payload content is required.' });
        return;
      }
      const resolvedFormat = format === 'csv' ? 'csv' : 'json';
      const annotations =
        resolvedFormat === 'csv'
          ? parseGroundTruthCsv(content)
          : parseGroundTruthJson(content);

      const dataset: BenchmarkDataset = {
        id: `bench_${crypto.randomUUID().slice(0, 8)}`,
        name:
          (name || '').trim() ||
          `Imported ${resolvedFormat.toUpperCase()} Ground Truth`,
        source:
          source === 'synthetic_test' ? 'synthetic_test' : 'organiser_benchmark',
        format: resolvedFormat,
        importedAt: new Date().toISOString(),
        annotations,
      };
      workspaceStore.upsertBenchmark(dataset);

      const candidates = workspaceStore.getCandidates();
      const report = evaluateBenchmark(dataset, candidates);
      res.json({
        dataset,
        report,
        datasets: workspaceStore.getBenchmarks(),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Failed to parse ground-truth annotations.',
      });
    }
  });

  app.post('/api/benchmarks/load-synthetic', (_req: Request, res: Response) => {
    const dataset = getSynthetic15GroundTruthDataset();
    workspaceStore.upsertBenchmark(dataset);
    const candidates = workspaceStore.getCandidates();
    res.json({
      dataset,
      report: evaluateBenchmark(dataset, candidates),
      datasets: workspaceStore.getBenchmarks(),
    });
  });

  app.delete('/api/benchmarks/:id', (req: Request, res: Response) => {
    const removed = workspaceStore.deleteBenchmark(String(req.params.id));
    if (!removed) {
      res.status(404).json({ error: 'Benchmark dataset not found.' });
      return;
    }
    res.json({ deleted: true, datasets: workspaceStore.getBenchmarks() });
  });

  // Compulsory Interview Email Endpoints (Server-Side SMTP / Gmail API with Safety Controls)
  app.get('/api/email/config', (_req: Request, res: Response) => {
    res.json({
      emailConfig: getEmailRuntimeConfig(),
      communications: workspaceStore.getCommunications(),
    });
  });

  app.post('/api/email/validate', (req: Request, res: Response) => {
    const body = req.body || {};
    const check = validateInterviewEmailRequest(
      {
        candidateId: String(body.candidateId || ''),
        candidateFileName: String(body.candidateFileName || ''),
        candidateName: String(body.candidateName || ''),
        jobTitle: String(body.jobTitle || ''),
        organisationName: String(body.organisationName || ''),
        recipientEmail: String(body.recipientEmail || ''),
        subject: String(body.subject || ''),
        body: String(body.body || ''),
        mode: body.mode === 'test' ? 'test' : 'live',
        confirmedByUser: true,
        allowDuplicateResend: Boolean(body.allowDuplicateResend),
      },
      workspaceStore.getCommunications()
    );
    res.json({ check, emailConfig: getEmailRuntimeConfig() });
  });

  app.post('/api/email/send', async (req: Request, res: Response) => {
    const body = req.body || {};
    const candidateId = String(body.candidateId || '');
    const candidate = workspaceStore.getCandidate(candidateId);
    if (!candidate) {
      res.status(404).json({ error: 'Candidate document not found.' });
      return;
    }
    if (!candidate.selectedForReview) {
      res.status(400).json({
        error:
          'Invitations can only be sent to manually selected candidates. Select this candidate for human review first.',
      });
      return;
    }

    const result = await sendInterviewEmail(
      {
        candidateId: candidate.id,
        candidateFileName: candidate.fileName,
        candidateName: String(
          body.candidateName || candidate.contactInfo.fullName || 'Candidate'
        ),
        jobTitle: String(
          body.jobTitle || workspaceStore.getJobDescription().title
        ),
        organisationName: String(body.organisationName || 'Hiring Team'),
        recipientEmail: String(
          body.recipientEmail || candidate.contactInfo.email || ''
        ),
        subject: String(body.subject || ''),
        body: String(body.body || ''),
        mode: body.mode === 'test' ? 'test' : 'live',
        confirmedByUser: Boolean(body.confirmedByUser),
        allowDuplicateResend: Boolean(body.allowDuplicateResend),
      },
      workspaceStore.getCommunications()
    );

    workspaceStore.appendCommunication(result.record);

    res.status(result.httpStatus).json({
      ok: result.ok,
      record: result.record,
      communications: workspaceStore.getCommunications(),
      error: result.ok ? undefined : result.record.error,
    });
  });

  // Clear execution log
  app.delete('/api/events', (_req: Request, res: Response) => {
    workspaceStore.clearEvents();
    res.json({ cleared: true });
  });

  // Vite middleware in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Talent Nexus Phase 1 server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Talent Nexus server:', err);
  process.exit(1);
});
