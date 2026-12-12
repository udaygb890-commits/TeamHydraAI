import { BenchmarkDataset } from '../../shared/types';

export interface FictionalResumeFixture {
  fileName: string;
  content: string;
}

/**
 * 15 clearly labelled fictional test resumes spanning:
 * - Multi-column layouts, pipe/tab tables, inconsistent bullets
 * - Abbreviations (TS, PG, K8s, GCP, SSE, JS) and spelling variations
 * - Substring traps (Java vs JavaScript, NoSQL vs SQL, Go vs Django, C++ vs C)
 * - Missing contact fields, missing dates, missing education years
 * - Multiple employment entries, projects, certifications, duplicate skills
 * - Unsupported buzzword claims and irrelevant hospitality/retail backgrounds
 */
export function getFictional15ResumeSuite(): FictionalResumeFixture[] {
  return [
    {
      fileName: 'FICTIONAL_01_Alex_Mercer_Systems.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Alex Mercer    Location: Seattle, WA
Email: alex.mercer.fictional@example.test    Phone: +1-555-010-1001
GitHub: https://github.com/example-fictional/alex-mercer

PROFESSIONAL SUMMARY
Backend and full-stack software engineer with 6 years of production experience designing distributed TypeScript services, PostgreSQL data stores, and streaming APIs.

EXPERIENCE
Senior Software Engineer | Northstar Telemetry Inc. | Jan 2022 - Present (4 years)
• Architected TypeScript and Node.js ingestion microservices handling 18,000 events/sec with Server-Sent Events (SSE) and Redis Streams.
• Led PostgreSQL schema migrations, composite indexing, and query optimization reducing p95 latency from 420ms to 38ms.
• Built automated unit and integration test suites using Node test runner and Vitest achieving 91% branch coverage on billing workflows.
• Deployed containerized services via Docker on Google Cloud Run (GCP) and managed React 19 internal monitoring dashboards.

Software Engineer | Harborline Data Systems | Jun 2020 - Dec 2021 (1.5 years)
• Built Node.js REST and WebSocket APIs backed by PostgreSQL for real-time logistics tracking.
• Implemented a LangChain.js and LangGraph.js prototype for automated document triage with structured tool calling.

PROJECTS
StreamPulse Collector | TypeScript, Node.js, PostgreSQL, SSE | Open-source event pipeline with deterministic replay.

CERTIFICATIONS
Google Cloud Professional Cloud Developer (2024)

EDUCATION
B.S. in Computer Science | Pacific Institute of Technology | 2020

TECHNICAL SKILLS
TypeScript, TS, Node.js, NodeJS, PostgreSQL, Postgres, Redis, React 19, Docker, GCP, Vitest, node:test, LangGraph`,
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
TypeScript, Node.js, PostgreSQL, LangGraph, Distributed Systems, Cloud Architecture`,
    },
    {
      fileName: 'FICTIONAL_04_Priya_Nair_MultiColumn_PG.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Priya Nair    |    priya.nair.fictional@example.test    |    Boston, MA
Phone: +1-555-010-1004    |    LinkedIn: https://linkedin.example.test/priya-nair

EXPERIENCE                                   SKILLS & STACK
Staff Platform Engineer                      Languages: TS, JS, SQL
Crestline Cloud Corp (2020 - 2026)           Runtime: NodeJS, Express
▪ Designed high-throughput Node.js APIs      Data: PG (PostgreSQL 16), Redis
  with WebSockets and RabbitMQ queues.       Testing: Jest, Vitest, Playwright
▪ Tuned PostgreSQL partitioning & indexes    Cloud: Docker, AWS ECS, K8s
  across 4TB multi-tenant clusters.

Software Engineer                            CERTIFICATIONS
Bluebird Commerce (2018 - 2020)              AWS Solutions Architect Associate
▪ Migrated legacy REST endpoints to TS.      CKAD (Kubernetes)

EDUCATION
M.S. Computer Engineering | Northeastern Tech Institute | 2018`,
    },
    {
      fileName: 'FICTIONAL_05_Marcus_Vance_Substring_Trap.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Marcus Vance
Email: marcus.vance.fictional@example.test
Location: Denver, CO

SUMMARY
Frontend and mobile UI developer specializing in JavaScript, CSS3, and NoSQL document stores.

EXPERIENCE
Frontend Engineer | Alpine Media Labs | 2021 - 2025
* Built marketing portals using JavaScript (ES6), React 18, Tailwind CSS, and MongoDB (NoSQL).
* Collaborated with Google Analytics teams to track funnel conversions.
* Wrote Cypress end-to-end UI checks for checkout flows.

UI Developer | FrontRange Digital | 2019 - 2021
* Built responsive landing pages in HTML5, CSS3, and vanilla JavaScript.

EDUCATION
B.F.A. Interactive Design | Mountain West College | 2019

SKILLS
JavaScript, React 18, HTML5, CSS3, MongoDB, NoSQL, Cypress, Git`,
    },
    {
      fileName: 'FICTIONAL_06_Elena_Rostova_NoEmail_StrongBackend.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Elena Rostova
Location: Toronto, ON
(Contact email and phone intentionally omitted from document)

SUMMARY
Distributed systems engineer with 5 years in TypeScript, Node.js, PostgreSQL, and real-time streaming pipelines.

EXPERIENCE
Senior Backend Engineer | Borealis FinTech | 2021 - Present
- Engineered Node.js & TypeScript ledger services with PostgreSQL serializable transactions.
- Implemented Server-Sent Events (SSE) live quote feeds serving 9,000 concurrent browser clients.
- Authored comprehensive Jest and Supertest integration test suites for settlement pipelines.
- Containerized microservices in Docker and deployed to AWS Fargate.

Backend Engineer | MapleGrid IoT | 2019 - 2021
- Built telemetry collectors in Node.js writing time-series metrics to PostgreSQL.

PROJECTS
AgentFlow Orchestrator | Built stateful LangGraph.js document review agent with Zod validation.

EDUCATION
B.Sc. Software Engineering | Great Lakes University | 2019

SKILLS
TypeScript, Node.js, PostgreSQL, SSE, Jest, Docker, AWS, LangGraph.js, React 19`,
    },
    {
      fileName: 'FICTIONAL_07_Devon_Brooks_Tabular_DataEng.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Candidate: Devon Brooks | Email: devon.brooks.fictional@example.test | Chicago, IL

EMPLOYMENT TABLE
Role | Company | Period | Key Contributions
Lead Data Engineer | Prairie Freight Analytics | 2021 - 2025 | Built Apache Kafka streaming pipelines in Python and PostgreSQL warehouse schemas with dbt and pytest.
Data Engineer | Midwest Retail Group | 2018 - 2021 | Maintained SQL ETL scripts, Docker batch jobs on GCP Cloud Composer, and Python APIs.

EDUCATION
M.S. Data Science | Lakefront University | 2018

SKILLS
Python | PostgreSQL | SQL | Apache Kafka | Docker | GCP | pytest | Git`,
    },
    {
      fileName: 'FICTIONAL_08_Hana_Sato_FullStack_LLM.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Hana Sato
Email: hana.sato.fictional@example.test
Phone: +1-555-010-1008
Location: San Francisco, CA

SUMMARY
AI Systems & Full-Stack Engineer with 5+ years delivering TypeScript/Node.js platforms, React 19 apps, and LangGraph multi-agent workflows.

EXPERIENCE
Senior AI Systems Engineer | Kestrel Intelligence | 2022 - Present
- Architected four-agent LangGraph.js pipelines with Gemini structured outputs and Server-Sent Events (SSE) live telemetry.
- Owned PostgreSQL schema architecture, indexing, and automated Vitest + Playwright regression suites.
- Deployed Docker workloads on Google Cloud Platform (GCP) with CI/CD via GitHub Actions.

Full-Stack Engineer | Bayview Software | 2020 - 2022
- Built TypeScript, Node.js, Express.js, and React 18 SaaS dashboards backed by PostgreSQL.

CERTIFICATIONS
GCP Professional Machine Learning Engineer (2023)

EDUCATION
B.S. Electrical Engineering & Computer Science | Coastal State University | 2020

SKILLS
TypeScript, Node.js, PostgreSQL, Server-Sent Events, Vitest, React 19, LangGraph, LangChain, Docker, GCP`,
    },
    {
      fileName: 'FICTIONAL_09_Carlos_Mendez_Java_Spring.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Carlos Mendez
Email: carlos.mendez.fictional@example.test
Location: Miami, FL

SUMMARY
Enterprise backend engineer specializing in Java, Spring Boot, PostgreSQL, and Kafka event streams.

EXPERIENCE
Senior Java Engineer | Atlantic Clearinghouse | 2020 - Present
- Developed Java 21 Spring Boot payment services integrated with Apache Kafka and PostgreSQL 15.
- Wrote JUnit 5 and Testcontainers integration tests covering clearinghouse state machines.
- Deployed Docker containers onto AWS EKS (Kubernetes).

Software Developer | Coral Systems | 2018 - 2020
- Maintained Java REST APIs and Oracle/PostgreSQL stored procedures.

EDUCATION
B.S. Computer Science | Suncoast University | 2018

SKILLS
Java, Spring Boot, PostgreSQL, Apache Kafka, JUnit, Docker, AWS, Kubernetes`,
    },
    {
      fileName: 'FICTIONAL_10_Sonia_Patel_Junior_MissingExp.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Sonia Patel
Email: sonia.patel.fictional@example.test
Location: Atlanta, GA

SUMMARY
Recent Computer Science graduate seeking full-stack software engineering opportunities.

PROJECTS
Campus Event Tracker | TypeScript, React 19, Node.js, SQLite | Built capstone web app with WebSockets notifications and Vitest unit tests.
Cloud Notes API | Python, FastAPI, Docker | Course project deployed on a free cloud tier.

EDUCATION
B.S. in Computer Science | Peachtree Institute of Technology | 2025

SKILLS
TypeScript, Node.js, React 19, WebSockets, Vitest, SQLite, Python, Docker`,
    },
    {
      fileName: 'FICTIONAL_11_Liam_OConnor_Go_Infra.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Liam O'Connor
Email: liam.oconnor.fictional@example.test
Phone: +1-555-010-1011
Location: Dublin, IE

SUMMARY
Cloud infrastructure & Go backend engineer focused on Kubernetes, Terraform, and PostgreSQL reliability.

EXPERIENCE
Senior Site Reliability Engineer | Emerald Cloud Networks | 2021 - Present
- Built Go (Golang) telemetry daemons and gRPC streaming agents across 40+ Kubernetes clusters on GCP and AWS.
- Automated PostgreSQL failover, connection pooling, and query plan monitoring.
- Managed Docker image hardening and Terraform IaC pipelines.

Systems Engineer | Liffey Hosting | 2018 - 2021
- Maintained Linux clusters, Bash automation, and RabbitMQ message brokers.

CERTIFICATIONS
Certified Kubernetes Administrator (CKA)

EDUCATION
B.Eng. Computer Systems | Trinity Tech College | 2018

SKILLS
Go, Golang, PostgreSQL, Kubernetes, K8s, Docker, GCP, AWS, Terraform, RabbitMQ, Linux`,
    },
    {
      fileName: 'FICTIONAL_12_Amara_Okafor_MalformedEmail.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Amara Okafor
Email: amara.okafor[at]example.test
Location: New York, NY

SUMMARY
Full-stack TypeScript engineer with 4.5 years building Node.js microservices, PostgreSQL backends, and React interfaces.

EXPERIENCE
Full-Stack Engineer | Hudson Civic Tech | 2021 - Present (4.5 years)
- Built Node.js and TypeScript Express APIs backed by PostgreSQL with automated Jest test suites.
- Implemented WebSockets live collaboration rooms and React 18 client state synchronization.
- Packaged services with Docker and deployed to AWS Elastic Beanstalk.

EDUCATION
B.S. Computer Science | Metro State College | 2021

SKILLS
TypeScript, Node.js, Express.js, PostgreSQL, WebSockets, Jest, React 18, Docker, AWS`,
    },
    {
      fileName: 'FICTIONAL_13_Noah_Kim_DuplicateSkills_CSharp.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Noah Kim
Email: noah.kim.fictional@example.test
Location: Los Angeles, CA

SUMMARY
Backend engineer transitioning from C# / .NET to TypeScript and Node.js distributed services.

EXPERIENCE
Software Engineer | Pacific Media Streaming | 2022 - Present (3 years)
- Built TypeScript and Node.js webhook ingestion workers using Redis Streams and PostgreSQL.
- Wrote Vitest unit tests and maintained Docker images on GCP Cloud Run.

Backend Developer | Sunset Studios | 2019 - 2022
- Developed C# .NET Core REST APIs and SQL Server reporting queries.

EDUCATION
B.S. Software Engineering | Westcoast University | 2019

SKILLS
TypeScript, TS, Node.js, NodeJS, PostgreSQL, Postgres, C#, SQL, Redis Streams, Vitest, Docker, GCP`,
    },
    {
      fileName: 'FICTIONAL_14_Chloe_Dubois_QA_Automation.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Chloe Dubois
Email: chloe.dubois.fictional@example.test
Location: Montreal, QC

SUMMARY
Senior Quality Engineering Lead specializing in TypeScript test automation, Playwright, Vitest, and CI/CD quality gates.

EXPERIENCE
Lead QA Automation Engineer | St. Lawrence SaaS | 2020 - Present
- Architected TypeScript and Node.js automated test frameworks using Playwright, Vitest, and Jest.
- Validated SSE and WebSocket event streams in staging environments with synthetic load harnesses.
- Built Docker test runners in GitHub Actions against ephemeral PostgreSQL test containers.

QA Engineer | Nordik Apps | 2018 - 2020
- Automated regression suites in Python and pytest.

EDUCATION
B.Sc. Computer Science | Ville-Marie University | 2018

SKILLS
TypeScript, Node.js, Playwright, Vitest, Jest, pytest, Docker, PostgreSQL, CI/CD`,
    },
    {
      fileName: 'FICTIONAL_15_Samir_AlMansoor_Sparse_MissingFields.txt',
      content: `FICTIONAL TEST RESUME — FOR EVALUATION PROTOTYPE ONLY
Name: Samir Al-Mansoor
Email: samir.fictional@example.test

EXPERIENCE
Freelance Web Consultant | Self-Employed | Dates not specified
- Built small business websites using React and Node.js.
- Configured occasional cloud hosting and database backups.

SKILLS
React, Node.js, JavaScript, HTML5, CSS3`,
    },
  ];
}

/**
 * Clearly labelled SYNTHETIC test dataset matching the 15 fictional resumes above.
 * Strictly tagged source = 'synthetic_test' so it is NEVER confused with organiser-provided ground truth.
 */
export function getSynthetic15GroundTruthDataset(): BenchmarkDataset {
  return {
    id: 'bench_synthetic_15',
    name: 'Synthetic 15-Resume Validation Suite (Fictional)',
    source: 'synthetic_test',
    format: 'json',
    importedAt: new Date().toISOString(),
    annotations: [
      {
        fileName: 'FICTIONAL_01_Alex_Mercer_Systems.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Redis', 'React', 'Docker', 'Google Cloud Platform', 'Vitest', 'LangGraph'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'alex.mercer.fictional@example.test',
        referenceRank: 1,
      },
      {
        fileName: 'FICTIONAL_08_Hana_Sato_FullStack_LLM.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Server-Sent Events', 'Vitest', 'React', 'LangGraph', 'LangChain', 'Docker', 'Google Cloud Platform'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'hana.sato.fictional@example.test',
        referenceRank: 2,
      },
      {
        fileName: 'FICTIONAL_06_Elena_Rostova_NoEmail_StrongBackend.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Server-Sent Events', 'Jest', 'Docker', 'AWS', 'LangGraph', 'React'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: null,
        expectedMissingFields: ['email', 'phone'],
        referenceRank: 3,
      },
      {
        fileName: 'FICTIONAL_04_Priya_Nair_MultiColumn_PG.txt',
        expectedSkills: ['TypeScript', 'JavaScript', 'SQL', 'Node.js', 'Express.js', 'PostgreSQL', 'Redis', 'Jest', 'Vitest', 'Playwright', 'Docker', 'AWS', 'Kubernetes'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'priya.nair.fictional@example.test',
        referenceRank: 4,
      },
      {
        fileName: 'FICTIONAL_12_Amara_Okafor_MalformedEmail.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'Express.js', 'PostgreSQL', 'WebSockets', 'Jest', 'React', 'Docker', 'AWS'],
        expectedExperienceCount: 1,
        expectedEducationCount: 1,
        expectedEmail: null,
        expectedMissingFields: ['email'],
        referenceRank: 5,
      },
      {
        fileName: 'FICTIONAL_13_Noah_Kim_DuplicateSkills_CSharp.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'C#', 'SQL', 'Redis Streams', 'Vitest', 'Docker', 'Google Cloud Platform'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'noah.kim.fictional@example.test',
        referenceRank: 6,
      },
      {
        fileName: 'FICTIONAL_14_Chloe_Dubois_QA_Automation.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'Playwright', 'Vitest', 'Jest', 'pytest', 'Docker', 'PostgreSQL', 'CI/CD'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'chloe.dubois.fictional@example.test',
        referenceRank: 7,
      },
      {
        fileName: 'FICTIONAL_09_Carlos_Mendez_Java_Spring.txt',
        expectedSkills: ['Java', 'Spring Boot', 'PostgreSQL', 'Apache Kafka', 'JUnit', 'Docker', 'AWS', 'Kubernetes'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'carlos.mendez.fictional@example.test',
        referenceRank: 8,
      },
      {
        fileName: 'FICTIONAL_11_Liam_OConnor_Go_Infra.txt',
        expectedSkills: ['Go', 'PostgreSQL', 'Kubernetes', 'Docker', 'Google Cloud Platform', 'AWS', 'Terraform', 'RabbitMQ', 'Linux'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'liam.oconnor.fictional@example.test',
        referenceRank: 9,
      },
      {
        fileName: 'FICTIONAL_07_Devon_Brooks_Tabular_DataEng.txt',
        expectedSkills: ['Python', 'PostgreSQL', 'SQL', 'Apache Kafka', 'Docker', 'Google Cloud Platform', 'pytest', 'Git'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'devon.brooks.fictional@example.test',
        referenceRank: 10,
      },
      {
        fileName: 'FICTIONAL_02_Jordan_Lee_Adjacent_Missing.txt',
        expectedSkills: ['Python', 'FastAPI', 'Django', 'MySQL', 'React', 'pytest', 'Docker Compose', 'Git'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'jordan.lee.fictional@example.test',
        expectedMissingFields: ['dates', 'graduation year'],
        referenceRank: 11,
      },
      {
        fileName: 'FICTIONAL_10_Sonia_Patel_Junior_MissingExp.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'React', 'WebSockets', 'Vitest', 'SQLite', 'Python', 'Docker'],
        expectedExperienceCount: 0,
        expectedEducationCount: 1,
        expectedEmail: 'sonia.patel.fictional@example.test',
        expectedMissingFields: ['work experience'],
        referenceRank: 12,
      },
      {
        fileName: 'FICTIONAL_05_Marcus_Vance_Substring_Trap.txt',
        expectedSkills: ['JavaScript', 'React', 'HTML', 'CSS', 'MongoDB', 'NoSQL', 'Cypress', 'Git'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'marcus.vance.fictional@example.test',
        referenceRank: 13,
      },
      {
        fileName: 'FICTIONAL_15_Samir_AlMansoor_Sparse_MissingFields.txt',
        expectedSkills: ['React', 'Node.js', 'JavaScript', 'HTML', 'CSS'],
        expectedExperienceCount: 1,
        expectedEducationCount: 0,
        expectedEmail: 'samir.fictional@example.test',
        expectedMissingFields: ['dates', 'education'],
        referenceRank: 14,
      },
      {
        fileName: 'FICTIONAL_03_Taylor_Quinn_Unsupported_Irrelevant.txt',
        expectedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'LangGraph'],
        expectedExperienceCount: 2,
        expectedEducationCount: 1,
        expectedEmail: 'taylor.quinn.fictional@example.test',
        referenceRank: 15,
      },
    ],
  };
}
