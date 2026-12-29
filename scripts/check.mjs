// Single gate command: runs every part in order without stopping at a
// failure, streams each part's output, prints a summary and exits non-zero
// when any part failed. Node built-ins only.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

// A part with two commands launches each one separately so a failure in the
// first never skips the second.
const parts = [
  {
    name: 'check:lint',
    commands: [
      ['exec', 'next', 'lint'],
      ['exec', 'prettier', '--check', '.'],
    ],
  },
  { name: 'check:types', commands: [['exec', 'tsc', '--noEmit']] },
  { name: 'test:unit', commands: [['exec', 'jest']] },
  {
    name: 'test:integration',
    commands: [
      [
        'exec',
        'jest',
        'app/api/business-projections',
        'app/api/migrate-business-projections',
        'app/api/debt-obligations',
        'app/api/card-statements',
        'app/api/credit-cards',
        'app/api/migrate-credit-card-limit',
        'app/api/columnar-plans',
        'app/api/migrate-columnar-payment-split',
        'app/api/dashboard/weekday-expenses',
      ],
      ['exec', 'jest', '-c', 'jest.integration.config.js'],
    ],
  },
  { name: 'build', commands: [['build']] },
  {
    name: 'test:e2e',
    commands: [
      ['exec', 'playwright', 'test', '-c', 'tests/e2e/playwright.config.ts'],
    ],
  },
];

function run(args, capture = false) {
  return spawnSync(pnpm, args, {
    cwd: root,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function baselineCount() {
  const file = path.join(
    root,
    'specs/003-business-income-projections/tsc-baseline.txt'
  );
  if (!existsSync(file)) return null;
  const first = Number.parseInt(readFileSync(file, 'utf8').split('\n')[0], 10);
  return Number.isNaN(first) ? null : first;
}

const results = [];

for (const part of parts) {
  if (
    part.name === 'test:e2e' &&
    results.find((r) => r.name === 'build')?.failed
  ) {
    console.log('\n=== test:e2e: no corrió (build rojo) ===');
    results.push({
      name: part.name,
      failed: true,
      note: 'no corrió (build rojo)',
    });
    continue;
  }

  console.log(`\n=== ${part.name} ===`);
  let failed = false;
  let note = '';

  for (const args of part.commands) {
    if (part.name === 'check:types') {
      const out = run(args, true);
      process.stdout.write(out.stdout ?? '');
      process.stderr.write(out.stderr ?? '');
      const errors = ((out.stdout ?? '').match(/error TS\d+/g) ?? []).length;
      const base = baselineCount();
      note = `tsc: ${errors} errores (línea base: ${base ?? 'sin registrar'})`;
      if (out.status !== 0) failed = true;
      continue;
    }
    const result = run(args);
    if (result.status !== 0) failed = true;
  }

  results.push({ name: part.name, failed, note });
}

console.log('\n=== Resumen de pnpm check ===');
for (const r of results) {
  console.log(
    `${r.failed ? '❌' : '✅'} ${r.name}${r.note ? `  ${r.note}` : ''}`
  );
}

process.exit(results.some((r) => r.failed) ? 1 : 0);
