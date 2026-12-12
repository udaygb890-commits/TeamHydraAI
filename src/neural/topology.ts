import {
  AGENT_LABELS,
  AgentId,
  CandidateRecord,
  ExecutionEvent,
} from '../shared/types';

export type Vec3 = [number, number, number];

export type AgentVisualState = 'idle' | 'processing' | 'completed' | 'failed';

export interface NeuralClusterSpec {
  id: AgentId;
  shortName: string;
  label: string;
  role: string;
  colorHex: string;
  accentHex: string;
  center: Vec3;
  cameraOffset: Vec3;
  particleCount: number;
}

export interface DecorativeParticle {
  id: number;
  clusterId: AgentId | 'hub';
  position: Vec3;
  baseRadius: number;
  phase: number;
  colorHex: string;
}

export interface NeuralFilament {
  start: Vec3;
  end: Vec3;
  clusterId: AgentId | 'bridge';
  colorHex: string;
  opacity: number;
}

export interface NeuralGraphTopology {
  hubCenter: Vec3;
  clusters: NeuralClusterSpec[];
  particles: DecorativeParticle[];
  filaments: NeuralFilament[];
  bridgePaths: Array<{
    from: AgentId | 'hub';
    to: AgentId | 'hub';
    control: Vec3;
    start: Vec3;
    end: Vec3;
    colorHex: string;
  }>;
}

export interface AgentRuntimeTelemetry {
  id: AgentId;
  state: AgentVisualState;
  activeCount: number;
  completedCount: number;
  failedCount: number;
  lastLatencyMs?: number;
  lastMessage?: string;
  lastError?: string;
}

export interface DocumentNodeLayout {
  candidateId: string;
  fileName: string;
  shortLabel: string;
  fileType: 'pdf' | 'docx' | 'txt';
  status: CandidateRecord['status'];
  anchorId: AgentId | 'hub';
  position: Vec3;
  anchorPosition: Vec3;
  colorHex: string;
  selectedForReview: boolean;
  hasError: boolean;
}

export interface PacketTrajectory {
  id: string;
  from: Vec3;
  control: Vec3;
  to: Vec3;
  colorHex: string;
  durationSec: number;
  eventType: ExecutionEvent['type'];
  label: string;
  isFeedbackLoop?: boolean;
}

export const HUB_CENTER: Vec3 = [0, 0, 0];

export const NEURAL_CLUSTERS: NeuralClusterSpec[] = [
  {
    id: 'resume_extraction',
    shortName: 'Extraction',
    label: AGENT_LABELS.resume_extraction,
    role: 'Parses documents, isolates PII, extracts structured evidence & missing fields',
    colorHex: '#A855F7',
    accentHex: '#C084FC',
    center: [-8.4, 4.2, 4.2],
    cameraOffset: [-3.8, 2.0, 11.2],
    particleCount: 112,
  },
  {
    id: 'skill_matching',
    shortName: 'Skill Match',
    label: AGENT_LABELS.skill_matching,
    role: 'Maps documented skills against mandatory and preferred job requirements',
    colorHex: '#06B6D4',
    accentHex: '#22D3EE',
    center: [8.4, 4.5, 3.2],
    cameraOffset: [3.8, 2.2, 11.2],
    particleCount: 112,
  },
  {
    id: 'evidence_comparison',
    shortName: 'Evidence',
    label: AGENT_LABELS.evidence_comparison,
    role: 'Verifies verbatim quotes, distinguishes exact matches from unsupported claims',
    colorHex: '#10B981',
    accentHex: '#34D399',
    center: [7.8, -4.3, -4.4],
    cameraOffset: [4.2, 1.9, 11.4],
    particleCount: 112,
  },
  {
    id: 'report_validation',
    shortName: 'Validation',
    label: AGENT_LABELS.report_validation,
    role: 'Synthesizes individual reports and runs deterministic consistency audits',
    colorHex: '#F59E0B',
    accentHex: '#FBBF24',
    center: [-7.8, -4.1, -4.0],
    cameraOffset: [-4.2, 1.9, 11.4],
    particleCount: 112,
  },
];

