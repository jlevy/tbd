---
title: TypeScript YAML Handling Rules
description: Best practices for parsing and serializing YAML in TypeScript
author: Joshua Levy (github.com/jlevy) with LLM assistance
globs: "*.ts"
category: typescript
---
# TypeScript YAML Handling Rules

**Last Updated**: 2026-12-25

**Tracks**: `yaml` 2.x. Follow the package-age rule before adopting a newer release.
Zod 4.x is the recommended validation companion.

**Related**:

- `typescript-rules`
- `supply-chain-hardening`—follow the 14-day package-age rule for `yaml`, `zod`, and
  `gray-matter`.

These guidelines ensure consistent, safe, and readable YAML handling across TypeScript
codebases. YAML is deceptively tricky—inconsistent quoting, serialization differences,
and lack of validation cause subtle bugs.

## Use the Right Package

- **Use `yaml` (v2.x)**, not `js-yaml`. The `yaml` package implements YAML 1.2 (avoiding
  YAML 1.1 surprises such as `yes`/`no`/`on`/`off` booleans and implicit `Date`
  coercion), enforces `maxAliasCount` (default `100`) to guard against alias-expansion
  bombs, avoids `js-yaml` prototype-pollution advisories (such as CVE-2025-64718), and
  offers better TypeScript support and formatting control.

  ```ts
  // Good
  import { parse, stringify } from 'yaml';

  // Avoid
  import yaml from 'js-yaml';
  ```

## Centralize Serialization Options

- **Externalize settings to a central file** instead of scattering `stringify()` calls
  with ad-hoc options throughout the codebase.

  ```ts
  // lib/settings.ts
  export const DEFAULT_YAML_LINE_WIDTH = 88;

  // Readable YAML output:
  // - No forced quoting (YAML only quotes when necessary)
  // - Line wrapping at 88 chars for readability
  // - Sorted keys for deterministic diffs
  export const YAML_STRINGIFY_OPTIONS = {
    lineWidth: DEFAULT_YAML_LINE_WIDTH,
    defaultStringType: 'PLAIN',
    defaultKeyType: 'PLAIN',
    sortMapEntries: true,
  } as const;
  ```

- **Use the centralized options** wherever you serialize YAML:

  ```ts
  // serialize.ts
  import { stringify } from 'yaml';
  import { YAML_STRINGIFY_OPTIONS } from '../lib/settings.js';

  const yamlStr = stringify(frontmatterObj, YAML_STRINGIFY_OPTIONS);
  ```

- **Optionally create wrapper functions** for additional convenience:

  ```ts
  // utils/yaml-utils.ts
  import { stringify, type ToStringOptions } from 'yaml';
  import { YAML_STRINGIFY_OPTIONS } from '../lib/settings.js';

  export function stringifyYaml(data: unknown, options?: ToStringOptions): string {
    return stringify(data, { ...YAML_STRINGIFY_OPTIONS, ...options });
  }
  ```

## Recommended Defaults

These defaults produce clean, readable YAML without unnecessary quoting:

| Option | Value | Rationale |
| --- | --- | --- |
| `lineWidth` | 88 | Line wrapping for readability (matches Black formatter) |
| `defaultStringType` | `'PLAIN'` | No quotes unless necessary (e.g., special chars, colons) |
| `defaultKeyType` | `'PLAIN'` | Unquoted keys: `name:` not `"name":` |
| `sortMapEntries` | `true` | Deterministic output for clean diffs |

The key insight: YAML is designed to be human-readable.
Forcing quotes everywhere (e.g., `"value"` instead of `value`) defeats this purpose.
Use `PLAIN` types to let YAML quote only when semantically required.

## Validate with Zod

- **Always validate parsed YAML** with a Zod schema.
  Raw `parse()` is typed to return `any` (not `unknown`) and provides no runtime
  guarantees about structure; immediately narrow it to `unknown` or pass it directly to
  Zod.

  ```ts
  // Good
  import { z } from 'zod';
  import { parse } from 'yaml';

  const ConfigSchema = z.object({
    name: z.string(),
    version: z.string(),
  });

  const rawData: unknown = parse(content);
  const result = ConfigSchema.safeParse(rawData);
  if (!result.success) {
    throw new Error(`Invalid config: ${result.error.message}`);
  }
  const config = result.data; // Typed and validated

  // Avoid
  const config = parse(content) as Config; // Type assertion with no runtime validation
  ```

## Handle Merge Conflicts

- **Check for git merge conflict markers** before parsing user-editable files.
  Conflict markers cause cryptic YAML parse errors.
  Match `<<<<<<< ` / `>>>>>>> ` markers (not standalone `/^=======/m`, which
  false-positives on Markdown Setext headings and dividers inside YAML block scalars),
  and return `unknown` or validate through a Zod schema instead of casting with `as T`.

  ```ts
  import { parse } from 'yaml';
  import type { z } from 'zod';

  export function parseYamlWithConflictDetection<T>(
    content: string,
    schema: z.ZodType<T>,
    filePath?: string,
  ): T {
    if (/^<<<<<<< /m.test(content) || /^>>>>>>> /m.test(content)) {
      throw new MergeConflictError(
        'File contains unresolved git merge conflict markers',
        filePath,
      );
    }
    const raw: unknown = parse(content);
    return schema.parse(raw);
  }
  ```

## Common Antipatterns

### Antipattern: Manual String Building

```ts
// Bad: Manual YAML string construction
const yaml = `name: ${name}\nversion: ${version}`;

// Good: Use stringify()
const yaml = stringifyYaml({ name, version });
```

### Antipattern: Inconsistent Quoting

