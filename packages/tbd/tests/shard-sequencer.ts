/**
 * Vitest sequencer that splits `--shard` runs by measured file duration instead of
 * file count. Registered in vitest.config.ts; the splitting logic and its rationale are
 * in tests/shard-balance.ts.
 *
 * Only `shard` is overridden: without `--shard` vitest never calls it, and the order
 * within a shard is still `BaseSequencer.sort`.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { TestSpecification } from 'vitest/node';
import { BaseSequencer } from 'vitest/node';

import {
  SHARD_WEIGHTS_FILE,
  balanceShards,
  parseShardWeights,
  shardWeightKey,
} from './shard-balance.js';

export class WeightedShardSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { root, shard } = this.ctx.config;
    if (!shard) {
      return files;
    }
    const weightsPath = path.join(root, SHARD_WEIGHTS_FILE);
    const weights = parseShardWeights(await readFile(weightsPath, 'utf8'), weightsPath);
    const keys = files.map((spec) => shardWeightKey(root, spec.moduleId, path));
    const selected = new Set(balanceShards(keys, weights, shard.count)[shard.index - 1]!.files);
    return files.filter((_spec, index) => selected.has(index));
  }
}