export const CLUSTER_MAP: Record<AgentId, NeuralClusterSpec> = {
  resume_extraction: NEURAL_CLUSTERS[0],
  skill_matching: NEURAL_CLUSTERS[1],
  evidence_comparison: NEURAL_CLUSTERS[2],
  report_validation: NEURAL_CLUSTERS[3],
};

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distSq(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

export function evalQuadraticBezier(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  t: number
): Vec3 {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  return [
    uu * p0[0] + 2 * u * t * p1[0] + tt * p2[0],
    uu * p0[1] + 2 * u * t * p1[1] + tt * p2[1],
    uu * p0[2] + 2 * u * t * p1[2] + tt * p2[2],
  ];
}

/**
 * Deterministically builds an organic 3D digital-brain neural topology:
 * - 4 distinct organic neural clusters (112 decorative particles each = 448 cluster particles)
 * - 64 central orchestration hub bridge particles
 * - Fine intra-cluster branching dendrites + multi-strand curved inter-cluster pathways
 */
export function buildNeuralTopology(seed = 202604): NeuralGraphTopology {
  const rand = createMulberry32(seed);
  const particles: DecorativeParticle[] = [];
  const filaments: NeuralFilament[] = [];
  const bridgePaths: NeuralGraphTopology['bridgePaths'] = [];

  let nextParticleId = 0;

  for (const cluster of NEURAL_CLUSTERS) {
    const clusterParticles: DecorativeParticle[] = [];
    const [cx, cy, cz] = cluster.center;

    // 3 organic sub-lobes per cluster so it looks like a living neural cortex, not a plain ball
    const lobes: Vec3[] = [
      [cx, cy, cz],
      [
        cx + (rand() - 0.5) * 3.4,
        cy + (rand() - 0.5) * 2.8,
        cz + (rand() - 0.5) * 3.2,
      ],
      [
        cx + (rand() - 0.5) * 3.6,
        cy + (rand() - 0.5) * 2.6,
        cz + (rand() - 0.5) * 3.0,
      ],
    ];

    for (let i = 0; i < cluster.particleCount; i++) {
      const lobe = lobes[i % lobes.length];
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      // Radial density biased toward core + filamentous tendrils outward
      const isTendril = i % 7 === 0;
      const r = isTendril
        ? 3.1 + rand() * 2.7
        : 1.35 + Math.pow(rand(), 0.72) * 3.1;

      // Slight organic pull toward the central hub for dendrite continuity
      const hubPull = isTendril ? 0.16 : 0.04;
      const px =
        lobe[0] + Math.sin(phi) * Math.cos(theta) * r - cx * hubPull;
      const py =
        lobe[1] + Math.sin(phi) * Math.sin(theta) * r * 0.85 - cy * hubPull;
      const pz = lobe[2] + Math.cos(phi) * r - cz * hubPull;

      const p: DecorativeParticle = {
        id: nextParticleId++,
        clusterId: cluster.id,
        position: [px, py, pz],
        baseRadius: 0.065 + rand() * 0.085,
        phase: rand() * Math.PI * 2,
        colorHex: i % 3 === 0 ? cluster.accentHex : cluster.colorHex,
      };
      clusterParticles.push(p);
      particles.push(p);
    }

    // Intra-cluster branching neural filaments (connect each particle to 2 closest neighbors + core trunks)
    for (let i = 0; i < clusterParticles.length; i++) {
      const a = clusterParticles[i];
      let nearest1 = -1;
      let nearest2 = -1;
      let d1 = Infinity;
      let d2 = Infinity;

      for (let j = 0; j < clusterParticles.length; j++) {
        if (i === j) continue;
        const d = distSq(a.position, clusterParticles[j].position);
        if (d < d1) {
          d2 = d1;
          nearest2 = nearest1;
          d1 = d;
          nearest1 = j;
        } else if (d < d2) {
          d2 = d;
          nearest2 = j;
        }
      }

      if (nearest1 !== -1 && d1 < 8.5) {
        filaments.push({
          start: a.position,
          end: clusterParticles[nearest1].position,
          clusterId: cluster.id,
          colorHex: cluster.colorHex,
          opacity: 0.32,
        });
      }
      if (nearest2 !== -1 && d2 < 6.2 && i % 2 === 0) {
        filaments.push({
          start: a.position,
          end: clusterParticles[nearest2].position,
          clusterId: cluster.id,
          colorHex: cluster.accentHex,
          opacity: 0.22,
        });
      }

      // Connect inner particles directly into the functional agent core
      if (i % 5 === 0 && distSq(a.position, cluster.center) < 15) {
        filaments.push({
          start: cluster.center,
          end: a.position,
          clusterId: cluster.id,
          colorHex: cluster.accentHex,
          opacity: 0.42,
        });
      }
    }

    // Multi-strand organic neural pathways connecting each cluster to the central Orchestration Hub
    const mid: Vec3 = [
      cx * 0.5 + (rand() - 0.5) * 1.4,
      cy * 0.5 + 1.25 + (rand() - 0.5) * 0.8,
      cz * 0.5 + (rand() - 0.5) * 1.4,
    ];
    bridgePaths.push({
      from: 'hub',
      to: cluster.id,
      start: HUB_CENTER,
      control: mid,
      end: cluster.center,
      colorHex: cluster.colorHex,
    });

    const strandCount = 5;
    const segments = 10;
    for (let s = 0; s < strandCount; s++) {
      const spreadX = (rand() - 0.5) * 1.9;
      const spreadY = (rand() - 0.5) * 1.5;
      const spreadZ = (rand() - 0.5) * 1.9;
      const ctrl: Vec3 = [
        mid[0] + spreadX,
        mid[1] + spreadY,
        mid[2] + spreadZ,
      ];
      let prev = evalQuadraticBezier(HUB_CENTER, ctrl, cluster.center, 0);
      for (let k = 1; k <= segments; k++) {
        const pt = evalQuadraticBezier(
          HUB_CENTER,
          ctrl,
          cluster.center,
          k / segments
        );
        filaments.push({
          start: prev,
          end: pt,
          clusterId: 'bridge',
          colorHex: s % 2 === 0 ? cluster.colorHex : '#64748B',
          opacity: 0.34,
        });
        prev = pt;
      }
    }
  }

  // Subtle associative handoff fibers following LangGraph order (1->2->3->4)
  const handoffPairs: Array<[AgentId, AgentId]> = [
    ['resume_extraction', 'skill_matching'],
    ['skill_matching', 'evidence_comparison'],
    ['evidence_comparison', 'report_validation'],
  ];
  for (const [fromId, toId] of handoffPairs) {
    const fromCluster = CLUSTER_MAP[fromId];
    const toCluster = CLUSTER_MAP[toId];
    const ctrl: Vec3 = [
      (fromCluster.center[0] + toCluster.center[0]) * 0.36,
      (fromCluster.center[1] + toCluster.center[1]) * 0.36 + 1.6,
      (fromCluster.center[2] + toCluster.center[2]) * 0.36,
    ];
    bridgePaths.push({
      from: fromId,
      to: toId,
      start: fromCluster.center,
      control: ctrl,
      end: toCluster.center,
      colorHex: toCluster.accentHex,
    });

    const segments = 12;
    let prev = fromCluster.center;
    for (let k = 1; k <= segments; k++) {
      const pt = evalQuadraticBezier(
        fromCluster.center,
        ctrl,
        toCluster.center,
        k / segments
      );
      filaments.push({
        start: prev,
        end: pt,
        clusterId: 'bridge',
        colorHex: toCluster.colorHex,
        opacity: 0.2,
      });
      prev = pt;
    }
  }

  // Central Orchestration Hub ambient particles (fine halo around controller core)
  for (let i = 0; i < 64; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 1.6 + rand() * 2.2;
    particles.push({
      id: nextParticleId++,
      clusterId: 'hub',
      position: [
        Math.sin(phi) * Math.cos(theta) * r,
        Math.sin(phi) * Math.sin(theta) * r * 0.72,
        Math.cos(phi) * r,
      ],
      baseRadius: 0.055 + rand() * 0.055,
      phase: rand() * Math.PI * 2,
      colorHex: i % 2 === 0 ? '#94A3B8' : '#E2E8F0',
    });
  }

  return {
    hubCenter: HUB_CENTER,
    clusters: NEURAL_CLUSTERS,
    particles,
    filaments,
    bridgePaths,
  };
}

/**
 * Derives authentic agent operational states solely from real candidate records and SSE events.
 */
export function computeAgentStates(
  candidates: CandidateRecord[],
  events: ExecutionEvent[],
  isRunning: boolean
): Record<AgentId, AgentRuntimeTelemetry> {
  const result: Record<AgentId, AgentRuntimeTelemetry> = {
    resume_extraction: {
      id: 'resume_extraction',
      state: 'idle',
      activeCount: 0,
      completedCount: 0,
      failedCount: 0,
    },
    skill_matching: {
      id: 'skill_matching',
      state: 'idle',
      activeCount: 0,
      completedCount: 0,
      failedCount: 0,
    },
    evidence_comparison: {
      id: 'evidence_comparison',
      state: 'idle',
      activeCount: 0,
      completedCount: 0,
      failedCount: 0,
    },
    report_validation: {
      id: 'report_validation',
      state: 'idle',
      activeCount: 0,
      completedCount: 0,
      failedCount: 0,
    },
  };

  for (const cand of candidates) {
    if (cand.extraction) result.resume_extraction.completedCount += 1;
    if (cand.skillMatches && cand.skillMatches.length > 0) {
      result.skill_matching.completedCount += 1;
    }
    if (cand.comparisons && cand.comparisons.length > 0) {
      result.evidence_comparison.completedCount += 1;
    }
    if (cand.report) result.report_validation.completedCount += 1;

    if (
      cand.activeAgent &&
      (cand.status === 'extracting' || cand.status === 'evaluating')
    ) {
      result[cand.activeAgent].activeCount += 1;
    }

    if (cand.status === 'failed') {
      const failedAgent: AgentId = !cand.extraction
        ? 'resume_extraction'
        : !cand.skillMatches
          ? 'skill_matching'
          : !cand.comparisons
            ? 'evidence_comparison'
            : 'report_validation';
      result[failedAgent].failedCount += 1;
      if (cand.error) {
        result[failedAgent].lastError = cand.error;
      }
    }
  }

  // Inspect recent SSE events for latency, latest messages, and live JD-extraction activity
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (!ev.agentId) continue;
    const entry = result[ev.agentId];
    if (!entry.lastMessage) {
      entry.lastMessage = ev.message;
    }
    if (entry.lastLatencyMs === undefined && typeof ev.latencyMs === 'number') {
      entry.lastLatencyMs = ev.latencyMs;
    }
    if (!entry.lastError && ev.status === 'failed') {
      entry.lastError = ev.message;
    }
  }

  for (const agentId of Object.keys(result) as AgentId[]) {
    const item = result[agentId];
    if (item.activeCount > 0) {
      item.state = 'processing';
    } else if (item.failedCount > 0 && !isRunning) {
      item.state = 'failed';
    } else if (item.completedCount > 0) {
      item.state = 'completed';
    } else {
      item.state = 'idle';
    }
  }

  return result;
}

