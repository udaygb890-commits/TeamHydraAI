import { DocumentedSkill } from './types';

/**
 * Canonical skill alias & spelling-variation dictionary.
 * Handles abbreviations, framework versions, punctuation, and common typos.
 */
const SKILL_ALIASES: Record<string, string> = {
  // Languages
  ts: 'TypeScript',
  typescript: 'TypeScript',
  'type script': 'TypeScript',
  typscript: 'TypeScript',
  js: 'JavaScript',
  javascript: 'JavaScript',
  'java script': 'JavaScript',
  ecmascript: 'JavaScript',
  es6: 'JavaScript',
  'es2015+': 'JavaScript',
  py: 'Python',
  python: 'Python',
  python3: 'Python',
  'python 3': 'Python',
  java: 'Java',
  golang: 'Go',
  go: 'Go',
  'c++': 'C++',
  cpp: 'C++',
  'c#': 'C#',
  csharp: 'C#',
  c: 'C',
  rust: 'Rust',
  php: 'PHP',
  ruby: 'Ruby',
  r: 'R',
  sql: 'SQL',

  // Runtimes & Backend Frameworks
  node: 'Node.js',
  nodejs: 'Node.js',
  'node.js': 'Node.js',
  'node js': 'Node.js',
  express: 'Express.js',
  expressjs: 'Express.js',
  'express.js': 'Express.js',
  nestjs: 'NestJS',
  'nest.js': 'NestJS',
  fastapi: 'FastAPI',
  'fast api': 'FastAPI',
  django: 'Django',
  flask: 'Flask',
  'spring boot': 'Spring Boot',
  springboot: 'Spring Boot',

  // Frontend
  react: 'React',
  reactjs: 'React',
  'react.js': 'React',
  'react js': 'React',
  'react 18': 'React',
  'react 19': 'React',
  'react 18/19': 'React',
  nextjs: 'Next.js',
  'next.js': 'Next.js',
  vue: 'Vue.js',
  vuejs: 'Vue.js',
  'vue.js': 'Vue.js',
  angular: 'Angular',
  tailwind: 'Tailwind CSS',
  tailwindcss: 'Tailwind CSS',
  'tailwind css': 'Tailwind CSS',
  html5: 'HTML',
  css3: 'CSS',
  threejs: 'Three.js',
  'three.js': 'Three.js',
  webgl: 'WebGL',

  // Databases
  postgres: 'PostgreSQL',
  postgresql: 'PostgreSQL',
  'postgre sql': 'PostgreSQL',
  postgressql: 'PostgreSQL',
  psql: 'PostgreSQL',
  pg: 'PostgreSQL',
  mysql: 'MySQL',
  'mysql 8': 'MySQL',
  mariadb: 'MariaDB',
  sqlite: 'SQLite',
  mongodb: 'MongoDB',
  mongo: 'MongoDB',
  redis: 'Redis',
  'redis streams': 'Redis Streams',
  dynamodb: 'DynamoDB',
  firestore: 'Firestore',
  nosql: 'NoSQL',

  // Streaming / Messaging / APIs
  sse: 'Server-Sent Events',
  'server-sent events': 'Server-Sent Events',
  'server sent events': 'Server-Sent Events',
  ws: 'WebSockets',
  websocket: 'WebSockets',
  websockets: 'WebSockets',
  kafka: 'Apache Kafka',
  'apache kafka': 'Apache Kafka',
  rabbitmq: 'RabbitMQ',
  graphql: 'GraphQL',
  rest: 'REST APIs',
  restful: 'REST APIs',
  'rest api': 'REST APIs',
  'rest apis': 'REST APIs',
  grpc: 'gRPC',

  // Testing
  vitest: 'Vitest',
  jest: 'Jest',
  'node:test': 'Node Test Runner',
  'node test runner': 'Node Test Runner',
  pytest: 'pytest',
  playwright: 'Playwright',
  cypress: 'Cypress',
  mocha: 'Mocha',
  junit: 'JUnit',

  // AI / Agent Orchestration
  langgraph: 'LangGraph',
  'langgraph.js': 'LangGraph',
  langchain: 'LangChain',
  'langchain.js': 'LangChain',
  llm: 'LLM Engineering',
  llms: 'LLM Engineering',
  ml: 'Machine Learning',
  'machine learning': 'Machine Learning',
  nlp: 'NLP',
  rag: 'RAG',
  pytorch: 'PyTorch',
  tensorflow: 'TensorFlow',

  // Cloud & DevOps
  docker: 'Docker',
  'docker compose': 'Docker Compose',
  k8s: 'Kubernetes',
  kubernetes: 'Kubernetes',
  kuberentes: 'Kubernetes',
  gcp: 'Google Cloud Platform',
  'google cloud': 'Google Cloud Platform',
  'google cloud platform': 'Google Cloud Platform',
  'cloud run': 'Google Cloud Platform',
  aws: 'AWS',
  'amazon web services': 'AWS',
  azure: 'Azure',
  terraform: 'Terraform',
  'ci/cd': 'CI/CD',
  cicd: 'CI/CD',
  'github actions': 'GitHub Actions',
  git: 'Git',
  linux: 'Linux',
};

