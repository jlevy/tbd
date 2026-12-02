import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, sep, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { ShardAssignment } from './shard-balance.js';
import {
  SHARD_WEIGHTS_FILE,
  balanceShards,
  fallbackShardWeight,
  formatShardWeights,
  parseShardWeights,
  shardWeightKey,
  shardWeightsFromVitestReport,
} from './shard-balance.js';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
// A Windows checkout with core.autocrlf converts the committed LF file to CRLF.
const weightsText = readFileSync(join(packageDir, SHARD_WEIGHTS_FILE), 'utf8').replace(
  /\r\n/gu,
  '\n',
);
const weights = parseShardWeights(weightsText, SHARD_WEIGHTS_FILE);

// The files vitest.config.ts includes (tests/**/*.test.ts), keyed as the sequencer keys them.
const testFiles = readdirSync(join(packageDir, 'tests'), { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.test.ts'))
  .map((name) => `tests/${name.split(sep).join('/')}`)
  .sort();

function sortedIndexes(shards: ShardAssignment[]): number[] {
  return shards.flatMap((shard) => shard.files).sort((a, b) => a - b);
}

/** Each shard as sorted keys, to compare splits of the same files given in another order. */
function shardKeys(keys: readonly string[], shards: ShardAssignment[]): string[][] {
  return shards.map((shard) => shard.files.map((index) => keys[index]!).sort());
}

function totalWeight(shards: ShardAssignment[]): number {
  return shards.reduce((sum, shard) => sum + shard.weight, 0);
}

describe('balanceShards over the real test files and committed weights', () => {
  it('lists the test files by their weight keys', () => {
    expect(testFiles).toContain('tests/shard-balance.test.ts');
  });

  it.each([2, 3])('puts every file in exactly one of %i shards, within 1.3x', (count) => {
    const shards = balanceShards(testFiles, weights, count);
    expect(sortedIndexes(shards)).toEqual(testFiles.map((_key, index) => index));

    const loads = shards.map((shard) => shard.weight);
    expect(Math.max(...loads) / Math.min(...loads)).toBeLessThanOrEqual(1.3);

    const reversed = [...testFiles].reverse();
    expect(shardKeys(reversed, balanceShards(reversed, weights, count))).toEqual(
      shardKeys(testFiles, shards),
    );
  });

  it.each([2, 3])('puts an unweighted file in exactly one of %i shards', (count) => {
    const keys = [...testFiles, 'tests/not-in-shard-weights.test.ts'];
    const shards = balanceShards(keys, weights, count);
    expect(sortedIndexes(shards)).toEqual(keys.map((_key, index) => index));
    expect(shards.filter((shard) => shard.files.includes(keys.length - 1))).toHaveLength(1);
    expect(totalWeight(shards) - totalWeight(balanceShards(testFiles, weights, count))).toBe(
      fallbackShardWeight(weights),
    );
  });
});

describe('balanceShards without useful weights', () => {
  it('spreads files by count so no shard is empty', () => {
    const keys = ['tests/a.test.ts', 'tests/b.test.ts', 'tests/c.test.ts', 'tests/d.test.ts'];
    const zeros = Object.fromEntries(keys.map((key) => [key, 0]));
    for (const given of [{}, zeros]) {
      const sizes = balanceShards(keys, given, 3).map((shard) => shard.files.length);
      expect(sizes).toEqual([2, 1, 1]);
    }
  });
});

describe('shardWeightKey', () => {
  it('gives POSIX and Windows paths the same key', () => {
    expect(shardWeightKey('/w/packages/tbd', '/w/packages/tbd/tests/a.test.ts', posix)).toBe(
      'tests/a.test.ts',
    );
    expect(
      shardWeightKey('D:/w/packages/tbd', 'd:\\w\\packages\\tbd\\tests\\a.test.ts', win32),
    ).toBe('tests/a.test.ts');
  });
});

describe('shard weights file', () => {
  it('derives rounded per-file spans from a vitest JSON report, sorted by path', () => {
    const report = JSON.stringify({
      testResults: [
        { name: '/w/packages/tbd/tests/b.test.ts', startTime: 1000.4, endTime: 1250.2 },
        { name: '/w/packages/tbd/tests/a.test.ts', startTime: 2000, endTime: 2000 },
      ],
    });
    const derived = shardWeightsFromVitestReport(report, '/w/packages/tbd', posix);
    expect(formatShardWeights(derived)).toBe(
      '{\n  "tests/a.test.ts": 0,\n  "tests/b.test.ts": 250\n}\n',
    );
  });

  it('rejects an empty report, a file outside the root, and a negative weight', () => {
    expect(() => shardWeightsFromVitestReport('{"testResults":[]}', '/w', posix)).toThrow(
      /no testResults/,
    );
    const outside = JSON.stringify({
      testResults: [{ name: '/elsewhere/x.test.ts', startTime: 0, endTime: 1 }],
    });
    expect(() => shardWeightsFromVitestReport(outside, '/w/packages/tbd', posix)).toThrow(
      /outside/,
    );
    expect(() => parseShardWeights('{"tests/a.test.ts": -1}', 'w.json')).toThrow(/non-negative/);
  });

  it('is committed in the generator format', () => {
    expect(formatShardWeights(weights)).toBe(weightsText);
  });
});
