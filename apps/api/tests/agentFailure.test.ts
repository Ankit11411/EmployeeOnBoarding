import { describe, it, expect, beforeEach } from 'vitest';
import type { EmployeeCase } from '@onboarding/shared';
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';

// Isolate test DB so running vitest never wipes data/onboarding.db
process.env.DATABASE_PATH = path.join(os.tmpdir(), `onboarding-test-${process.pid}.db`);

import { getDb } from '../src/db/client.js';
import { runOnboardingSupervisor } from '../src/supervisor/stateMachine.js';

const sampleCase: EmployeeCase = {
  employeeId: 'EMP-2026-999',
  fullName: 'Rahul Sharma',
  dob: '1996-05-14',
  gender: 'Male',
  email: 'rahul.sharma@example.com',
  phone: '+919876543210',
  department: 'Engineering',
  designation: 'Senior Software Engineer',
  employmentType: 'Full-time',
  joiningDate: '2027-01-05',
  annualCtc: 1200000,
  workLocation: 'Bengaluru',
  reportingManager: 'Ananya Verma',
  employmentStatus: 'ONBOARDING_PENDING',
  identity: {
    pan: 'ABCDE1234F',
    aadhaarLast4: '4321',
    nationality: 'Indian',
    permanentAddress: '42 MG Road, Bengaluru',
    currentAddress: '42 MG Road, Bengaluru',
  },
  documents: [
    { docType: 'PAN_Card.pdf', present: true, extracted: { name: 'Rahul Sharma', pan: 'ABCDE1234F', dob: '1996-05-14' } },
    { docType: 'Aadhaar_Card.pdf', present: true, extracted: { name: 'Rahul Sharma', dob: '1996-05-14', address: '42 MG Road, Bengaluru', aadhaarLast4: '4321' } },
    { docType: 'Offer_Letter.pdf', present: true, extracted: { name: 'Rahul Sharma', designation: 'Senior Software Engineer', annualCtc: 1200000, joiningDate: '2027-01-05' } },
  ],
};

describe('Agent Failure Scenario (Must-Have)', () => {
  let internalId: string;

  beforeEach(() => {
    const db = getDb();
    db.exec('DELETE FROM employees');
    internalId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO employees (
        id, employee_id, full_name, dob, gender, email, phone, department,
        designation, employment_type, joining_date, annual_ctc, work_location,
        reporting_manager, identity_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      internalId,
      sampleCase.employeeId,
      sampleCase.fullName,
      sampleCase.dob,
      sampleCase.gender,
      sampleCase.email,
      sampleCase.phone,
      sampleCase.department,
      sampleCase.designation,
      sampleCase.employmentType,
      sampleCase.joiningDate,
      sampleCase.annualCtc,
      sampleCase.workLocation,
      sampleCase.reportingManager,
      JSON.stringify(sampleCase.identity),
      sampleCase.employmentStatus,
      new Date().toISOString()
    );
  });

  it('forces REFER_FOR_MANUAL_REVIEW, ESCALATED, and never auto-executes when Employment agent throws', async () => {
    const db = getDb();
    const runId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO workflow_runs (id, employee_id, mode, status, case_snapshot_json, started_at)
       VALUES (?, ?, 'HUMAN_REVIEW_ON_EXCEPTION', 'RUNNING', ?, ?)`
    ).run(runId, internalId, JSON.stringify(sampleCase), new Date().toISOString());

    const result = await runOnboardingSupervisor(runId, internalId, sampleCase, {
      mode: 'HUMAN_REVIEW_ON_EXCEPTION',
      simulateFailureAgent: 'EMPLOYMENT_CONSISTENCY',
      maxRetries: 1,
    });

    expect(result.status).toBe('ESCALATED');

    const rec = db
      .prepare(`SELECT decision, policy_flags_json FROM recommendations WHERE run_id = ?`)
      .get(runId) as { decision: string; policy_flags_json: string };
    expect(rec.decision).toBe('REFER_FOR_MANUAL_REVIEW');
    expect(JSON.parse(rec.policy_flags_json)).toContain('AGENT_FAILURE');

    const action = db
      .prepare(`SELECT status FROM proposed_actions WHERE run_id = ?`)
      .get(runId) as { status: string };
    expect(action.status).toBe('PROPOSED');

    const emp = db
      .prepare(`SELECT status FROM employees WHERE id = ?`)
      .get(internalId) as { status: string };
    expect(emp.status).toBe('ONBOARDING_PENDING');
  });
});
