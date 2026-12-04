import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from './test-database';

/** Recrée la base de test à partir des migrations (ce qui les teste aussi). */
export default function setup() {
  const url = testDatabaseUrl();
  execFileSync(
    process.execPath,
    [
      'node_modules/prisma/build/index.js',
      'migrate',
      'reset',
      '--force',
      '--skip-seed',
      '--skip-generate',
    ],
    { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' },
  );
}
