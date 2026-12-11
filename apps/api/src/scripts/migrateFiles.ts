import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateFilesToDb } from '../services/fileIngestion.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const filesDir = path.resolve(__dirname, '../../../../data/files');

async function main() {
  console.log(`Migrating real PDF files from ${filesDir} into SQLite...`);
  const summary = await migrateFilesToDb(filesDir, false);
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
