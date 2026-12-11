import { useEffect, useState } from 'react';
import {
  DocumentTypeSchema,
  EmployeeCaseSchema,
  ddmmyyyyToIso,
  isoToDdmmyyyy,
  type DocumentRecord,
  type DocumentType,
  type EmployeeCase,
} from '@onboarding/shared';
import { apiClient } from '../api/client';
import { DocumentFieldsModal } from '../components/DocumentFieldsModal';

interface CaseFormPageProps {
  employeeId: string | null;
  onSaved: () => void;
  onCancel: () => void;
}

const DOC_LABELS: Record<DocumentType, string> = {
  'PAN_Card.pdf': 'Identity verification',
  'Aadhaar_Card.pdf': 'Address and identity',
  'Resume.pdf': 'Employment history',
  'Degree_Certificate.pdf': 'Education',
  'Experience_Letter.pdf': 'Previous employment',
  'Salary_Slips.pdf': 'Previous salary',
  'Offer_Letter.pdf': 'Employment terms',
};

export function CaseFormPage({ employeeId, onSaved, onCancel }: CaseFormPageProps) {
  const isEdit = Boolean(employeeId);

  const [empId, setEmpId] = useState('EMP-2026-101');
  const [fullName, setFullName] = useState('');
  const [dobInput, setDobInput] = useState('14-05-1996');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91');
  const [department, setDepartment] = useState('Engineering');
  const [designation, setDesignation] = useState('');
  const [employmentType, setEmploymentType] = useState<'Full-time' | 'Part-time' | 'Contract'>('Full-time');
  const [joiningInput, setJoiningInput] = useState('05-01-2027');
  const [annualCtc, setAnnualCtc] = useState('1200000');
  const [workLocation, setWorkLocation] = useState('Bengaluru');
  const [reportingManager, setReportingManager] = useState('');

  const [pan, setPan] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [nationality, setNationality] = useState('Indian');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [sameAsPermanent, setSameAsPermanent] = useState(false);

  const [documents, setDocuments] = useState<Record<DocumentType, DocumentRecord>>(() => {
    const init: any = {};
    for (const dt of DocumentTypeSchema.options) {
      init[dt] = { docType: dt, present: false, extracted: {} };
    }
    return init;
  });

  const [editingDoc, setEditingDoc] = useState<DocumentType | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!employeeId) return;
    apiClient.getEmployee(employeeId).then((emp) => {
      setEmpId(emp.employeeId);
      setFullName(emp.fullName);
      setDobInput(isoToDdmmyyyy(emp.dob));
      setGender(emp.gender);
      setEmail(emp.email);
      setPhone(emp.phone);
      setDepartment(emp.department);
      setDesignation(emp.designation);
      setEmploymentType(emp.employmentType);
      setJoiningInput(isoToDdmmyyyy(emp.joiningDate));
      setAnnualCtc(String(emp.annualCtc));
      setWorkLocation(emp.workLocation);
      setReportingManager(emp.reportingManager);
      setPan(emp.identity.pan);
      setAadhaarLast4(emp.identity.aadhaarLast4);
      setNationality(emp.identity.nationality);
      setPermanentAddress(emp.identity.permanentAddress);
      setCurrentAddress(emp.identity.currentAddress);

      setDocuments((prev) => {
        const next = { ...prev };
        for (const d of emp.documents) {
          next[d.docType] = d;
        }
        return next;
      });
    });
  }, [employeeId]);

  function loadSampleDocsForEmployee() {
    const dobIso = ddmmyyyyToIso(dobInput) ?? '1996-05-14';
    const joinIso = ddmmyyyyToIso(joiningInput) ?? '2027-01-05';
    const name = fullName || 'Rahul Sharma';
    const ctc = Number(annualCtc) || 1200000;
    setDocuments({
      'PAN_Card.pdf': { docType: 'PAN_Card.pdf', present: true, extracted: { name, pan: pan || 'ABCDE1234F', dob: dobIso } },
      'Aadhaar_Card.pdf': { docType: 'Aadhaar_Card.pdf', present: true, extracted: { name, dob: dobIso, address: permanentAddress || '42 MG Road, Bengaluru', aadhaarLast4: aadhaarLast4 || '4321' } },
      'Resume.pdf': { docType: 'Resume.pdf', present: true, extracted: { name, totalExperienceYears: 5, lastEmployer: 'Acme Tech Pvt Ltd', highestQualification: 'B.Tech' } },
      'Degree_Certificate.pdf': { docType: 'Degree_Certificate.pdf', present: true, extracted: { name, degree: 'B.Tech', university: 'VTU', passingYear: 2018 } },
      'Experience_Letter.pdf': { docType: 'Experience_Letter.pdf', present: true, extracted: { name, employer: 'Acme Tech Pvt Ltd', designation: 'Software Engineer', startDate: '2021-06-01', endDate: '2026-11-30' } },
      'Salary_Slips.pdf': { docType: 'Salary_Slips.pdf', present: true, extracted: { name, employer: 'Acme Tech Pvt Ltd', monthlyGross: 75000, months: ['2026-09', '2026-10', '2026-11'] } },
      'Offer_Letter.pdf': { docType: 'Offer_Letter.pdf', present: true, extracted: { name, designation: designation || 'Senior Software Engineer', annualCtc: ctc, joiningDate: joinIso } },
    });
  }

  async function handleSave(status: 'DRAFT' | 'ONBOARDING_PENDING') {
    setErrors([]);
    const dobIso = ddmmyyyyToIso(dobInput);
    const joinIso = ddmmyyyyToIso(joiningInput);
    if (!dobIso || !joinIso) {
      setErrors(['Dates must be in DD-MM-YYYY format.']);
      return;
    }

    const payload: EmployeeCase = {
      employeeId: empId,
      fullName,
      dob: dobIso,
      gender,
      email,
      phone,
      department,
      designation,
      employmentType,
      joiningDate: joinIso,
      annualCtc: Number(annualCtc),
      workLocation,
      reportingManager,
      employmentStatus: status,
      identity: {
        pan: pan.toUpperCase(),
        aadhaarLast4,
        nationality,
        permanentAddress,
        currentAddress: sameAsPermanent ? permanentAddress : currentAddress,
      },
      documents: Object.values(documents).filter((d) => d.present),
    };

    const parsed = EmployeeCaseSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
      return;
    }

    setSaving(true);
    try {
      if (isEdit && employeeId) {
        await apiClient.updateEmployee(employeeId, parsed.data);
      } else {
        await apiClient.createEmployee(parsed.data);
      }
      onSaved();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Failed to save case']);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <h2 style={{ margin: 0 }}>{isEdit ? `Edit Case: ${empId}` : 'New Employee Onboarding Case'}</h2>
        <button className="btn" onClick={onCancel}>Cancel</button>
      </div>

      {errors.length > 0 && (
        <div className="card" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#991b1b' }}>
          <strong>Validation Errors:</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {errors.map((e, i) => <li key={i} style={{ fontSize: 13 }}>{e}</li>)}
          </ul>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Section A: Employee Details</h3>
        <div className="form-grid">
          <div className="field"><label>Employee ID (EMP-YYYY-NNN)</label><input value={empId} disabled={isEdit} onChange={(e) => setEmpId(e.target.value)} /></div>
          <div className="field"><label>Full Name</label><input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
          <div className="field"><label>Date of Birth (DD-MM-YYYY)</label><input value={dobInput} onChange={(e) => setDobInput(e.target.value)} /></div>
          <div className="field"><label>Gender</label><select value={gender} onChange={(e) => setGender(e.target.value as any)}><option>Male</option><option>Female</option><option>Other</option></select></div>
          <div className="field"><label>Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="field"><label>Phone (+91...)</label><input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div className="field"><label>Department</label><input value={department} onChange={(e) => setDepartment(e.target.value)} /></div>
          <div className="field"><label>Designation</label><input value={designation} onChange={(e) => setDesignation(e.target.value)} /></div>
          <div className="field"><label>Employment Type</label><select value={employmentType} onChange={(e) => setEmploymentType(e.target.value as any)}><option>Full-time</option><option>Part-time</option><option>Contract</option></select></div>
          <div className="field"><label>Joining Date (DD-MM-YYYY)</label><input value={joiningInput} onChange={(e) => setJoiningInput(e.target.value)} /></div>
          <div className="field"><label>Annual CTC (INR)</label><input type="number" value={annualCtc} onChange={(e) => setAnnualCtc(e.target.value)} /></div>
          <div className="field"><label>Work Location</label><input value={workLocation} onChange={(e) => setWorkLocation(e.target.value)} /></div>
          <div className="field"><label>Reporting Manager</label><input value={reportingManager} onChange={(e) => setReportingManager(e.target.value)} /></div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Section B: Identity Details</h3>
        <div className="form-grid">
          <div className="field"><label>PAN (e.g. ABCDE1234F)</label><input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} /></div>
          <div className="field"><label>Aadhaar (last 4 digits only)</label><input maxLength={4} value={aadhaarLast4} onChange={(e) => setAadhaarLast4(e.target.value)} /></div>
          <div className="field"><label>Nationality</label><input value={nationality} onChange={(e) => setNationality(e.target.value)} /></div>
          <div className="field"><label>Permanent Address</label><input value={permanentAddress} onChange={(e) => setPermanentAddress(e.target.value)} /></div>
          <div className="field">
            <label>Current Address</label>
            <input
              value={sameAsPermanent ? permanentAddress : currentAddress}
              disabled={sameAsPermanent}
              onChange={(e) => setCurrentAddress(e.target.value)}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontWeight: 400 }}>
              <input type="checkbox" checked={sameAsPermanent} onChange={(e) => setSameAsPermanent(e.target.checked)} />
              Same as permanent address
            </label>
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Section C: Supporting Documents (Simulated OCR)</h3>
          <button className="btn btn-sm" type="button" onClick={loadSampleDocsForEmployee}>
            Load sample documents for this employee
          </button>
        </div>
        {DocumentTypeSchema.options.map((docType) => {
          const rec = documents[docType];
          return (
            <div key={docType} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={rec.present}
                  onChange={(e) =>
                    setDocuments((prev) => ({
                      ...prev,
                      [docType]: { ...prev[docType], present: e.target.checked },
                    }))
                  }
                />
                <strong>{docType}</strong>
                <span style={{ color: '#64748b' }}>— {DOC_LABELS[docType]}</span>
              </label>
              <button className="btn btn-sm" type="button" onClick={() => setEditingDoc(docType)}>
                Add extracted fields
              </button>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button className="btn" disabled={saving} onClick={() => handleSave('DRAFT')}>Save as draft</button>
        <button className="btn btn-primary" disabled={saving} onClick={() => handleSave('ONBOARDING_PENDING')}>Save Case</button>
      </div>

      <DocumentFieldsModal
        docType={editingDoc}
        initialExtracted={editingDoc ? documents[editingDoc]?.extracted : undefined}
        onSave={(dt, extracted) => {
          setDocuments((prev) => ({
            ...prev,
            [dt]: { docType: dt, present: true, extracted },
          }));
        }}
        onClose={() => setEditingDoc(null)}
      />
    </section>
  );
}
