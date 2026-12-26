/**
 * `tbd config` - Configuration management.
 *
 * See: tbd-design.md §4.9 Config
 */

import { Command } from 'commander';
import { ZodError } from 'zod';

import { BaseCommand } from '../lib/base-command.js';
import { requireInit, ValidationError } from '../lib/errors.js';
import { formatZodError } from '../../utils/zod-error-utils.js';
import { readConfig, readConfigWithMigration, writeConfig } from '../../file/config.js';
import {
  assertSharedDataSyncLockWritable,
  isLayoutUpgradeable,
  readCommonDirLayout,
  readEffectiveFormat,
  validateCommonDirLayout,
  withSharedDataSyncLock,
  writeCommonDirLayout,
} from '../../file/common-dir-layout.js';
import { ConfigSchema } from '../../lib/schemas.js';
import {
  earliestVersionReading,
  OPEN_KIND_FORMAT,
  versionReadsFormat,
} from '../../lib/tbd-format.js';
import { resolveSharedTbdPaths } from '../../lib/paths.js';

// Show config
class ConfigShowHandler extends BaseCommand {
  async run(): Promise<void> {
    const tbdRoot = await requireInit();

    const config = await readConfig(tbdRoot);

    this.output.data(config, () => {
      // Output as YAML format
      const colors = this.output.getColors();
      console.log(`${colors.dim('tbd_version:')} ${config.tbd_version}`);
      if (config.tbd_upgrades && config.tbd_upgrades.length > 0) {
        console.log(colors.dim('tbd_upgrades:'));
        for (const entry of config.tbd_upgrades) {
          const when = entry.at ? ` ${colors.dim(`(${entry.at})`)}` : '';
          console.log(`  ${colors.dim('-')} ${entry.version}${when}`);
        }
      }
      console.log(colors.dim('sync:'));
      console.log(`  ${colors.dim('branch:')} ${config.sync.branch}`);
      console.log(`  ${colors.dim('remote:')} ${config.sync.remote}`);
      console.log(`  ${colors.dim('storage:')} ${config.sync.storage}`);
      console.log(colors.dim('display:'));
      console.log(`  ${colors.dim('id_prefix:')} ${config.display.id_prefix}`);
      console.log(colors.dim('settings:'));
      console.log(`  ${colors.dim('auto_sync:')} ${config.settings.auto_sync}`);
      console.log(colors.dim('limits:'));
      console.log(`  ${colors.dim('max_body_bytes:')} ${config.limits.max_body_bytes}`);
      console.log(`  ${colors.dim('body_warn_bytes:')} ${config.limits.body_warn_bytes}`);
    });
  }
}

// Set config value
class ConfigSetHandler extends BaseCommand {
  async run(key: string, value: string): Promise<void> {
    const tbdRoot = await requireInit();

    // These fields form the compatibility fence and must advance together with the
    // shared layout. Ordinary config edits must never bypass explicit activation.
    if (['tbd_format', 'tbd_fallback_version'].includes(key.split('.')[0]!)) {
      throw new ValidationError(
        `${key} is managed by setup and format activation. Use ` +
          `\`tbd config activate-format ${OPEN_KIND_FORMAT}\` to activate the format.`,
      );
    }

    let renderedValue = value;
    let shadowedWarnNotice: string | undefined;

    const setValue = async (): Promise<void> => {
      // Read inside the same lock used by activation and setup, so a settings edit
      // cannot restore a stale format or fallback after waiting for another writer.
      const config = await readConfig(tbdRoot);
      const keys = key.split('.');
      const parsedValue = this.parseValue(value);
      try {
        this.setNestedValue(config, keys, parsedValue);
      } catch {
        throw new ValidationError(`Invalid key: ${key}`);
      }
      let validated;
      try {
        validated = ConfigSchema.parse(config);
      } catch (error) {
        if (error instanceof ZodError) {
          throw new ValidationError(`Invalid value for ${key}: ${formatZodError(error)}`);
        }
        throw error;
      }
      const normalizedValue = this.getNestedValue(validated, keys);
      renderedValue = String(normalizedValue);
      if (
        keys[0] === 'limits' &&
        validated.limits.body_warn_bytes > 0 &&
        validated.limits.body_warn_bytes >= validated.limits.max_body_bytes
      ) {
        shadowedWarnNotice =
          `limits.body_warn_bytes (${validated.limits.body_warn_bytes}) is >= ` +
          `limits.max_body_bytes (${validated.limits.max_body_bytes}); soft body warnings ` +
          `are shadowed until limits.body_warn_bytes is set below limits.max_body_bytes ` +
          `(or 0 to disable).`;
      }
      if (this.checkDryRun('Would set config', { key, value: normalizedValue })) {
        if (shadowedWarnNotice) {
          this.output.warn(shadowedWarnNotice);
        }
        return;
      }
      await writeConfig(tbdRoot, validated);
    };

    await this.execute(async () => {
      if (this.ctx.dryRun) {
        await assertSharedDataSyncLockWritable(tbdRoot);
        await setValue();
      } else {
        await withSharedDataSyncLock(tbdRoot, setValue);
      }
    }, 'Failed to write config');

    if (!this.ctx.dryRun) {
      if (shadowedWarnNotice) {
        this.output.warn(shadowedWarnNotice);
      }
      this.output.success(`Set ${key} = ${renderedValue}`);
    }
  }

