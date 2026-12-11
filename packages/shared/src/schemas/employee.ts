import { z } from 'zod';
import { DocumentRecordSchema } from './documents.js';

export const GenderSchema = z.enum(['Male', 'Female', 'Other']);
export const EmploymentTypeSchema = z.enum(['Full-time', 'Part-time', 'Contract']);
export const EmploymentStatusSchema = z.enum([
  'DRAFT',
  'ONBOARDING_PENDING',
  'CLEARED',
  'ON_HOLD',
  'REJECTED',
]);

export const IdentityDetailsSchema = z.object({
  pan: z
    .string()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'PAN must be 5 uppercase letters, 4 digits, 1 uppercase letter'),
  aadhaarLast4: z.string().regex(/^[0-9]{4}$/, 'Aadhaar must be last 4 digits only'),
  nationality: z.string().min(2).max(60),
  permanentAddress: z.string().min(5).max(300),
  currentAddress: z.string().min(5).max(300),
});

export const EmployeeCaseSchema = z.object({
  id: z.string().optional(),
  employeeId: z
    .string()
    .regex(/^EMP-[0-9]{4}-[0-9]{3,}$/, 'Employee ID must match EMP-YYYY-NNN'),
  fullName: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z.\s]+$/, 'Full Name may only contain letters, spaces, and dots'),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DOB must be ISO date YYYY-MM-DD'),
  gender: GenderSchema,
  email: z.string().email(),
  phone: z
    .string()
    .regex(/^\+91[6-9][0-9]{9}$/, 'Phone must be +91 followed by 10 digits starting with 6-9'),
  department: z.string().min(2).max(80),
  designation: z.string().min(2).max(80),
  employmentType: EmploymentTypeSchema,
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Joining Date must be ISO date YYYY-MM-DD'),
  annualCtc: z.number().int().positive(),
  workLocation: z.string().min(2).max(100),
  reportingManager: z.string().min(2).max(80),
  employmentStatus: EmploymentStatusSchema.default('ONBOARDING_PENDING'),
  identity: IdentityDetailsSchema,
  documents: z.array(DocumentRecordSchema).default([]),
  createdAt: z.string().optional(),
});

export type EmployeeCase = z.infer<typeof EmployeeCaseSchema>;
export type IdentityDetails = z.infer<typeof IdentityDetailsSchema>;
export type EmploymentStatus = z.infer<typeof EmploymentStatusSchema>;