/**
 * Curated related/adjacent skill graph for distinguishing "related_skill_review"
 * from "exact_match" and "missing_information".
 */
const RELATED_SKILLS_GRAPH: Record<string, string[]> = {
  PostgreSQL: ['MySQL', 'MariaDB', 'SQLite', 'SQL'],
  MySQL: ['PostgreSQL', 'MariaDB', 'SQL'],
  'Node.js': ['TypeScript', 'Express.js', 'NestJS', 'FastAPI', 'Django'],
  TypeScript: ['JavaScript', 'Node.js'],
  JavaScript: ['TypeScript', 'Node.js', 'React'],
  'Server-Sent Events': ['WebSockets', 'Redis Streams', 'Apache Kafka', 'RabbitMQ'],
  WebSockets: ['Server-Sent Events', 'Redis Streams', 'Apache Kafka'],
  'Google Cloud Platform': ['AWS', 'Azure', 'Docker', 'Kubernetes'],
  AWS: ['Google Cloud Platform', 'Azure', 'Docker', 'Kubernetes'],
  Docker: ['Docker Compose', 'Kubernetes', 'Google Cloud Platform', 'AWS'],
  Kubernetes: ['Docker', 'Google Cloud Platform', 'AWS', 'Terraform'],
  React: ['Next.js', 'Vue.js', 'Angular', 'TypeScript'],
  Vitest: ['Jest', 'Node Test Runner', 'pytest', 'Mocha', 'Playwright'],
  Jest: ['Vitest', 'Node Test Runner', 'Mocha'],
  pytest: ['Vitest', 'Jest', 'JUnit'],
  LangGraph: ['LangChain', 'LLM Engineering', 'RAG'],
  LangChain: ['LangGraph', 'LLM Engineering', 'RAG'],
  Python: ['FastAPI', 'Django', 'Flask', 'pytest'],
};

function cleanSkillKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes abbreviations, versions, casing, and spelling variations into canonical skill names.
 */
export function normalizeSkillName(raw: string): string {
  const cleaned = cleanSkillKey(raw);
  if (!cleaned) return '';
  if (SKILL_ALIASES[cleaned]) {
    return SKILL_ALIASES[cleaned];
  }

  // Handle common trailing version tags like "PostgreSQL 16", "Node.js 22", "React 19"
  const withoutVersion = cleaned.replace(/\s+v?\d+(\.\d+)?(\/\d+)?$/i, '').trim();
  if (SKILL_ALIASES[withoutVersion]) {
    return SKILL_ALIASES[withoutVersion];
  }

  return raw.trim().replace(/\s+/g, ' ');
}