  private parseValue(value: string): unknown {
    // Parse boolean
    if (value === 'true') {
      return true;
    }
    if (value === 'false') {
      return false;
    }
    // Parse number
    if (value.trim() !== '') {
      const num = Number(value);
      if (!Number.isNaN(num)) {
        return Object.is(num, -0) ? 0 : num;
      }
    }
    // Return as string
    return value;
  }

  private getNestedValue(obj: Record<string, unknown>, keys: string[]): unknown {
    let current: unknown = obj;
    for (const k of keys) {
      if (typeof current !== 'object' || current === null || !Object.hasOwn(current, k)) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[k];
    }
    return current;
  }

  private setNestedValue(obj: Record<string, unknown>, keys: string[], value: unknown): void {
    let current = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i]!;
      if (
        !Object.hasOwn(current, key) ||
        typeof current[key] !== 'object' ||
        current[key] === null
      ) {
        throw new Error(`Invalid path: ${keys.slice(0, i + 1).join('.')}`);
      }
      current = current[key] as Record<string, unknown>;
    }
    const lastKey = keys[keys.length - 1]!;
    if (!Object.hasOwn(current, lastKey)) {
      throw new Error(`Unknown key: ${keys.join('.')}`);
    }
    current[lastKey] = value;
  }
}

// Explicitly activate the readable format without changing the ordinary setup target.
class ConfigActivateFormatHandler extends BaseCommand {
  async run(format: string): Promise<void> {
    if (format !== OPEN_KIND_FORMAT) {
      throw new ValidationError(
        `Only ${OPEN_KIND_FORMAT} can be activated. Use \`tbd config activate-format ${OPEN_KIND_FORMAT}\`.`,
      );
    }
    const tbdRoot = await requireInit();
    const minimumVersion = earliestVersionReading(format);
    if (minimumVersion === undefined) {
      throw new ValidationError(`No compatible release is recorded for format ${format}`);
    }

    const activate = async () => {
      // Both reads happen under the shared writer lock on a real run. The original
      // on-disk format matters: readConfig migrates old configs in memory, but this
      // command must not silently combine ordinary migration with explicit activation.
      const { config, fromFormat } = await readConfigWithMigration(tbdRoot);
      if (fromFormat !== 'f08' && fromFormat !== OPEN_KIND_FORMAT) {
        throw new ValidationError(
          `Format activation requires an initialized f08 or ${OPEN_KIND_FORMAT} repository; ` +
            `found ${fromFormat ?? 'an unversioned config'}. Run \`tbd setup --auto\` first.`,
        );
      }
      const paths = await resolveSharedTbdPaths(tbdRoot);
      const layout = await readCommonDirLayout(paths.sharedLayoutPath);
      if (layout) {
        // A tracked f09 config can arrive in a clone whose layout still says f08.
        // Other legacy layouts require ordinary setup before this metadata-only step.
        if (isLayoutUpgradeable(layout, config) && layout.tbd_format === 'f08') {
          validateCommonDirLayout(layout, { ...config, tbd_format: 'f08' });
        } else {
          validateCommonDirLayout(layout, config);
        }
      }

      const recordedFallback = config.tbd_fallback_version;
      // A prerelease may predate the compatible code even when the numbers match.
      const fallbackVersion =
        recordedFallback &&
        !recordedFallback.includes('-') &&
        versionReadsFormat(recordedFallback, format)
          ? recordedFallback
          : minimumVersion;
      const nextConfig = {
        ...config,
        tbd_format: format,
        tbd_fallback_version: fallbackVersion,
      };
      const configChanged =
        config.tbd_format !== format || config.tbd_fallback_version !== fallbackVersion;
      const layoutChanged = layout?.tbd_format !== format;
      if (!this.ctx.dryRun) {
        // Fence this clone first. If the config write fails, the older checkout stays
        // author-fenced and re-running activation completes the interrupted transition.
        if (layoutChanged) {
          await writeCommonDirLayout(paths, nextConfig, layout);
        }
        if (configChanged) {
          await writeConfig(tbdRoot, nextConfig);
        }
      }
      return {
        format,
        minimumVersion,
        fallbackVersion,
        changed: configChanged || layoutChanged,
        dryRun: this.ctx.dryRun,
      };
    };

    const result = await this.execute(async () => {
      if (this.ctx.dryRun) {
        await assertSharedDataSyncLockWritable(tbdRoot);
        return activate();
      }
      return withSharedDataSyncLock(tbdRoot, activate);
    }, 'Failed to activate repository format');
    const nextSteps = [
      `Upgrade people, agents, and CI using this repository to get-tbd ${minimumVersion} or newer.`,
      'Commit and share .tbd/config.yml before publishing beads with new kinds.',
      `Old branches with f08 configs remain author-fenced; run \`tbd config activate-format ${format}\` there before authoring new kinds.`,
      'Returning to an old branch does not remove this clone’s format fence; older clients must upgrade.',
      'Automatic fallback requires its exact release to be published and at least 14 days old. ' +
        'Use an installed compatible CLI, wait for the cool-off, or obtain an explicit supply-chain exception.',
    ];
    this.output.data({ ...result, nextSteps }, () => {
      const action = result.dryRun ? 'Would activate' : result.changed ? 'Activated' : 'Already on';
      console.log(`${action} repository format ${format}.`);
      console.log(`Minimum compatible CLI: get-tbd ${minimumVersion}.`);
      console.log(`Launcher fallback: get-tbd ${result.fallbackVersion}.`);
      for (const step of nextSteps) {
        console.log(step);
      }
    });
  }
}

