# Multi-Agent Employee Onboarding Risk Reviewer

> **Synthetic Data Only**: All employee profiles, PANs, Aadhaar last-4 digits, and supporting documents in this repository are purely synthetic. Do not enter real personal data.

## Overview

A full-stack multi-agent onboarding review system built with **React**, **Node.js (Fastify)**, **TypeScript**, and **SQLite**. Multiple specialised agents coordinated by an explicit Supervisor state machine inspect an onboarding case and its supporting documents, compute a deterministic risk score and band, apply a downgrade-only policy guard, and produce an explainable recommendation with a full append-only execution trace.

## Repository Structure

```text
/packages/shared   Zod schemas, inferred TypeScript types, and formatting/date helpers
/apps/api          Backend: Fastify REST API, Supervisor, 5 Agents, LLM Providers, Policy Guard, Autonomy Gate, Action Executor, SQLite
/apps/web          Frontend: React + Vite UI (Cases list, Case Form, Case Detail with Trace/Findings/Risk/Decision)
/data/files        Synthetic PDF documents per employee (ingested into SQLite)
/data/seed.json    Synthetic JSON scenarios
```

---

## Architecture

1. **Frontend (`apps/web`)**: Communicates over REST with `apps/api`, sharing Zod validation schemas and types from `packages/shared`.
2. **Supervisor State Machine (`apps/api/src/supervisor/stateMachine.ts`)**:
   - **Phase 1 (Parallel)**: Runs Document Completeness, Identity Consistency, and Employment & Compensation Consistency simultaneously with `Promise.all`.
   - **Phase 2**: Runs Risk Indicator on all Phase 1 findings and any agent failure records.
   - **Phase 3**: Runs Recommendation on all findings, risk result, and failures.
3. **Policy Guard & Autonomy Gate (`apps/api/src/policy/`)**:
   - Deterministic `applyPolicyGuard` can only **downgrade** (`CLEAR_TO_ONBOARD` → `REFER_FOR_MANUAL_REVIEW` → `REJECT`), never upgrade.
   - `evaluateAutonomyGate` enforces `HUMAN_APPROVAL_REQUIRED` vs `HUMAN_REVIEW_ON_EXCEPTION`.
4. **Action Separation (`apps/api/src/executor/`)**:
   - Agents have no write tools and return typed data only.
   - `ActionPlanner` creates a `ProposedAction` (`PROPOSED`).
   - `ActionExecutor` requires an `Authorisation` record (`HUMAN` or `POLICY`) and is the **single code path** allowed to update employee status.

---

## Agent Responsibilities

| Agent | Goal | Input Slice | Output |
| :--- | :--- | :--- | :--- |
| **Document Completeness** (`DOCUMENT_COMPLETENESS`) | Confirm all 7 required documents are present, readable, and current | Document records & extracted fields | Missing/incomplete docs, completeness score, findings |
| **Identity Consistency** (`IDENTITY_CONSISTENCY`) | Confirm identity across form, PAN, and Aadhaar | Identity block, DOB, joining date, PAN & Aadhaar extracts | Format/strict PAN flags, name similarity (`0.85` + LLM adjudication), DOB & address findings |
| **Employment & Compensation** (`EMPLOYMENT_CONSISTENCY`) | Confirm history, education, salary, and offer agree with form | Form fields, Resume, Degree, Experience Letter, Salary Slips, Offer Letter | Offer/employer mismatches, gaps (`>6m`, `>12m`), degree timeline, hike `%` |
| **Risk Indicator** (`RISK_INDICATOR`) | Convert findings and failures into a score and band | Phase 1 findings, failed agent list | Deterministic score (`0–100`), band (`LOW`/`MEDIUM`/`HIGH`), factor breakdown, narrative |
| **Recommendation** (`RECOMMENDATION`) | Produce final decision with cited evidence | All findings, risk result, failed agents | `CLEAR_TO_ONBOARD` / `REFER_FOR_MANUAL_REVIEW` / `REJECT`, rationale, cited finding IDs, confidence |

---

## Workflow and Orchestration Approach

- **State Machine**: `CREATED` → `RUNNING` → `AWAITING_APPROVAL` | `AUTO_CLEARED` | `ESCALATED` | `FAILED` → `CLEARED` | `REJECTED` | `ON_HOLD`.
- **Retries & Timeouts**: 20s per-agent timeout, up to 2 retries with exponential backoff, plus 1 Zod schema repair retry when an agent returns malformed output.
- **Termination Conditions**: All 3 phases complete and a recommendation is produced; or retry budget is exhausted (agent marked `FAILED`, run continues with degraded evidence, decision forced to `REFER_FOR_MANUAL_REVIEW` with confidence capped at `0.5`); or a human decision is recorded.

---

## Assumptions