export function getDocumentStatusColor(
  status: CandidateRecord['status'],
  activeAgent?: AgentId
): string {
  if (status === 'failed') return '#F43F5E';
  if (status === 'completed') return '#34D399';
  if (status === 'extracting' || status === 'evaluating') {
    return activeAgent ? CLUSTER_MAP[activeAgent].accentHex : '#22D3EE';
  }
  if (status === 'extracted') return '#C084FC';
  return '#94A3B8';
}

function getAnchorForCandidate(cand: CandidateRecord): AgentId | 'hub' {
  if (
    cand.activeAgent &&
    (cand.status === 'extracting' || cand.status === 'evaluating')
  ) {
    return cand.activeAgent;
  }
  if (cand.status === 'completed') {
    return 'report_validation';
  }
  if (cand.status === 'failed') {
    if (!cand.extraction) return 'resume_extraction';
    if (!cand.skillMatches) return 'skill_matching';
    if (!cand.comparisons) return 'evidence_comparison';
    return 'report_validation';
  }
  if (cand.status === 'extracted') {
    return 'resume_extraction';
  }
  return 'hub';
}

/**
 * Dynamically maps each real uploaded resume (1-to-1) to a distinct 3D Document Node
 * orbiting its currently active agent (or hub/completed stage), cleanly separated from decorative particles.
 */
