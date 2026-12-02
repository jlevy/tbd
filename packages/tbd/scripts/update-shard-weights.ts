#!/usr/bin/env npx tsx
/**
 * Regenerate tests/shard-weights.json, the per-file durations that balance the CI
 * vitest shards, from a vitest JSON report of a full, unsharded run.
 *
 * Usage (from packages/tbd; the report path is relative to it):
 *   pnpm exec vitest run --reporter=json --outputFile=tmp/vitest-report.json
 *   pnpm generate:shard-weights tmp/vitest-report.json
 *
 * The conversion lives in tests/shard-balance.ts and is unit-tested in
 * tests/shard-balance.test.ts; this is the thin CLI wrapper.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { writeFile } from 'atomically';

import {
  SHARD_WEIGHTS_FILE,
  formatShardWeights,
  shardWeightsFromVitestReport,
} from '../tests/shard-balance.js';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

async function main(argv: string[]): Promise<void> {
  const reportPath = argv[0];
  if (!reportPath || argv.length !== 1) {
    console.error('Usage: update-shard-weights.ts <vitest-json-report>');
    process.exitCode = 2;
    return;
  }
  const weights = shardWeightsFromVitestReport(readFileSync(reportPath, 'utf8'), packageRoot, path);
  const outputPath = path.join(packageRoot, SHARD_WEIGHTS_FILE);
  await writeFile(outputPath, formatShardWeights(weights), { encoding: 'utf8' });
  console.error(`Wrote ${Object.keys(weights).length} file weights to ${outputPath}`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
