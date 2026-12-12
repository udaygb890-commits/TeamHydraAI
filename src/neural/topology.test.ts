import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNeuralTopology,
  computeAgentStates,
  computeDocumentNodeLayouts,
  derivePacketFromEvent,
} from './topology';
import { CandidateRecord, ExecutionEvent } from '../shared/types';

function makeCandidate(
  idx: number,
  overrides: Partial<CandidateRecord> = {}
): CandidateRecord {
  return {
    id: `cand_${idx}`,
    fileName: `FICTIONAL_${String(idx).padStart(2, '0')}_Resume.pdf`,
    fileType: 'pdf',
    fileSize: 24000,
    uploadedAt: '2026-01-01T00:00:00.000Z',
    contentHash: `hash_${idx}`,
    pageCount: 2,
    rawText: 'Sample text',
    redactedText: 'Sample text',
    status: 'queued',
    contactInfo: {
      fullName: null,
      email: null,
      phone: null,
      location: null,
      links: [],
      isolationNote: 'Isolated',
    },
    ...overrides,
  };
}

test('buildNeuralTopology generates 4 clusters with 80-150 decorative particles each and hub bridges', () => {
  const topo = buildNeuralTopology();
  assert.equal(topo.clusters.length, 4);

  for (const cluster of topo.clusters) {
    const count = topo.particles.filter(
      (p) => p.clusterId === cluster.id
    ).length;
    assert.ok(
      count >= 80 && count <= 150,
      `Expected 80-150 particles for ${cluster.id}, got ${count}`
    );
  }

  assert.ok(topo.filaments.length > 500, 'Expected rich neural filament network');
  assert.ok(
    topo.bridgePaths.some((b) => b.from === 'hub' && b.to === 'resume_extraction')
  );
  assert.ok(
    topo.bridgePaths.some(
      (b) => b.from === 'resume_extraction' && b.to === 'skill_matching'
    )
  );
});

test('computeDocumentNodeLayouts creates exactly 15 identifiable nodes for 15 uploaded resumes', () => {
  const candidates: CandidateRecord[] = Array.from({ length: 15 }, (_, i) =>
    makeCandidate(i + 1, {
      status:
        i < 5
          ? 'completed'
          : i < 8
            ? 'evaluating'
            : i < 10
              ? 'extracting'
              : i === 10
                ? 'failed'
                : 'queued',
      activeAgent:
        i >= 5 && i < 8
          ? 'skill_matching'
          : i >= 8 && i < 10
            ? 'resume_extraction'
            : undefined,
      selectedForReview: i === 0,
    })
  );

  const nodes = computeDocumentNodeLayouts(candidates);
  assert.equal(nodes.length, 15);
  assert.equal(new Set(nodes.map((n) => n.candidateId)).size, 15);

  const skillAnchored = nodes.filter((n) => n.anchorId === 'skill_matching');
  assert.equal(skillAnchored.length, 3);
  const completedAnchored = nodes.filter(
    (n) => n.status === 'completed' && n.anchorId === 'report_validation'
  );
  assert.equal(completedAnchored.length, 5);
  assert.equal(nodes.find((n) => n.candidateId === 'cand_1')?.selectedForReview, true);
});

test('computeAgentStates reflects idle, processing, completed, and failed states accurately', () => {
  const idleStates = computeAgentStates([], [], false);
  assert.equal(idleStates.resume_extraction.state, 'idle');
  assert.equal(idleStates.report_validation.state, 'idle');

  const activeCandidates: CandidateRecord[] = [
    makeCandidate(1, {
      status: 'evaluating',
      activeAgent: 'evidence_comparison',
      extraction: {
        documentLabel: 'Doc 1',
        summaryOfDocumentedScope: 'Summary',
        skills: [],
        experience: [],
        education: [],
        certifications: [],
        missingFields: [],
        unsupportedOrVagueClaims: [],
        sourceReferences: [],
        contentHash: 'h1',
        validatedAt: '2026-01-01T00:00:00.000Z',
      },
      skillMatches: [
        {
          requirementId: 'req_1',
          requirementLabel: 'TS',
          candidateMatchedSkills: ['TS'],
          relatedSkillsForReview: [],
          initialClassification: 'exact_match',
          reasoning: 'Matched',
        },
      ],
    }),
    makeCandidate(2, {
      status: 'failed',
      error: 'Provider timeout',
    }),
  ];

  const states = computeAgentStates(activeCandidates, [], false);
  assert.equal(states.evidence_comparison.state, 'processing');
  assert.equal(states.skill_matching.state, 'completed');
  assert.equal(states.resume_extraction.state, 'failed');
  assert.equal(states.resume_extraction.lastError, 'Provider timeout');
  assert.equal(states.report_validation.state, 'idle');
});

test('derivePacketFromEvent creates luminous packet trajectories from genuine SSE handoff and failure events', () => {
  const handoff: ExecutionEvent = {
    id: 'ev_1',
    timestamp: '2026-01-01T00:00:00.000Z',
    type: 'agent_handoff',
    runId: 'run_1',
    agentId: 'resume_extraction',
    targetAgentId: 'skill_matching',
    status: 'succeeded',
    message: 'Handoff to Skill Matching',
  };
  const packet = derivePacketFromEvent(handoff);
  assert.ok(packet);
  assert.equal(packet.eventType, 'agent_handoff');
  assert.equal(packet.colorHex, '#22D3EE');

  const failure: ExecutionEvent = {
    id: 'ev_2',
    timestamp: '2026-01-01T00:00:01.000Z',
    type: 'failure',
    runId: 'run_1',
    agentId: 'evidence_comparison',
    status: 'failed',
    message: 'Rate limit exceeded',
  };
  const failPacket = derivePacketFromEvent(failure);
  assert.ok(failPacket);
  assert.equal(failPacket.colorHex, '#F43F5E');
});
