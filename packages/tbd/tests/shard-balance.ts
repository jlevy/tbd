/**
 * Duration-weighted splitting of the vitest suite into CI shards.
 *
 * Vitest's default `--shard` sorts files by a path hash and cuts the list into equal
 * counts. The CLI test files that spawn `dist/bin.mjs` and git cost far more than the
 * in-process unit files, and they clustered: on the first sharded CI run (PR #356) the
 * Windows shards took 686 s, 313 s and 136 s, and the macOS shards 573 s and 177 s.
 * These helpers split by measured per-file duration instead; tests/shard-sequencer.ts
 * plugs them into vitest and scripts/update-shard-weights.ts regenerates the weights.
 *
 * The committed weights are Linux timings. Windows and macOS are slower in absolute
 * terms, but the cost is dominated by the same subprocess-heavy files, so the relative
 * weights, which are all the split uses, carry over.
 *
 * Weights only steer balance. Every file passed in lands in exactly one shard whatever
 * the weights say, and a file missing from them is given the median weight.
 */

import type { PlatformPath } from 'node:path';

/** The weights file, relative to the package root (`packages/tbd`). */
export const SHARD_WEIGHTS_FILE = 'tests/shard-weights.json';

/**
 * Measured cost of each test file in milliseconds, keyed by the file's POSIX path
 * relative to the package root (see {@link shardWeightKey}).
 */
export type ShardWeights = Readonly<Record<string, number>>;

/** One shard produced by {@link balanceShards}. */
export interface ShardAssignment {
  /** Indexes into the key list given to `balanceShards`, ascending. */
  files: number[];
  /** Total weight of those files. */
  weight: number;
}

/** Locale-independent string order, so the split is the same on every machine. */
function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The weights key for a test file: its path relative to `root`, with `/` separators.
 * `pathApi` is the platform's `node:path`; under `path.win32`, drive-letter case and
 * either separator in the inputs give the same key as on POSIX.
 */
export function shardWeightKey(root: string, moduleId: string, pathApi: PlatformPath): string {
  return pathApi.relative(root, moduleId).split(pathApi.sep).join('/');
}

/** Parse and validate the weights file; `source` names it in error messages. */
export function parseShardWeights(text: string, source: string): ShardWeights {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `${source}: invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${source}: expected an object mapping test file paths to milliseconds`);
  }
  const weights: Record<string, number> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(
        `${source}: weight for ${key} must be a non-negative number, got ${JSON.stringify(value)}`,
      );
    }
    weights[key] = value;
  }
  return weights;
}

/** The weight given to a file the weights do not list: their median, or 1 if empty. */
export function fallbackShardWeight(weights: ShardWeights): number {
  const values = Object.values(weights).sort((a, b) => a - b);
  if (values.length === 0) {
    return 1;
  }
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 1 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
}

/**
 * Split files into `count` shards of near-equal total weight, by greedy
 * longest-processing-time packing: heaviest file first, each into the currently
 * lightest shard. Files of equal weight go in path order, and a file that fits two
 * shards equally goes to the one with fewer files, then the lower index, so the result
 * depends only on the keys and weights, never on input order or platform. Preferring
 * the shard with fewer files also keeps every shard non-empty while there are at least
 * `count` files; vitest fails a shard that has none.
 */
export function balanceShards(
  keys: readonly string[],
  weights: ShardWeights,
  count: number,
): ShardAssignment[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`shard count must be a positive integer, got ${count}`);
  }
  const fallback = fallbackShardWeight(weights);
  const items = keys.map((key, index) => ({
    key,
    index,
    weight: Object.hasOwn(weights, key) ? weights[key]! : fallback,
  }));
  items.sort((a, b) => b.weight - a.weight || compareCodeUnits(a.key, b.key));

  const shards: ShardAssignment[] = Array.from({ length: count }, () => ({
    files: [],
    weight: 0,
  }));
  for (const item of items) {
    let target = shards[0]!;
    for (const shard of shards) {
      if (
        shard.weight < target.weight ||
        (shard.weight === target.weight && shard.files.length < target.files.length)
      ) {
        target = shard;
      }
    }
    target.files.push(item.index);
    target.weight += item.weight;
  }
  for (const shard of shards) {
    shard.files.sort((a, b) => a - b);
  }
  return shards;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Derive weights from a vitest JSON report (`--reporter=json`). A file's weight is the
 * span from its first test's start to its last test's end, in whole milliseconds; the
 * report records no import or top-level `beforeAll` time, so that cost is not counted.
 * Paths in the report are absolute and are keyed relative to `root`.
 */
export function shardWeightsFromVitestReport(
  reportText: string,
  root: string,
  pathApi: PlatformPath,
): ShardWeights {
  const report: unknown = JSON.parse(reportText);
  const testResults = isRecord(report) ? report.testResults : undefined;
  if (!Array.isArray(testResults) || testResults.length === 0) {
    throw new Error('vitest JSON report has no testResults; was the run empty?');
  }
  const totals = new Map<string, number>();
  for (const result of testResults) {
    if (
      !isRecord(result) ||
      typeof result.name !== 'string' ||
      typeof result.startTime !== 'number' ||
      typeof result.endTime !== 'number'
    ) {
      throw new Error(
        `vitest JSON report entry lacks name, startTime or endTime: ${JSON.stringify(result)}`,
      );
    }
    const key = shardWeightKey(root, result.name, pathApi);
    if (key === '..' || key.startsWith('../') || pathApi.isAbsolute(key)) {
      throw new Error(`test file ${result.name} is outside ${root}`);
    }
    totals.set(key, (totals.get(key) ?? 0) + Math.max(0, result.endTime - result.startTime));
  }
  const weights: Record<string, number> = {};
  for (const [key, total] of totals) {
    weights[key] = Math.round(total);
  }
  return weights;
}

/** Serialize weights with sorted keys, in the form Prettier leaves unchanged. */
export function formatShardWeights(weights: ShardWeights): string {
  const sorted: Record<string, number> = {};
  for (const key of Object.keys(weights).sort(compareCodeUnits)) {
    sorted[key] = weights[key]!;
  }
  return `${JSON.stringify(sorted, null, 2)}\n`;
}
