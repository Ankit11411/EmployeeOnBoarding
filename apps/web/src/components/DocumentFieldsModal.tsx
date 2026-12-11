import { useState } from 'react';
import type { DocumentType } from '@onboarding/shared';

interface DocumentFieldsModalProps {
  docType: DocumentType | null;
  initialExtracted?: Record<string, unknown>;
  onSave: (docType: DocumentType, extracted: Record<string, unknown>) => void;
  onClose: () => void;
}

const FIELD_HINTS: Record<DocumentType, string[]> = {
  'PAN_Card.pdf': ['name', 'pan', 'dob'],
  'Aadhaar_Card.pdf': ['name', 'dob', 'address', 'aadhaarLast4'],
  'Resume.pdf': ['name', 'totalExperienceYears', 'lastEmployer', 'highestQualification'],
  'Degree_Certificate.pdf': ['name', 'degree', 'university', 'passingYear'],
  'Experience_Letter.pdf': ['name', 'employer', 'designation', 'startDate', 'endDate'],
  'Salary_Slips.pdf': ['name', 'employer', 'monthlyGross', 'months'],
  'Offer_Letter.pdf': ['name', 'designation', 'annualCtc', 'joiningDate'],
};

export function DocumentFieldsModal({
  docType,
  initialExtracted,
  onSave,
  onClose,
}: DocumentFieldsModalProps) {
  const [jsonText, setJsonText] = useState(
    JSON.stringify(initialExtracted ?? {}, null, 2)
  );
  const [error, setError] = useState<string | null>(null);

  if (!docType) return null;

  function handleSave() {
    try {
      const parsed = JSON.parse(jsonText);
      onSave(docType!, parsed);
      onClose();
    } catch {
      setError('Invalid JSON format');
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h3 style={{ marginTop: 0 }}>Extracted Fields: {docType}</h3>
        <p style={{ fontSize: 12, color: '#64748b' }}>
          Expected fields: <code>{FIELD_HINTS[docType].join(', ')}</code>
        </p>
        <div className="field">
          <label>Extracted JSON (simulated OCR output)</label>
          <textarea
            rows={10}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            style={{ fontFamily: 'monospace' }}
          />
        </div>
        {error && <div className="error-text">{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSave}>Save Fields</button>
        </div>
      </div>
    </div>
  );
}
