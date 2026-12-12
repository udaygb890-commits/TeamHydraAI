import fs from 'node:fs';
import path from 'node:path';
import {
  BenchmarkDataset,
  CandidateRecord,
  EmailCommunicationRecord,
  ExecutionEvent,
  JobDescriptionSpec,
} from '../../shared/types';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const WORKSPACE_FILE = path.join(DATA_DIR, 'workspace.json');
const MAX_STORED_EVENTS = 250;

export const DEFAULT_JOB_DESCRIPTION: JobDescriptionSpec = {
  id: 'jd_default_01',
  title: 'Senior Full-Stack & Distributed Systems Engineer',
  rawText: `Role: Senior Full-Stack & Distributed Systems Engineer

Mandatory Qualifications:
- 4+ years of production experience building backend services with TypeScript and Node.js.
- Hands-on relational database architecture and query optimization with PostgreSQL.
- Experience designing event-driven or streaming APIs (Server-Sent Events, WebSockets, or message queues).
- Proven ability to write automated unit and integration tests for critical backend workflows.

Preferred Qualifications:
- Production experience with React 18/19 and modern state management.
- Experience orchestrating multi-step LLM or agent workflows (LangGraph, LangChain, or structured tool calling).
- Cloud deployment experience with Docker containers on GCP or AWS.`,
  requirements: [
    {
      id: 'req_1',
      label: '4+ years TypeScript & Node.js backend services',
      category: 'Backend Engineering',
      priority: 'mandatory',
      evidenceCriteria:
        'Documented production backend roles using TypeScript and Node.js with explicit tenure or project scope.',
    },
    {
      id: 'req_2',
      label: 'PostgreSQL schema design & optimization',
      category: 'Data Storage',
      priority: 'mandatory',
      evidenceCriteria:
        'Concrete mention of PostgreSQL database design, migrations, indexing, or query tuning.',
    },
    {
      id: 'req_3',
      label: 'Event-driven or streaming APIs (SSE / WebSockets / Queues)',
      category: 'Architecture',
      priority: 'mandatory',
      evidenceCriteria:
        'Documented implementation of real-time streaming endpoints, SSE, WebSockets, or async queues.',
    },
    {
      id: 'req_4',
      label: 'Automated backend testing',
      category: 'Quality Engineering',
      priority: 'mandatory',
      evidenceCriteria:
        'Evidence of writing unit or integration tests in production projects.',
    },
    {
      id: 'req_5',
      label: 'React 18/19 frontend development',
      category: 'Frontend Engineering',
      priority: 'preferred',
      evidenceCriteria:
        'Production UI engineering using React.',
    },
    {
      id: 'req_6',
      label: 'LLM / Multi-Agent orchestration (LangGraph or tool calling)',
      category: 'AI Engineering',
      priority: 'preferred',
      evidenceCriteria:
        'Hands-on work building structured agent pipelines, LangGraph, or tool-calling systems.',
    },
    {
      id: 'req_7',
      label: 'Docker containerization on GCP or AWS',
      category: 'Infrastructure',
      priority: 'preferred',
      evidenceCriteria:
        'Documented container deployment workflows on cloud infrastructure.',
    },
  ],
  updatedAt: new Date().toISOString(),
};

export interface PersistedWorkspace {
  jobDescription: JobDescriptionSpec;
  candidates: CandidateRecord[];
  recentEvents: ExecutionEvent[];
  benchmarks?: BenchmarkDataset[];
  communications?: EmailCommunicationRecord[];
}

