import { z } from 'zod';

export const DocumentTypeSchema = z.enum([
  'PAN_Card.pdf',
  'Aadhaar_Card.pdf',
  'Resume.pdf',
  'Degree_Certificate.pdf',
  'Experience_Letter.pdf',
  'Salary_Slips.pdf',
  'Offer_Letter.pdf',
]);
export type DocumentType = z.infer<typeof DocumentTypeSchema>;

export const PanExtractSchema = z.object({
  name: z.string().min(1),
  pan: z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/),
  dob: z.string().min(1),
});

export const AadhaarExtractSchema = z.object({
  name: z.string().min(1),
  dob: z.string().min(1),
  address: z.string().min(1),
  aadhaarLast4: z.string().regex(/^[0-9]{4}$/),
});

export const ResumeExtractSchema = z.object({
  name: z.string().min(1),
  totalExperienceYears: z.number().nonnegative(),
  lastEmployer: z.string().min(1),
  highestQualification: z.string().min(1),
});

export const DegreeExtractSchema = z.object({
  name: z.string().min(1),
  degree: z.string().min(1),
  university: z.string().min(1),
  passingYear: z.number().int().min(1950).max(2100),
});

export const ExperienceLetterExtractSchema = z.object({
  name: z.string().min(1),
  employer: z.string().min(1),
  designation: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
});

export const SalarySlipsExtractSchema = z.object({
  name: z.string().min(1),
  employer: z.string().min(1),
  monthlyGross: z.number().positive(),
  months: z.array(z.string().min(1)).min(1),
});

export const OfferLetterExtractSchema = z.object({
  name: z.string().min(1),
  designation: z.string().min(1),
  annualCtc: z.number().int().positive(),
  joiningDate: z.string().min(1),
});

export const DocumentRecordSchema = z.object({
  id: z.string().optional(),
  docType: DocumentTypeSchema,
  present: z.boolean(),
  filePath: z.string().optional(),
  extracted: z.record(z.unknown()).optional(),
  uploadedAt: z.string().optional(),
});
export type DocumentRecord = z.infer<typeof DocumentRecordSchema>;