// Get config value
class ConfigGetHandler extends BaseCommand {
  async run(key: string, effective: boolean): Promise<void> {
    const tbdRoot = await requireInit();

    const config = await readConfig(tbdRoot);

    if (effective && key !== 'tbd_format') {
      throw new ValidationError('--effective requires the tbd_format key');
    }
    if (effective) {
      const { sharedLayoutPath } = await resolveSharedTbdPaths(tbdRoot);
      config.tbd_format = await readEffectiveFormat(sharedLayoutPath, config);
    }
    const keys = key.split('.');
    let value: unknown = config;

    for (const k of keys) {
      if (typeof value !== 'object' || value === null || !(k in value)) {
        throw new ValidationError(`Unknown key: ${key}`);
      }
      value = (value as Record<string, unknown>)[k];
    }

    this.output.data({ key, value }, () => {
      console.log(String(value));
    });
  }
}

const showConfigCommand = new Command('show')
  .description('Show all configuration')
  .action(async (_options, command) => {
    const handler = new ConfigShowHandler(command);
    await handler.run();
  });

const setConfigCommand = new Command('set')
  .description('Set a configuration value')
  .argument('<key>', 'Configuration key (e.g., sync.branch)')
  .argument('<value>', 'Value to set')
  .action(async (key, value, _options, command) => {
    const handler = new ConfigSetHandler(command);
    await handler.run(key, value);
  });

const getConfigCommand = new Command('get')
  .description('Get a configuration value')
  .argument('<key>', 'Configuration key')
  .option('--effective', 'Include the shared clone layout when reading tbd_format')
  .action(async (key, options: { effective?: boolean }, command) => {
    const handler = new ConfigGetHandler(command);
    await handler.run(key, options.effective === true);
  });

const activateFormatCommand = new Command('activate-format')
  .description('Explicitly activate repository format f09')
  .argument('<format>', 'Repository format to activate (f09)')
  .action(async (format, _options, command) => {
    const handler = new ConfigActivateFormatHandler(command);
    await handler.run(format);
  });

export const configCommand = new Command('config')
  .description('Manage configuration')
  .addCommand(showConfigCommand)
  .addCommand(setConfigCommand)
  .addCommand(getConfigCommand)
  .addCommand(activateFormatCommand);
