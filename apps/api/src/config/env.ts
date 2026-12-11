import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export const env = {
  port: Number(process.env.PORT ?? 3001),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databasePath: process.env.DATABASE_PATH ?? '../../data/onboarding.db',
  llmProvider: (process.env.LLM_PROVIDER ?? 'mock') as 'mock' | 'gemini' | 'anthropic',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  strictPanMode: process.env.STRICT_PAN_MODE === 'true',
};
