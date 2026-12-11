# Multi-Agent Employee Onboarding Risk Reviewer

> **Synthetic Data Only**: All employee profiles, PANs, Aadhaar last-4 digits, and supporting documents in this repository are purely synthetic. Do not enter real personal data.

## Repository Structure

```text
/packages/shared   Zod schemas and inferred types (agent contracts, DTOs)
/apps/api          Backend (Node.js, Fastify, TypeScript, SQLite, Supervisor, Agents, Policy, Executor)
/apps/web          Frontend (React, TypeScript, Vite — Cases, CaseForm, CaseDetail)
/data              seed.json (synthetic sample employees and test scenarios)
```

## Architecture

1. **Frontend (`apps/web`)** communicates over REST with the **Backend (`apps/api`)**, sharing validation schemas and types from **`packages/shared`**.
2. **Supervisor State Machine (`apps/api/src/supervisor/stateMachine.ts`)** orchestrates:
   - **Phase 1 (Parallel)**: Document Completeness, Identity Consistency, Employment & Compensation Consistency
   - **Phase 2**: Risk Indicator (deterministic scoring + narrative)
   - **Phase 3**: Recommendation (cited findings + confidence)
3. **Policy Guard & Autonomy Gate (`apps/api/src/policy/`)**:
   - Deterministic policy guard can only downgrade (`CLEAR_TO_ONBOARD` → `REFER_FOR_MANUAL_REVIEW` → `REJECT`).
   - Supports `HUMAN_APPROVAL_REQUIRED` and `HUMAN_REVIEW_ON_EXCEPTION`.
4. **Action Separation (`apps/api/src/executor/`)**:
   - Agents never mutate state. `ActionPlanner` creates a `ProposedAction`; `ActionExecutor` requires an `Authorisation` record and is the single code path that updates employee status.

## Getting Started

```bash
# Copy environment variables
cp .env.example .env

# Install dependencies
npm install

# Build shared contracts
npm --workspace=packages/shared run build

# Run backend & frontend in separate terminals
npm run dev:api
npm run dev:web

# Run tests
npm test
```