export function computeDocumentNodeLayouts(
  candidates: CandidateRecord[]
): DocumentNodeLayout[] {
  const buckets = new Map<AgentId | 'hub', CandidateRecord[]>();

  for (const cand of candidates) {
    const anchorId = getAnchorForCandidate(cand);
    const list = buckets.get(anchorId) || [];
    list.push(cand);
    buckets.set(anchorId, list);
  }

  const layouts: DocumentNodeLayout[] = [];

  for (const [anchorId, group] of buckets.entries()) {
    const anchorPos: Vec3 =
      anchorId === 'hub' ? HUB_CENTER : CLUSTER_MAP[anchorId].center;
    const orbitRadius = anchorId === 'hub' ? 4.4 : 5.4;

    group.forEach((cand, idx) => {
      const count = group.length;
      const angle = (idx / Math.max(count, 1)) * Math.PI * 2 + 0.35;
      const tier = Math.floor(idx / 8);
      const r = orbitRadius + tier * 1.45;
      const yOffset =
        Math.sin(angle * 2 + idx * 0.7) * 1.35 + (tier % 2 === 0 ? 0.6 : -0.6);

      const pos: Vec3 = [
        anchorPos[0] + Math.cos(angle) * r,
        anchorPos[1] + yOffset,
        anchorPos[2] + Math.sin(angle) * r,
      ];

      const shortLabel = cand.fileName
        .replace(/\.(pdf|docx|txt)$/i, '')
        .slice(0, 22);

      layouts.push({
        candidateId: cand.id,
        fileName: cand.fileName,
        shortLabel,
        fileType: cand.fileType,
        status: cand.status,
        anchorId,
        position: pos,
        anchorPosition: anchorPos,
        colorHex: getDocumentStatusColor(cand.status, cand.activeAgent),
        selectedForReview: Boolean(cand.selectedForReview),
        hasError: cand.status === 'failed',
      });
    });
  }

  return layouts;
}

