import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const resolvedPath = path.resolve(__dirname, '../../', env.databasePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  dbInstance = new Database(resolvedPath);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');

  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
  dbInstance.exec(schemaSql);

  // Safe migration for existing DBs missing file_path / raw_text columns
  const cols = dbInstance.prepare(`PRAGMA table_info(documents)`).all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('file_path')) {
    dbInstance.exec(`ALTER TABLE documents ADD COLUMN file_path TEXT`);
  }
  if (!colNames.has('raw_text')) {
    dbInstance.exec(`ALTER TABLE documents ADD COLUMN raw_text TEXT`);
  }

  return dbInstance;
}
