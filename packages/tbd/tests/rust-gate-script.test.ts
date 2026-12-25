import { spawnSync } from 'node:child_process';
import {
  chmod,
  copyFile,
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { subprocessTestTimeout } from './test-helpers.js';

const SCRIPT = join(
  import.meta.dirname,
  '..',
  'docs',
  'guidelines',
  'scripts',
  'check-rust-gate.mjs',
);

function run(args: string[], env = process.env, scriptPath = SCRIPT) {
  return spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8', env });
}

async function fakeRustToolchain(root: string, installedTargets: string[] = ['target-a']) {
  const directory = join(root, 'fake-toolchain');
  const implementation = join(directory, 'fake-toolchain.cjs');
  const cargoLog = join(root, 'cargo-args.jsonl');
  const rustupLog = join(root, 'rustup-calls.jsonl');
  await mkdir(directory);
  await writeFile(
    implementation,
    [
      "const { appendFileSync } = require('node:fs');",
      "const { basename } = require('node:path');",
      'const args = process.argv.slice(1);',
      "if (basename(args[0] ?? '') === 'clippy') {",
      '  appendFileSync(process.env.FAKE_CARGO_LOG, `${JSON.stringify({ cwd: process.cwd(), args })}\\n`);',
      '  if (process.env.FAKE_CARGO_STDERR) {',
      '    process.stderr.write(process.env.FAKE_CARGO_STDERR);',
      '  }',
      '  process.exit(0);',
      '}',
      "if (basename(args[0] ?? '') === 'target') {",
      '  const normalizedArgs = [basename(args[0] ?? ""), ...args.slice(1)];',
      '  appendFileSync(process.env.FAKE_RUSTUP_LOG, `${JSON.stringify({ cwd: process.cwd(), args: normalizedArgs })}\\n`);',
      '  process.stdout.write(`${process.env.FAKE_RUSTUP_TARGETS}\\n`);',
      '  process.exit(0);',
      '}',
      '',
    ].join('\n'),
  );

  const installBinary = async (name: string) => {
    const executable = join(directory, process.platform === 'win32' ? `${name}.exe` : name);
    try {
      await link(process.execPath, executable);
    } catch {
      await copyFile(process.execPath, executable);
    }
    if (process.platform !== 'win32') {
      await chmod(executable, 0o755);
    }
  };

  await installBinary('cargo');
  await installBinary('rustup');

  return {
    cargoLog,
    rustupLog,
    env: {
      ...process.env,
      FAKE_CARGO_LOG: cargoLog,
      FAKE_RUSTUP_LOG: rustupLog,
      FAKE_RUSTUP_TARGETS: installedTargets.join('\n'),
      NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require=${JSON.stringify(implementation)}`]
        .filter(Boolean)
        .join(' '),
      PATH: `${directory}${delimiter}${process.env.PATH ?? ''}`,
    },
  };
}

// The contradictory-options subprocess took 6.08s under full-suite parallel load and
// 42ms alone. Use the shared subprocess budget so this remains a contract test, not a
// scheduler-load probe.
describe('check-rust-gate guideline script', { timeout: subprocessTestTimeout() }, () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'tbd-rust-gate-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('documents every command, mode, and exit-status class in help output', () => {
    const result = run(['--help']);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('lint-policy');
    expect(result.stdout).toContain('cross-targets');
    expect(result.stdout).toContain('strict rejects missing targets');
    expect(result.stdout).toContain('2  Invalid command usage exits before any gate runs.');
  });

  it('executes main() when invoked through a symlink instead of silently exiting 0', async () => {
    const symlinkPath = join(root, 'check-rust-gate-link.mjs');
    await symlink(SCRIPT, symlinkPath, 'file');

    const help = run(['--help'], process.env, symlinkPath);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('Usage:');

    // Prove a failing gate invoked via symlink still fails nonzero.
    const metadataFile = join(root, 'empty-metadata.json');
    await writeFile(metadataFile, JSON.stringify({ workspace_members: [], packages: [] }));
    const failed = run(['lint-policy', '--metadata-file', metadataFile], process.env, symlinkPath);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('cargo metadata returned no workspace member packages');
  });

  it('returns a usage error for unknown, incomplete, empty, or misplaced options', () => {
    const unknown = run(['lint-policy', '--unknown']);
    const incomplete = run(['lint-policy', '--manifest-path']);
    const emptyValue = run(['cross-targets', '--target', '']);
    const whitespaceValue = run(['cross-targets', '--target', '   ']);
    const emptyInline = run(['lint-policy', '--manifest-path=']);
    const emptyCsv = run(['plan-cross-targets', '--expected', ' , ', '--installed', 'target-a']);
    const installedOnCross = run([
      'cross-targets',
      '--mode',
      'strict',
      '--target',
      'target-a',
      '--installed',
      'target-a',
    ]);
    const modeOnLintPolicy = run(['lint-policy', '--mode', 'strict']);
    const targetOnPlan = run([
      'plan-cross-targets',
      '--target',
      'target-a',
      '--installed',
      'target-a',
    ]);
    const mutuallyExclusive = run([
      'lint-policy',
      '--manifest-path',
      'Cargo.toml',
      '--metadata-file',
      'metadata.json',
    ]);
    const boolWithValue = run([
      'plan-cross-targets',
      '--expected',
      'target-a',
      '--installed',
      'target-a',
      '--all-features=true',
    ]);

    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain('unknown option: --unknown');
    expect(incomplete.status).toBe(2);
    expect(incomplete.stderr).toContain('--manifest-path requires a value');
    expect(emptyValue.status).toBe(2);
    expect(emptyValue.stderr).toContain('--target requires a value');
    expect(whitespaceValue.status).toBe(2);
    expect(whitespaceValue.stderr).toContain('--target requires a value');
    expect(emptyInline.status).toBe(2);
    expect(emptyInline.stderr).toContain('--manifest-path requires a non-empty value');
    expect(emptyCsv.status).toBe(2);
    expect(emptyCsv.stderr).toContain('--expected requires at least one non-empty value');
    expect(installedOnCross.status).toBe(2);
    expect(installedOnCross.stderr).toContain('--installed is not valid for cross-targets');
    expect(modeOnLintPolicy.status).toBe(2);
    expect(modeOnLintPolicy.stderr).toContain('--mode is not valid for lint-policy');
    expect(targetOnPlan.status).toBe(2);
    expect(targetOnPlan.stderr).toContain('--target is not valid for plan-cross-targets');
    expect(mutuallyExclusive.status).toBe(2);
    expect(mutuallyExclusive.stderr).toContain(
      '--manifest-path cannot be combined with --metadata-file',
    );
    expect(boolWithValue.status).toBe(2);
    expect(boolWithValue.stderr).toContain('--all-features does not take a value');
  });

  it('supports --flag=value syntax across subcommands', () => {
    const result = run([
      'plan-cross-targets',
      '--mode=local',
      '--expected=target-a,target-b',
      '--installed=target-a',
      '--features=cli,serde',
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('LINT TARGET: target-a');
    expect(result.stdout).toContain('SKIP TARGET: target-b');
  });

  describe('manifestDeclaresLintPolicy TOML scanning', () => {
    // Evaluate check-rust-gate.mjs in native Node ESM rather than importing `.mjs`
    // directly into Vitest, which resolves `.mjs` with shebangs inconsistently on Windows.
    function evaluateCases(cases: readonly (readonly [string, string])[]): boolean[] {
      const result = spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `
import { pathToFileURL } from 'node:url';
const { manifestDeclaresLintPolicy } = await import(pathToFileURL(process.env.RUST_GATE_SCRIPT).href);
const inputs = JSON.parse(process.env.RUST_GATE_CASES);
process.stdout.write(JSON.stringify(inputs.map((content) => manifestDeclaresLintPolicy(content))));
          `,
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            RUST_GATE_SCRIPT: SCRIPT,
            RUST_GATE_CASES: JSON.stringify(cases.map(([, content]) => content)),
          },
        },
      );
      expect(result.status, result.stderr).toBe(0);
      return JSON.parse(result.stdout) as boolean[];
    }

    it('accepts every valid lint policy form', () => {
      const cases = [
        ['[lints] workspace = true', '[package]\nname = "a"\n[lints]\nworkspace = true\n'],
        ['[lints.rust] with key', '[package]\nname = "a"\n[lints.rust]\nwarnings = "deny"\n'],
        [
          '[lints.clippy] inline table value',
          '[lints.clippy]\npedantic = { level = "deny", priority = -1 }\n',
        ],
        ['dotted lints.workspace = true', 'lints.workspace = true\n'],
        ['inline lints = { workspace = true }', 'lints = { workspace = true }\n'],
        ['inline lints tool table with keys', 'lints = { rust = { warnings = "deny" } }\n'],
        ['spaced and quoted header', '[ lints . "clippy" ]\nunwrap_used = "deny"\n'],
        ['single-quoted header and key', '[\'lints\']\n"workspace" = true\n'],
        ['Unicode escape in a basic header key', '["l\\u0069nts"]\nworkspace = true\n'],
        ['Unicode escape in a basic assignment key', '[lints]\n"work\\U00000073pace" = true\n'],
        ['dotted key inside [lints]', '[lints]\nrust.warnings = "deny"\n'],
        ['UTF-8 BOM before [lints]', '\uFEFF[lints]\nworkspace = true\n'],
      ] as const;

      const results = evaluateCases(cases);
      cases.forEach(([label], index) => {
        expect(results[index], label).toBe(true);
      });
    });

    it('rejects missing, empty, false, or decoy lint policy forms', () => {
      const cases = [
        ['no lints section', '[package]\nname = "a"\n'],
        ['empty [lints] at EOF', '[package]\nname = "a"\n[lints]\n'],
        [
          'empty [lints] before next table',
          '[package]\nname = "a"\n[lints]\n# comment only\n[dependencies]\nserde = "1"\n',
        ],
        ['[lints] workspace = false', '[lints]\nworkspace = false\n'],
        ['dotted lints.workspace = false', 'lints.workspace = false\n'],
        ['empty inline lints = {}', 'lints = {}\n'],
        ['inline lints = { workspace = false }', 'lints = { workspace = false }\n'],
        ['empty inline tool table', 'lints = { rust = {} }\n'],
        ['empty [lints.rust]', '[lints.rust]\n# nothing here\n'],
        [
          'workspace root [workspace.lints] does not opt package in',
          '[workspace.lints.rust]\nwarnings = "deny"\n',
        ],
        ['[package.metadata.lints]', '[package.metadata.lints]\nworkspace = true\n'],
        ['commented out [lints]', '# [lints]\n# workspace = true\n'],
        [
          'multiline basic string containing [lints]',
          '[package]\ndescription = """\n[lints]\nworkspace = true\n"""\n',
        ],
        [
          'multiline literal string containing [lints]',
          "[package]\ndescription = '''\n[lints]\nworkspace = true\n'''\n",
        ],
        [
          'escaped quotes inside multiline basic string',
          '[package]\ndescription = """hello \\"""\n[lints]\nworkspace = true\n"""\n',
        ],
      ] as const;

      const results = evaluateCases(cases);
      cases.forEach(([label], index) => {
        expect(results[index], label).toBe(false);
      });
    });
  });

  it('fails when any cargo metadata workspace member has no lint policy', async () => {
    const goodManifest = join(root, 'good', 'Cargo.toml');
    const badManifest = join(root, 'bad', 'Cargo.toml');
    await mkdir(join(root, 'good'));
    await mkdir(join(root, 'bad'));
    await writeFile(goodManifest, '[package]\nname = "good"\n[lints]\nworkspace = true\n');
    await writeFile(badManifest, '[package]\nname = "bad"\n[lints]\nworkspace = false\n');
    const metadataFile = join(root, 'metadata.json');
    await writeFile(
      metadataFile,
      JSON.stringify({
        workspace_members: ['good 0.1.0', 'bad 0.1.0'],
        packages: [
          { id: 'good 0.1.0', manifest_path: goodManifest },
          { id: 'bad 0.1.0', manifest_path: badManifest },
        ],
      }),
    );

    const result = run(['lint-policy', '--metadata-file', metadataFile]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`NO LINT POLICY: ${badManifest}`);
    expect(result.stderr).toContain('1 workspace member(s) have no [lints] policy');
  });

  it('fails when cargo metadata returns no workspace members', async () => {
    const metadataFile = join(root, 'metadata.json');
    await writeFile(metadataFile, JSON.stringify({ workspace_members: [], packages: [] }));

    const result = run(['lint-policy', '--metadata-file', metadataFile]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cargo metadata returned no workspace member packages');
  });

  it('rejects malformed Cargo metadata instead of treating missing fields as empty', async () => {
    const metadataFile = join(root, 'metadata.json');
    await writeFile(metadataFile, JSON.stringify({ packages: [] }));

    const result = run(['lint-policy', '--metadata-file', metadataFile]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('has no string workspace_members array');
  });

  it('passes only after every workspace member declares a lint policy', async () => {
    const manifest = join(root, 'Cargo.toml');
    await writeFile(manifest, '[package]\nname = "member"\n[lints.rust]\nwarnings = "deny"\n');
    const metadataFile = join(root, 'metadata.json');
    await writeFile(
      metadataFile,
      JSON.stringify({
        workspace_members: ['member 0.1.0'],
        packages: [{ id: 'member 0.1.0', manifest_path: manifest }],
      }),
    );

    const result = run(['lint-policy', '--metadata-file', metadataFile]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('every workspace member declares [lints]');
  });

  it('fails strict cross-target planning when any required target is missing', () => {
    const result = run([
      'plan-cross-targets',
      '--mode',
      'strict',
      '--expected',
      'target-a,target-b',
      '--installed',
      'target-a',
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('required Rust targets are not installed: target-b');
  });

  it('lets local discovery skip missing targets without masquerading as the CI gate', () => {
    const result = run([
      'plan-cross-targets',
      '--mode',
      'local',
      '--expected',
      'target-a,target-b',
      '--installed',
      'target-a',
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('LINT TARGET: target-a');
    expect(result.stdout).toContain('SKIP TARGET: target-b');
  });

  it('runs rustup in the manifest directory, streams clippy output, and passes declared features exactly', async () => {
    const projectDir = join(root, 'nested-workspace');
    await mkdir(projectDir);
    const manifest = join(projectDir, 'Cargo.toml');
    await writeFile(manifest, '[workspace]\n');
    const toolchain = await fakeRustToolchain(root, ['target-a']);
    const cases = [
      { options: [], expected: [] },
      { options: ['--all-features'], expected: ['--all-features'] },
      {
        options: ['--features=serde,cli,serde', '--no-default-features'],
        expected: ['--no-default-features', '--features', 'cli,serde'],
      },
    ];

    for (const testCase of cases) {
      const result = run(
        [
          'cross-targets',
          '--mode=strict',
          '--target',
          'target-a',
          `--manifest-path=${manifest}`,
          ...testCase.options,
        ],
        { ...toolchain.env, FAKE_CARGO_STDERR: 'streamed-clippy-line\n' },
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stderr).toContain('streamed-clippy-line');
    }

    const expectedManifestDir = await realpath(dirname(manifest));
    const rustupCalls = (await readFile(toolchain.rustupLog, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { cwd: string; args: string[] });
    expect(rustupCalls).toHaveLength(cases.length);
    for (const call of rustupCalls) {
      expect(await realpath(call.cwd)).toBe(expectedManifestDir);
      expect(call.args).toEqual(['target', 'list', '--installed']);
    }

    const cargoCalls = (await readFile(toolchain.cargoLog, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { cwd: string; args: string[] });
    const invocations = cargoCalls.map(({ args: [command, ...rest] }) => [
      basename(command ?? ''),
      ...rest,
    ]);
    expect(invocations).toEqual(
      cases.map((testCase) => [
        'clippy',
        '--locked',
        '--workspace',
        '--all-targets',
        ...testCase.expected,
        '--manifest-path',
        manifest,
        '--target',
        'target-a',
        '--',
        '-D',
        'warnings',
      ]),
    );
  });

  it('rejects contradictory Cargo feature options', () => {
    const result = run([
      'plan-cross-targets',
      '--mode',
      'strict',
      '--expected',
      'target-a',
      '--installed',
      'target-a',
      '--all-features',
      '--features',
      'cli',
    ]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--all-features cannot be combined');
  });
});
