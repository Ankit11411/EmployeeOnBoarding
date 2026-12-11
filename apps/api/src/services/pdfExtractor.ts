import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DocumentType } from '@onboarding/shared';
import type { LLMProvider } from '../llm/provider.js';

const execFileAsync = promisify(execFile);

export async function extractPdfText(filePath: string): Promise<string> {
  const { stdout } = await execFileAsync('pdftotext', [filePath, '-'], {
    maxBuffer: 5 * 1024 * 1024,
  });
  return stdout.trim();
}

function toIsoDateFromSlashOrDash(raw: string): string {
  const m = /(\d{2})[\/\-](\d{2})[\/\-](\d{4})/.exec(raw.trim());
  if (m) {
    const [, dd, mm, yyyy] = m;
    return `${yyyy}-${mm}-${dd}`;
  }
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  return iso ? iso[0] : raw.trim();
}

function deterministicParse(docType: DocumentType, text: string): Record<string, unknown> {
  switch (docType) {
    case 'PAN_Card.pdf': {
      const pan = /\b([A-Z]{5}[0-9]{4}[A-Z])\b/.exec(text)?.[1] ?? '';
      const dobRaw = /Date of Birth\s+([0-9\/\-]+)/i.exec(text)?.[1] ?? '';
      const name = /Name\s*\n+([A-Za-z.\s]+?)(?:\n|PHOTO|Father)/i.exec(text)?.[1]?.trim() ?? '';
      return { name, pan, dob: dobRaw ? toIsoDateFromSlashOrDash(dobRaw) : '' };
    }
    case 'Aadhaar_Card.pdf': {
      const aadhaarLast4 = /XXXX\s*XXXX\s*([0-9]{4})/i.exec(text)?.[1] ?? '';
      const dobRaw = /DOB:\s*([0-9\/\-]+)/i.exec(text)?.[1] ?? '';
      const name =
        /UNIQUE IDENTIFICATION AUTHORITY OF INDIA\s*\n+([A-Za-z.\s]+?)(?:\n|Address:|DOB:)/i.exec(text)?.[1]?.trim() ?? '';
      const addrMatch = /Address:\s*\n+(?:S\/O|D\/O|C\/O)?[^\n]*\n+([\s\S]+?)(?:\n\n|XXXX)/i.exec(text);
      const address = addrMatch
        ? addrMatch[1].replace(/\s+/g, ' ').trim()
        : '';
      return {
        name,
        dob: dobRaw ? toIsoDateFromSlashOrDash(dobRaw) : '',
        address,
        aadhaarLast4,
      };
    }
    case 'Resume.pdf': {
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const name = lines[0] ?? '';
      const expMatch = /(\d+)\+?\s*Years?\s+Experience/i.exec(text);
      const totalExperienceYears = expMatch ? Number(expMatch[1]) : 0;
      const lastEmployer =
        /(?:EXPERIENCE|WORK HISTORY)[\s\S]*?\n([A-Z][A-Za-z0-9\s.&]+(?:Pvt Ltd|Ltd|Corp|Inc|Labs|Sys|Tech|Solutions)?)/i.exec(
          text
        )?.[1]?.trim() ?? 'Previous Employer';
      const highestQualification =
        /(B\.Tech[^\n]*|M\.Tech[^\n]*|MBA[^\n]*|M\.Sc[^\n]*|B\.E\.[^\n]*)/i.exec(text)?.[1]?.trim() ?? 'Graduate';
      return { name, totalExperienceYears, lastEmployer, highestQualification };
    }
    case 'Degree_Certificate.pdf': {
      const name = /certify that\s*\n+([A-Za-z.\s]+?)\n/i.exec(text)?.[1]?.trim() ?? '';
      const passingYear = Number(/Passing Year:\s*(\d{4})/i.exec(text)?.[1] ?? 0);
      const degree =
        /admitted to the degree of\s*\n+([^\n]+(?:\nIN [^\n]+)?)/i.exec(text)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
      const university =
        text.split('\n').map((l) => l.trim()).find((l) => /UNIVERSITY|INSTITUTE/i.test(l)) ?? '';
      return { name, degree, university, passingYear };
    }
    case 'Experience_Letter.pdf': {
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const employer = lines[0] ?? '';
      const name = /certify that (?:Mr\.|Ms\.|Mrs\.)?\s*([A-Za-z.\s]+?)\s*\(/i.exec(text)?.[1]?.trim() ?? '';
      const dates = [...text.matchAll(/\((\d{4}-\d{2}-\d{2})\)/g)].map((m) => m[1]);
      const designation = /designation of\s*'([^']+)'/i.exec(text)?.[1]?.trim() ?? '';
      return {
        name,
        employer,
        designation,
        startDate: dates[0] ?? '',
        endDate: dates[1] ?? '',
      };
    }
    case 'Salary_Slips.pdf': {
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const employer = lines[0] ?? '';
      const name = /Employee Name:\s*\n+([A-Za-z.\s]+)/i.exec(text)?.[1]?.trim() ?? '';
      const months = [...text.matchAll(/\((\d{4}-\d{2})\)/g)].map((m) => m[1]);
      const grossMatch = /Gross\s+(?:Salary|Earnings|Pay)[^\d]*([\d,]+)/i.exec(text)?.[1];
      const monthlyGross = grossMatch ? Number(grossMatch.replace(/,/g, '')) : 0;
      return {
        name,
        employer,
        monthlyGross,
        months: Array.from(new Set(months)),
      };
    }
    case 'Offer_Letter.pdf': {
      const name = /To,\s*\n+(?:Mr\.|Ms\.|Mrs\.)?\s*([A-Za-z.\s]+)/i.exec(text)?.[1]?.trim() ?? '';
      const designation = /position of\s+([A-Za-z\s]+?)\./i.exec(text)?.[1]?.trim() ?? '';
      const ctcMatch = /(?:Annual CTC|CTC)[^\d]*(?:INR|Rs\.?|₹)?\s*([\d,]+)/i.exec(text)?.[1];
      const annualCtc = ctcMatch ? Number(ctcMatch.replace(/,/g, '')) : 0;
      const joinIso = /Joining Date[^\d]*(\d{4}-\d{2}-\d{2}|\d{2}[\/\-]\d{2}[\/\-]\d{4})/i.exec(text)?.[1] ?? '';
      return {
        name,
        designation,
        annualCtc,
        joiningDate: joinIso ? toIsoDateFromSlashOrDash(joinIso) : '',
      };
    }
  }
}

export async function parseDocumentFields(
  docType: DocumentType,
  rawText: string,
  llm?: LLMProvider
): Promise<Record<string, unknown>> {
  const fallback = deterministicParse(docType, rawText);

  if (llm && llm.name !== 'mock') {
    try {
      const extracted = await llm.completeJSON<Record<string, unknown>>({
        systemPrompt: `DOCUMENT_EXTRACTOR: Extract structured JSON fields for ${docType} from the provided document text. Use ISO YYYY-MM-DD dates and integer INR amounts.`,
        userPrompt: JSON.stringify({ docType, rawText, expectedKeys: Object.keys(fallback) }),
      });
      if (extracted && typeof extracted === 'object' && Object.keys(extracted).length > 0) {
        return { ...fallback, ...extracted };
      }
    } catch {
      // Fallback to deterministic extraction if LLM fails or rate-limits
    }
  }

  return fallback;
}