class WorkspaceStore {
  private jobDescription: JobDescriptionSpec = DEFAULT_JOB_DESCRIPTION;
  private candidates: Map<string, CandidateRecord> = new Map();
  private recentEvents: ExecutionEvent[] = [];
  private benchmarks: Map<string, BenchmarkDataset> = new Map();
  private communications: EmailCommunicationRecord[] = [];
  private activeRunId: string | null = null;
  private isRunning = false;

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(WORKSPACE_FILE)) {
        return;
      }
      const raw = fs.readFileSync(WORKSPACE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      if (parsed.jobDescription) {
        this.jobDescription = parsed.jobDescription;
      }
      if (Array.isArray(parsed.candidates)) {
        this.candidates.clear();
        for (const c of parsed.candidates) {
          // Reset any mid-flight status if server restarted unexpectedly
          const normalizedStatus =
            c.status === 'extracting' || c.status === 'evaluating'
              ? c.extraction
                ? 'extracted'
                : 'queued'
              : c.status;
          this.candidates.set(c.id, {
            ...c,
            status: normalizedStatus,
            activeAgent: undefined,
          });
        }
      }
      if (Array.isArray(parsed.recentEvents)) {
        this.recentEvents = parsed.recentEvents.slice(-MAX_STORED_EVENTS);
      }
      if (Array.isArray(parsed.benchmarks)) {
        this.benchmarks.clear();
        for (const b of parsed.benchmarks) {
          this.benchmarks.set(b.id, b);
        }
      }
      if (Array.isArray(parsed.communications)) {
        this.communications = parsed.communications.slice(-200);
      }
    } catch {
      // Ignore corrupt cache and start clean
    }
  }

  private saveToDisk() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const payload: PersistedWorkspace = {
        jobDescription: this.jobDescription,
        candidates: Array.from(this.candidates.values()),
        recentEvents: this.recentEvents.slice(-MAX_STORED_EVENTS),
        benchmarks: Array.from(this.benchmarks.values()),
        communications: this.communications.slice(-200),
      };
      const tmpFile = `${WORKSPACE_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpFile, WORKSPACE_FILE);
    } catch {
      // Non-fatal persistence error
    }
  }

  getJobDescription(): JobDescriptionSpec {
    return this.jobDescription;
  }

  setJobDescription(jd: JobDescriptionSpec) {
    this.jobDescription = jd;
    this.saveToDisk();
  }

  getCandidates(): CandidateRecord[] {
    return Array.from(this.candidates.values());
  }

  getCandidate(id: string): CandidateRecord | undefined {
    return this.candidates.get(id);
  }

  upsertCandidate(candidate: CandidateRecord) {
    this.candidates.set(candidate.id, candidate);
    this.saveToDisk();
  }

  updateCandidate(
    id: string,
    updater: (prev: CandidateRecord) => CandidateRecord
  ): CandidateRecord | undefined {
    const existing = this.candidates.get(id);
    if (!existing) return undefined;
    const updated = updater(existing);
    this.candidates.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  deleteCandidate(id: string): boolean {
    const removed = this.candidates.delete(id);
    if (removed) {
      this.saveToDisk();
    }
    return removed;
  }

  clearCandidates() {
    this.candidates.clear();
    this.saveToDisk();
  }

  appendEvent(event: ExecutionEvent) {
    this.recentEvents.push(event);
    if (this.recentEvents.length > MAX_STORED_EVENTS) {
      this.recentEvents = this.recentEvents.slice(-MAX_STORED_EVENTS);
    }
    this.saveToDisk();
  }

  getRecentEvents(): ExecutionEvent[] {
    return this.recentEvents;
  }

  clearEvents() {
    this.recentEvents = [];
    this.saveToDisk();
  }

  getBenchmarks(): BenchmarkDataset[] {
    return Array.from(this.benchmarks.values());
  }

  upsertBenchmark(dataset: BenchmarkDataset) {
    this.benchmarks.set(dataset.id, dataset);
    this.saveToDisk();
  }

  deleteBenchmark(id: string): boolean {
    const removed = this.benchmarks.delete(id);
    if (removed) this.saveToDisk();
    return removed;
  }

  getCommunications(): EmailCommunicationRecord[] {
    return this.communications;
  }

  appendCommunication(record: EmailCommunicationRecord) {
    this.communications.unshift(record);
    if (this.communications.length > 200) {
      this.communications = this.communications.slice(0, 200);
    }
    this.saveToDisk();
  }

  getRunState() {
    return {
      isRunning: this.isRunning,
      activeRunId: this.activeRunId,
    };
  }

  setRunState(isRunning: boolean, activeRunId: string | null) {
    this.isRunning = isRunning;
    this.activeRunId = activeRunId;
  }
}

export const workspaceStore = new WorkspaceStore();

/**
 * Clearly labelled fictional candidate resumes for live end-to-end testing
 * across exact matches, missing fields, adjacent skills, and irrelevant/unsupported claims.
 */
export function getFictionalTestResumes(): Array<{
  fileName: string;
  content: string;
}> {
  return [
    {
      fileName: 'FICTIONAL_01_Alex_Mercer_Systems.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Alex Mercer
Email: alex.mercer.fictional@example.test
Phone: +1-555-010-1001
Location: Seattle, WA
GitHub: https://github.com/example-fictional/alex-mercer

PROFESSIONAL SUMMARY
Backend and full-stack software engineer with 6 years of production experience designing distributed TypeScript services, PostgreSQL data stores, and streaming APIs.

EXPERIENCE
Senior Software Engineer | Northstar Telemetry Inc. | Jan 2022 - Present (4 years)
- Architected TypeScript and Node.js ingestion microservices handling 18,000 events/sec with Server-Sent Events (SSE) and Redis Streams.
- Led PostgreSQL schema migrations, composite indexing, and query optimization reducing p95 latency from 420ms to 38ms.
- Built automated unit and integration test suites using Node test runner and Vitest achieving 91% branch coverage on billing workflows.
- Deployed containerized services via Docker on Google Cloud Run (GCP) and managed React 19 internal monitoring dashboards.

Software Engineer | Harborline Data Systems | Jun 2020 - Dec 2021 (1.5 years)
- Built Node.js REST and WebSocket APIs backed by PostgreSQL for real-time logistics tracking.
- Implemented a LangChain.js and LangGraph.js prototype for automated document triage with structured tool calling.

EDUCATION
B.S. in Computer Science | Pacific Institute of Technology | 2020

TECHNICAL SKILLS
Languages & Runtimes: TypeScript, Node.js, SQL, Python
Databases: PostgreSQL, Redis
Frontend: React 19, Tailwind CSS
Infrastructure & Testing: Docker, Google Cloud Platform (GCP), Vitest, node:test`,
    },
    {
      fileName: 'FICTIONAL_02_Jordan_Lee_Adjacent_Missing.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Jordan Lee
Email: jordan.lee.fictional@example.test
Location: Austin, TX

SUMMARY
Full-stack developer focused on Python web backends and relational databases.

WORK EXPERIENCE
Backend Developer | Sunridge Analytics | March 2023 - Present
- Built REST APIs using Python (FastAPI and Django) and managed MySQL 8 databases for customer reporting.
- Wrote pytest integration tests for payment webhook handlers.
- Built customer-facing React 18 components and polling-based status dashboards.

Junior Developer | Cedar Creek Web Studio | Dates not listed
- Maintained PHP and MySQL websites for regional retail clients.
- Assisted with Docker Compose local development setups.

EDUCATION
B.A. in Information Systems | Central State University (Graduation year omitted)

SKILLS
Python, FastAPI, Django, MySQL, React 18, pytest, Docker Compose, Git`,
    },
    {
      fileName: 'FICTIONAL_03_Taylor_Quinn_Unsupported_Irrelevant.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Taylor Quinn
Email: taylor.quinn.fictional@example.test
Phone: +1-555-010-9903

PROFILE
Visionary systems thinker and world-class expert in TypeScript, PostgreSQL, Kubernetes, Quantum AI, and Multi-Agent Distributed Architectures.

EXPERIENCE
Operations & Shift Supervisor | Metro Bistro Group | 2021 - 2025
- Managed daily restaurant floor schedules, inventory ordering, and staff onboarding for a 22-person hospitality team.
- Reconciled nightly POS cash drawers and vendor invoices in spreadsheets.

Front Desk Coordinator | Summit Fitness Club | 2019 - 2021
- Greeted members, scheduled personal training appointments, and resolved billing inquiries.

EDUCATION
Associate Degree in Hospitality Management | 2019

CLAIMED SKILLS
TypeScript, Node.js, PostgreSQL, LangGraph, Distributed Systems, Cloud Architecture, Team Leadership`,
    },
  ];
}