/**
 * Converts a genuine SSE ExecutionEvent into a 3D luminous data packet trajectory.
 * Never fabricates events; returns null when an event has no directional agent transition.
 */
export function derivePacketFromEvent(
  event: ExecutionEvent
): PacketTrajectory | null {
  const fromPos: Vec3 = event.agentId
    ? CLUSTER_MAP[event.agentId].center
    : HUB_CENTER;

  if (event.type === 'agent_handoff' && event.agentId && event.targetAgentId) {
    const toPos = CLUSTER_MAP[event.targetAgentId].center;
    const isFeedbackLoop = Boolean(event.details?.isFeedbackLoop);
    const ctrl: Vec3 = isFeedbackLoop
      ? [
          (fromPos[0] + toPos[0]) * 0.4,
          Math.max(fromPos[1], toPos[1]) + 4.4,
          (fromPos[2] + toPos[2]) * 0.4 + 2.2,
        ]
      : [
          (fromPos[0] + toPos[0]) * 0.3,
          (fromPos[1] + toPos[1]) * 0.3 + 2.2,
          (fromPos[2] + toPos[2]) * 0.3,
        ];
    return {
      id: `${event.id}_handoff`,
      from: fromPos,
      control: ctrl,
      to: toPos,
      colorHex: isFeedbackLoop
        ? '#FB7185'
        : CLUSTER_MAP[event.targetAgentId].accentHex,
      durationSec: isFeedbackLoop ? 1.85 : 1.45,
      eventType: event.type,
      label: isFeedbackLoop
        ? `Validation Loop → ${CLUSTER_MAP[event.targetAgentId].shortName}`
        : `Handoff → ${CLUSTER_MAP[event.targetAgentId].shortName}`,
      isFeedbackLoop,
    };
  }

  if (event.type === 'agent_activation' && event.agentId) {
    const target = CLUSTER_MAP[event.agentId];
    const ctrl: Vec3 = [
      target.center[0] * 0.5,
      target.center[1] * 0.5 + 1.8,
      target.center[2] * 0.5,
    ];
    return {
      id: `${event.id}_activate`,
      from: HUB_CENTER,
      control: ctrl,
      to: target.center,
      colorHex: target.accentHex,
      durationSec: 1.1,
      eventType: event.type,
      label: `Activate ${target.shortName}`,
    };
  }

  if (
    (event.type === 'model_call' || event.type === 'tool_execution') &&
    event.agentId
  ) {
    const target = CLUSTER_MAP[event.agentId];
    const outbound = event.status === 'started';
    const start = outbound ? HUB_CENTER : target.center;
    const end = outbound ? target.center : HUB_CENTER;
    const ctrl: Vec3 = [
      target.center[0] * 0.5 + (outbound ? 0.9 : -0.9),
      target.center[1] * 0.5 + 1.4,
      target.center[2] * 0.5,
    ];
    return {
      id: `${event.id}_call`,
      from: start,
      control: ctrl,
      to: end,
      colorHex: event.type === 'tool_execution' ? '#E2E8F0' : target.accentHex,
      durationSec: 1.0,
      eventType: event.type,
      label: event.toolName || event.model || 'Model Call',
    };
  }

  if (event.type === 'validation' || event.type === 'completion') {
    const start = event.agentId
      ? CLUSTER_MAP[event.agentId].center
      : CLUSTER_MAP.report_validation.center;
    const ctrl: Vec3 = [start[0] * 0.5, start[1] * 0.5 + 2.0, start[2] * 0.5];
    return {
      id: `${event.id}_done`,
      from: start,
      control: ctrl,
      to: HUB_CENTER,
      colorHex: event.type === 'completion' ? '#34D399' : '#FBBF24',
      durationSec: 1.25,
      eventType: event.type,
      label: event.type === 'completion' ? 'Report Complete' : 'Validated',
    };
  }

  if (event.type === 'failure') {
    const start = event.agentId
      ? CLUSTER_MAP[event.agentId].center
      : HUB_CENTER;
    const end = event.agentId ? HUB_CENTER : CLUSTER_MAP.resume_extraction.center;
    const ctrl: Vec3 = [
      (start[0] + end[0]) * 0.5,
      (start[1] + end[1]) * 0.5 + 2.2,
      (start[2] + end[2]) * 0.5,
    ];
    return {
      id: `${event.id}_fail`,
      from: start,
      control: ctrl,
      to: end,
      colorHex: '#F43F5E',
      durationSec: 1.35,
      eventType: event.type,
      label: 'Execution Failure',
    };
  }

  return null;
}
