import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  AGENT_LABELS,
  CandidateRecord,
  ExecutionEvent,
} from '../../shared/types';
import { runCandidateEvaluationGraph } from '../agents/talentGraph';
import { workspaceStore } from '../store/workspaceStore';

const BOUNDED_CONCURRENCY = 3;

class BatchOrchestrator extends EventEmitter {
  private activePromises: Set<Promise<void>> = new Set();

  emitExecutionEvent(
    partial: Omit<ExecutionEvent, 'id' | 'timestamp'>
  ): ExecutionEvent {
    const event: ExecutionEvent = {
      ...partial,
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    };
    workspaceStore.appendEvent(event);
    this.emit('execution_event', event);
    return event;
  }

  async runBatch(
    candidateIds: string[],
    options: { reuseExtraction: boolean }
  ): Promise<{ runId: string; completed: number; failed: number }> {
    const runId = `run_${crypto.randomUUID().slice(0, 8)}`;
    const jd = workspaceStore.getJobDescription();

    workspaceStore.setRunState(true, runId);
    this.emitExecutionEvent({
      type: 'document_processing',
      runId,
      status: 'started',
      message: `Starting bounded parallel batch (${candidateIds.length} document(s), max concurrency ${BOUNDED_CONCURRENCY})`,
      details: {
        candidateCount: candidateIds.length,
        reuseExtraction: options.reuseExtraction,
        maxConcurrency: BOUNDED_CONCURRENCY,
      },
    });

    let completed = 0;
    let failed = 0;
    const queue = [...candidateIds];

    const worker = async () => {
      while (queue.length > 0) {
        const candidateId = queue.shift();
        if (!candidateId) break;

        const candidate = workspaceStore.getCandidate(candidateId);
        if (!candidate) continue;

        const canReuse =
          options.reuseExtraction &&
          Boolean(candidate.extraction) &&
          Boolean(candidate.redactedText);

        workspaceStore.updateCandidate(candidateId, (prev) => ({
          ...prev,
          status: canReuse ? 'evaluating' : 'extracting',
          activeAgent: canReuse ? 'skill_matching' : 'resume_extraction',
          error: undefined,
        }));

        this.emitExecutionEvent({
          type: 'document_processing',
          runId,
          candidateId,
          fileName: candidate.fileName,
          status: 'started',
          message: canReuse
            ? `Re-evaluating ${candidate.fileName} against updated job description (reusing cached extraction)`
            : `Processing ${candidate.fileName} (${candidate.fileType.toUpperCase()}, ${candidate.pageCount} page(s))`,
        });

        try {
          const result = await runCandidateEvaluationGraph({
            runId,
            candidate,
            jobDescription: jd,
            reuseExtraction: canReuse,
            emit: (ev) => {
              if (ev.type === 'agent_activation' && ev.agentId) {
                workspaceStore.updateCandidate(candidateId, (prev) => ({
                  ...prev,
                  status:
                    ev.agentId === 'resume_extraction'
                      ? 'extracting'
                      : 'evaluating',
                  activeAgent: ev.agentId,
                }));
              }
              this.emitExecutionEvent(ev);
            },
          });

          workspaceStore.updateCandidate(candidateId, (prev) => ({
            ...prev,
            status: 'completed',
            activeAgent: undefined,
            error: undefined,
            contactInfo: result.contactInfo,
            redactedText: result.redactedText,
            extraction: result.extraction,
            skillMatches: result.skillMatches,
            comparisons: result.comparisons,
            report: result.report,
            executionMetrics: result.executionMetrics,
          }));
          completed++;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unknown processing failure';
          const current = workspaceStore.getCandidate(candidateId);
          const failedAgent = current?.activeAgent;

          workspaceStore.updateCandidate(candidateId, (prev) => ({
            ...prev,
            status: 'failed',
            activeAgent: undefined,
            error: message,
          }));

          this.emitExecutionEvent({
            type: 'failure',
            runId,
            candidateId,
            fileName: candidate.fileName,
            agentId: failedAgent,
            status: 'failed',
            message: `${failedAgent ? AGENT_LABELS[failedAgent] : 'Pipeline'} failed for ${candidate.fileName}: ${message}`,
          });
          failed++;
        }
      }
    };

    const workerCount = Math.min(BOUNDED_CONCURRENCY, candidateIds.length);
    const workers = Array.from({ length: workerCount }, () => worker());
    const batchPromise = Promise.all(workers).then(() => undefined);
    this.activePromises.add(batchPromise);

    try {
      await batchPromise;
    } finally {
      this.activePromises.delete(batchPromise);
      workspaceStore.setRunState(false, null);
      this.emitExecutionEvent({
        type: failed > 0 && completed === 0 ? 'failure' : 'completion',
        runId,
        status: failed > 0 && completed === 0 ? 'failed' : 'succeeded',
        message: `Batch ${runId} finished: ${completed} completed, ${failed} failed`,
        details: { completed, failed },
      });
    }

    return { runId, completed, failed };
  }
}

export const batchOrchestrator = new BatchOrchestrator();
