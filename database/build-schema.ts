import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Regenerates database/schema.sql from the migration files so the readable
 * schema can never drift from what migrations actually apply.
 * Run with: npx tsx database/build-schema.ts
 */
const root = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(root, 'migrations');
const target = path.join(root, 'schema.sql');

const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();

const parts = await Promise.all(
  files.map(async (file) => {
    const sql = await readFile(path.join(migrationsDir, file), 'utf8');
    return `-- >>> ${file}\n\n${sql.trim()}\n`;
  }),
);

const header = `-- ===========================================================================
-- ERP System API - complete schema
-- GENERATED FILE: do not edit by hand.
-- Source of truth: database/migrations/*.sql
-- Regenerate with: npx tsx database/build-schema.ts
-- ===========================================================================

`;

await writeFile(target, header + parts.join('\n'), 'utf8');
console.log(`[schema] wrote ${target} from ${files.length} migration(s)`);