export function findRelatedCanonicalSkills(skill: string): string[] {
  const canonical = normalizeSkillName(skill);
  return RELATED_SKILLS_GRAPH[canonical] || [];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Token-boundary matcher that strictly prevents substring false positives:
 * - "Java" will NOT match "JavaScript"
 * - "C" will NOT match "C++", "C#", "CSS", "React", "Docker"
 * - "Go" will NOT match "Google", "Django", "Mongo"
 * - "SQL" will NOT match "NoSQL"
 * - "R" will NOT match "React" or "Docker"
 */
export function hasExactSkillToken(
  text: string,
  skillOrAlias: string
): boolean {
  const target = skillOrAlias.trim();
  if (!target || !text) return false;

  const lower = target.toLowerCase();

  // Special disambiguation guards for short or collision-prone skill names
  if (lower === 'java') {
    return /(?<![a-z0-9_])java(?![a-z0-9_]|script)/i.test(text);
  }
  if (lower === 'sql') {
    return /(?<![a-z0-9_]|no)sql(?![a-z0-9_])/i.test(text);
  }
  if (lower === 'c') {
    return /(?<![a-z0-9_+#])c(?![a-z0-9_+#])/i.test(text);
  }
  if (lower === 'c++' || lower === 'cpp') {
    return /(?<![a-z0-9_])(c\+\+|cpp)(?![a-z0-9_+#])/i.test(text);
  }
  if (lower === 'c#' || lower === 'csharp') {
    return /(?<![a-z0-9_])(c#|csharp)(?![a-z0-9_+#])/i.test(text);
  }
  if (lower === 'r') {
    // Only match standalone uppercase R in technical contexts (avoid lowercase 'r' noise)
    return /(?<![A-Za-z0-9_])R(?![A-Za-z0-9_+#])/.test(text);
  }
  if (lower === 'go' || lower === 'golang') {
    return /(?<![a-z0-9_])golang(?![a-z0-9_])/i.test(text) ||
      /(?<![A-Za-z0-9_])Go(?![A-Za-z0-9_])/.test(text);
  }

  const escaped = escapeRegExp(target);
  const regex = new RegExp(
    `(?<![a-z0-9_+#])${escaped}(?![a-z0-9_+#])`,
    'i'
  );
  return regex.test(text);
}

/**
 * Checks whether a canonical skill (or any of its known aliases) appears in text
 * using strict boundary matching to eliminate substring false positives.
 */
export function detectCanonicalSkillsInText(text: string): string[] {
  const found = new Set<string>();
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    // Skip ultra-short 1-2 char aliases that are ambiguous in prose unless exact case/context
    if (alias.length === 1 && alias !== 'c' && alias !== 'r') continue;
    if (alias === 'pg' || alias === 'py' || alias === 'ws' || alias === 'ts' || alias === 'js') {
      // Match uppercase acronyms or slash/comma-separated tokens only
      const strict = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(alias.toUpperCase())}(?![A-Za-z0-9_])`);
      if (strict.test(text)) {
        found.add(canonical);
      }
      continue;
    }
    if (hasExactSkillToken(text, alias)) {
      found.add(canonical);
    }
  }
  return Array.from(found).sort();
}

/**
 * Deduplicates extracted skills after canonical normalization while preserving
 * the richest proficiency evidence and verbatim source quote.
 */
export function deduplicateExtractedSkills(
  skills: DocumentedSkill[]
): DocumentedSkill[] {
  const byCanonical = new Map<string, DocumentedSkill>();

  for (const skill of skills) {
    const canonicalName = normalizeSkillName(skill.name);
    if (!canonicalName) continue;
    const key = canonicalName.toLowerCase();
    const existing = byCanonical.get(key);
    if (!existing) {
      byCanonical.set(key, {
        ...skill,
        name: canonicalName,
      });
    } else {
      // Merge richer proficiency evidence if the duplicate provides additional context
      const mergedEvidence =
        skill.proficiencyEvidence.length > existing.proficiencyEvidence.length
          ? skill.proficiencyEvidence
          : existing.proficiencyEvidence;
      const mergedQuote =
        skill.sourceQuote.length > existing.sourceQuote.length
          ? skill.sourceQuote
          : existing.sourceQuote;
      byCanonical.set(key, {
        ...existing,
        proficiencyEvidence: mergedEvidence,
        sourceQuote: mergedQuote,
      });
    }
  }

  return Array.from(byCanonical.values());
}

/**
 * Strict email validator with header-injection rejection and format normalization.
 */
export function validateEmailAddress(
  raw: string | null | undefined
): { valid: boolean; normalized: string | null; reason?: string } {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, normalized: null, reason: 'Email address is absent.' };
  }
  if (/[\r\n]/.test(raw)) {
    return {
      valid: false,
      normalized: null,
      reason: 'Email address contains invalid newline characters.',
    };
  }
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length > 254) {
    return {
      valid: false,
      normalized: null,
      reason: 'Email address exceeds maximum length.',
    };
  }
  const emailRegex =
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
  if (!emailRegex.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      reason: `Malformed email address "${raw.trim()}".`,
    };
  }
  return { valid: true, normalized: trimmed };
}