- **Domain Alignment**: While the screening brief references banking onboarding, the supplied case dataset and documents represent employee background verification. The multi-agent architecture, state machine, policy guard, and autonomy controls are identical; swapping the Employment agent for a Company/KYB agent adapts it directly to banking.
- **PDF Extraction**: Real PDFs in `data/files/` are parsed via `pdftotext` (`poppler-utils`) with Gemini LLM extraction and deterministic regex fallback.
- **Address & Name Matching**: Aadhaar address is compared against permanent address (not current address). Name matching uses normalized Levenshtein/token similarity with a `0.85` threshold and LLM adjudication for borderline cases.
- **Policy Defaults**: Experience letter is required for all employment types; compensation hikes above `100%` are flagged at `MEDIUM` severity.

---

## Completed Functionality

- **Case Management**: Create, list, search, filter (status & risk band), view, and edit onboarding cases with shared client/server Zod validation.
- **Real PDF Ingestion**: `migrate:files` CLI and `POST /ingest` parse all 47 PDFs across 7 employee folders in `data/files/` into SQLite (`file_path`, `raw_text`, `extracted_json`), with inline PDF viewing in the UI.
- **Multi-Agent Execution & Live Trace**: Parallel Phase 1 execution, Risk scoring, Recommendation with citations, immutable run snapshots, and 1-second trace polling in the UI.
- **Human-in-the-Loop & Exception Mode**: Approve, Reject, or Request Info with mandatory comments on AI overrides; automatic clearance in exception mode only when all safety conditions hold.

---

## Known Limitations

- **Single-Node Execution**: Runs execute in-process via `setImmediate` rather than a distributed job queue.
- **Authentication**: No SSO or role-based access control in the MVP.
- **OCR**: Relies on text-selectable PDFs (`pdftotext`) rather than image/scanned OCR.

---

## Security Considerations

- **Synthetic Data Only**: Enforced via UI banner and documentation.
- **Data Minimisation**: Aadhaar is stored only as last 4 digits (`XXXX-XXXX-1234`). PAN is masked in the UI (`ABCDE****F`) with an explicit reveal toggle. Each agent receives only its required input slice.
- **Secrets & Validation**: API keys live in `.env` (gitignored); `.env.example` holds placeholders only. Every route validates input with Zod and rate-limiting is enabled on the Fastify server.

---

## Productionisation Plan

- **Persistence & Queueing**: Migrate SQLite to PostgreSQL with versioned migrations; move supervisor runs onto BullMQ/SQS workers with idempotency keys and SSE/WebSockets for live trace streaming.
- **Document Pipeline**: Store uploads in object storage (S3/GCS) with async OCR extraction and human-in-the-loop correction for low-confidence fields.
- **Auth & Compliance**: Add SSO + RBAC (enforcing separation of duties so case creators cannot approve their own cases), encryption at rest, immutable audit retention, and alignment with India's DPDP Act 2023.
- **Observability**: Emit structured logs, per-agent latency/token/cost metrics, and alerts on escalation or failure rate spikes.

---

## Increasing Autonomy Safely Over Time

1. **Shadow Mode**: Run AI recommendations alongside mandatory human decisions to measure agreement, false-clear, and escalation rates per segment.
2. **Segment-Based Rollout**: Enable `HUMAN_REVIEW_ON_EXCEPTION` only for low-risk segments with sustained near-zero false-clear rates, while sampling a fixed percentage for human QA.
3. **Guardrails**: Maintain a global kill switch, daily auto-clear caps, score/confidence drift monitoring, and automatic fallback to `HUMAN_APPROVAL_REQUIRED` if metrics degrade.
4. **Hard Human Boundary**: Rejections and any case with a `CRITICAL` finding always remain human-owned.

---

## Setup, Migration & Tests

```bash
# 1. Copy environment variables
cp .env.example .env

# 2. Install dependencies & build shared contracts
npm install
npm --workspace=packages/shared run build

# 3. Migrate real PDFs from data/files/ into SQLite
npm --workspace=apps/api run migrate:files

# 4. Run backend & frontend in separate terminals
npm run dev:api   # http://localhost:3001
npm run dev:web   # http://localhost:5173

# 5. Run automated tests
npm test
```

---

## AI Tools Disclosure & Personal Design Decisions

- **AI Tools Used**: Antigravity AI coding assistant was used for scaffolding, TypeScript boilerplate, and test generation.
- **Personal Architectural Decisions**:
  - **Custom TypeScript State Machine** over an external agent framework so phase transitions, retry budgets, and failure branches remain explicit and unit-testable.
  - **Strict Action Separation**: Decoupling AI `ProposedAction` records from `ActionExecutor` (which requires a persisted `Authorisation`) so an AI agent can never directly mutate employee onboarding status.
  - **Hybrid Deterministic + LLM Agents**: Keeping risk scoring, policy guards, and document/timeline rules deterministic for auditability while reserving LLM calls for borderline name adjudication, narrative summaries, and PDF field extraction.