```ts
// Bad: Inconsistent options across codebase
stringify(data1, { lineWidth: 80 });
stringify(data2, { lineWidth: 100, defaultStringType: 'QUOTE_DOUBLE' });
stringify(data3); // No options

// Good: Use centralized wrapper
stringifyYaml(data1);
stringifyYaml(data2);
stringifyYaml(data3);
```

### Antipattern: Unvalidated Parsing

```ts
// Bad: Type assertion without validation
const config = parse(content) as Config;

// Good: Runtime validation
const config = ConfigSchema.parse(parse(content));
```

### Antipattern: Using gray-matter Directly for Serialization

```ts
// Bad: gray-matter.stringify() has limited formatting control
import matter from 'gray-matter';
const output = matter.stringify(body, frontmatter);
```

```ts
// Good: Centralize gray-matter and route both parsing and serialization through yaml
import matter from 'gray-matter';
import { parse as parseYaml } from 'yaml';
import { stringifyYaml } from './yaml-utils.js';

const disabledEngine = (name: string) => ({
  parse(): never {
    throw new Error(`Unsupported front-matter language "${name}"; only YAML is accepted`);
  },
});

const matterOptions = {
  engines: {
    yaml: {
      // gray-matter slices at the LF in a CRLF closing delimiter, leaving the
      // preceding CR in the YAML block. Normalize the block, not the Markdown
      // body, so the final plain scalar cannot acquire a trailing newline.
      parse: (input: string): object => parseYaml(input.replace(/\r\n?/g, '\n')) as object,
      stringify: (data: object): string => stringifyYaml(data),
    },
    javascript: disabledEngine('javascript'),
    js: disabledEngine('js'),
    json: disabledEngine('json'),
    coffee: disabledEngine('coffee'),
  },
};

const ALLOWED_FRONTMATTER_LANGUAGES = new Set(['yaml', 'yml']);

function assertYamlLanguage(content: string): void {
  // gray-matter strips a leading UTF-8 BOM before dispatching to engines, but
  // matter.test() and matter.language() inspect the raw string. Strip the BOM
  // first so a "\uFEFF---js" payload cannot bypass the language check.
  const normalized = content.replace(/^\uFEFF/u, '');
  if (!matter.test(normalized, matterOptions)) {
    return;
  }

  const language = matter.language(normalized, matterOptions).name.toLowerCase();
  if (language !== '' && !ALLOWED_FRONTMATTER_LANGUAGES.has(language)) {
    throw new Error(`Unsupported front-matter language "${language}"; only YAML is accepted`);
  }
}

export function parseMarkdownMatter(content: string): matter.GrayMatterFile<string> {
  assertYamlLanguage(content);
  return matter(content, matterOptions);
}

export function normalizeMarkdownMatter(input: string): string {
  const { data, content: rawBody } = parseMarkdownMatter(input);
  const body = rawBody.replace(/^(?:\r?\n)+/, '');
  return Object.keys(data).length > 0 ? `---\n${stringifyYaml(data)}---\n\n${body}` : body;
}
```

Keep this option object and the `gray-matter` call in one wrapper module.
Direct calls silently fall back to `gray-matter`’s legacy `js-yaml` engine, which
changes YAML semantics such as converting date-looking scalars to `Date` objects and can
reintroduce advisories in that transitive parser.
`gray-matter` also ships a built-in `javascript` engine that evaluates `---js` /
`---javascript` blocks via `eval()`. Because `matter()` strips a leading UTF-8 BOM
(`\uFEFF`) while `matter.test()` and `matter.language()` inspect the raw string, always
strip `^\uFEFF` before validating the language marker AND explicitly disable
`javascript`, `js`, `json`, and `coffee` in `matterOptions.engines` for defense in
depth.

If you do not need `gray-matter`’s extra features (excerpts, custom delimiters), a
simpler YAML-only alternative is a small delimiter splitter that extracts the `---`
block directly and passes it straight to `yaml.parse()`, eliminating `gray-matter` and
its engine dispatch surface altogether.

A `gray-matter` closing delimiter on CRLF input can leave the preceding carriage return
in the extracted YAML block.
Normalize line endings in the engine input, not the Markdown body, so final plain
scalars stay exact without rewriting body bytes.
A wrapper preserves `gray-matter`’s delimiter handling without allowing call sites to
select inconsistent YAML engines.

## Testing YAML Output

- **Test repeated CRLF blank lines.** Check the canonical separator on the first pass,
  the body’s internal line endings, and the result of a second pass.

  ```ts
  const input = '---\r\nname: demo\r\n---\r\n\r\n\r\nfirst\r\nsecond\r\n';
  const once = normalizeMarkdownMatter(input);
  expect(once).toBe('---\nname: demo\n---\n\nfirst\r\nsecond\r\n');
  expect(normalizeMarkdownMatter(once)).toBe(once);
  ```

- **Avoid rigid multi-line adjacency regexes in unit tests.** Although
  `sortMapEntries: true` guarantees deterministic alphabetical key order, asserting two
  keys are immediately adjacent breaks whenever an unrelated alphabetically intermediate
  field is added. Assert the parsed structure (via `parse()`) or individual fields unless
  you are explicitly running a full golden snapshot test.

  ```ts
  // Fragile: Breaks if a field like `notes:` is added between `name` and `version`
  expect(yaml).toMatch(/^---\nname: foo\nversion: 1/);

  // Robust: Tests individual fields or parsed structure
  expect(yaml).toContain('name: foo');
  expect(yaml).toContain('version: 1');
  ```

## Related Guidelines

- For general TypeScript rules, see `typescript-rules`
- For error handling patterns, see `error-handling-rules`

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
