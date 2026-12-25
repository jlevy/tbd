---
title: TypeScript Sorting Patterns
description: Deterministic sorting patterns and comparison chains for TypeScript
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: typescript
---
# TypeScript Sorting Patterns

**Last Updated**: 2026-12-25

**Related**: `typescript-rules`, `typescript-lint-format-rules`, `general-testing-rules`

## 1. Always Make Sorting Deterministic

Never leave a sort with only a non-unique primary key.
Although JavaScript’s `Array.prototype.sort` has been guaranteed **stable** since ES2019
(equal keys preserve their input order), input order itself is often
non-deterministic—coming from database queries without `ORDER BY`, concurrent async
results, filesystem listings, or differing insertion orders across runs.
When two items share the same primary sort value, relying on input order causes flaky
tests, confusing UI, and unreproducible bugs.

**Always add a secondary (or tertiary) sort key that is guaranteed unique**, such as an
ID or timestamp.

Use **locale-independent code-unit comparison** (`a < b ? -1 : a > b ? 1 : 0`) for
deterministic sorting.
Avoid calling `a.localeCompare(b)` without an explicit locale: it depends on the host OS
and ICU locale, so two machines or CI containers can produce different sort orders.
When you specifically want human-facing locale-aware sorting (for example, a localized
UI list), pass a cached `new Intl.Collator('en-US', { sensitivity: 'base' }).compare`
comparator explicitly.

When you want a sorted copy without mutating the original array, prefer ES2023’s
`Array.prototype.toSorted(comparator)` over `[...items].sort(comparator)`.

### BAD: Primary sort only

```typescript
// If two issues share the same priority, output depends on input order.
issues.sort((a, b) => a.priority - b.priority);
```

### GOOD: Secondary sort for determinism

```typescript
const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

issues.sort((a, b) => {
  const cmp = a.priority - b.priority;
  if (cmp !== 0) {
    return cmp;
  }
  return compareCodeUnits(a.id, b.id);
});
```

Note: subtraction (`a.priority - b.priority`) is safe only for bounded finite numbers
such as small integer priorities; for arbitrary numbers (including `Infinity`/`NaN`) or
`bigint`, prefer `<` / `>` comparisons (as in `defaultCompare` below) to avoid overflow,
`NaN`, or `bigint` return-type errors.

This pattern applies everywhere: UI lists, CLI output, test assertions, API responses.
If you can’t guarantee uniqueness of the primary key, you need a tiebreaker.

## 2. Use Comparison Chains for Multi-Field Sorts

Hand-written multi-field comparators are verbose and error-prone.
A **comparison chain** (inspired by Google Guava’s `ComparisonChain`) provides a fluent
API that’s easier to read, write, and maintain.

### Before: Manual multi-field sort with nulls

```typescript
items.sort((a, b) => {
  // Primary: priority ascending
  if (a.priority !== b.priority) {
    return a.priority - b.priority;
  }
  // Secondary: title, nulls last
  if (a.title === null && b.title !== null) {
    return 1;
  }
  if (a.title !== null && b.title === null) {
    return -1;
  }
  if (a.title !== null && b.title !== null) {
    const cmp = compareCodeUnits(a.title, b.title);
    if (cmp !== 0) {
      return cmp;
    }
  }
  // Tertiary: ID for determinism
  return compareCodeUnits(a.id, b.id);
});
```

### After: Comparison chain

```typescript
items.sort(
  comparisonChain<Item>()
    .compare((i) => i.priority)
    .compare((i) => i.title, ordering.nullsLast)
    .compare((i) => i.id)
    .result(),
);
```

The chain short-circuits: once a `.compare()` step returns non-zero, subsequent steps
are skipped. This matches the semantics of manual `if (cmp !== 0) { return cmp; }`
chains.

## 3. Comparison Chain Reference Implementation

The following is a standalone, dependency-free, immutable utility.
Default comparable types intentionally exclude `null` and `undefined` so nullable
selectors fail at compile time unless you pass `ordering.nullsLast`,
`ordering.nullsFirst`, or a custom comparator—preventing silent transitivity bugs.
Dates compare by their numeric timestamps.
The default comparator groups mixed keys by primitive type, ordering `bigint`,
`boolean`, `number`, and `string` in that sequence.
`NaN` and invalid dates share the last position after all four groups.
Copy it into your project:

```typescript
export type Comparable = string | number | bigint | boolean | Date;
export type Selector<T, K> = (item: T) => K;
export type Comparator<T> = (a: T, b: T) => number;

const toComparablePrimitive = (v: Comparable): string | number | bigint | boolean =>
  typeof v === 'object' ? v.getTime() : v;

export const defaultCompare = <K extends Comparable>(a: K, b: K): number => {
  const av = toComparablePrimitive(a);
  const bv = toComparablePrimitive(b);
  const aIsNaN = typeof av === 'number' && Number.isNaN(av);
  const bIsNaN = typeof bv === 'number' && Number.isNaN(bv);
  if (aIsNaN || bIsNaN) {
    if (aIsNaN && bIsNaN) {
      return 0;
    }
    return aIsNaN ? 1 : -1;
  }
  const aType = typeof av;
  const bType = typeof bv;
  if (aType !== bType) {
    return aType < bType ? -1 : 1;
  }
  if (av < bv) {
    return -1;
  }
  if (av > bv) {
    return 1;
  }
  return 0;
};

export const nullLastCompare = <K extends Comparable>(
  a: K | null | undefined,
  b: K | null | undefined,
): number => {
  if (a == null) {
    return b == null ? 0 : 1;
  }
  if (b == null) {
    return -1;
  }
  return defaultCompare(a, b);
};

export const nullFirstCompare = <K extends Comparable>(
  a: K | null | undefined,
  b: K | null | undefined,
): number => {
  if (a == null) {
    return b == null ? 0 : -1;
  }
  if (b == null) {
    return 1;
  }
  return defaultCompare(a, b);
};

export interface ComparisonChain<T> {
  compare<K extends Comparable>(selector: Selector<T, K>): ComparisonChain<T>;
  compare<K>(selector: Selector<T, K>, comparator: Comparator<K>): ComparisonChain<T>;
  result(): Comparator<T>;
}

const createChain = <T>(compareFn: Comparator<T>): ComparisonChain<T> => ({
  compare<K>(selector: Selector<T, K>, comparator?: Comparator<K>): ComparisonChain<T> {
    const step = comparator ?? (defaultCompare as unknown as Comparator<K>);
    return createChain<T>((a, b) => compareFn(a, b) || step(selector(a), selector(b)));
  },
  result: () => compareFn,
});

/**
 * A Google Guava-style immutable comparison chain for fluent multi-field sorting.
 *
 * const sorted = items.toSorted(
 *   comparisonChain<Item>()
 *     .compare((item) => item.title, ordering.nullsLast)
 *     .compare((item) => item.url)
 *     .result(),
 * );
 */
export const comparisonChain = <T>(): ComparisonChain<T> => createChain<T>(() => 0);

export const reverse =
  <T>(comparator: Comparator<T>): Comparator<T> =>
  (a, b) =>
    comparator(b, a);

const reversedDefaultCompare = <K extends Comparable>(a: K, b: K): number =>
  defaultCompare(b, a);

const manualOrderComparator = <T>(order: readonly T[]): Comparator<T> => {
  // Keep the first occurrence when `order` contains duplicates.
  const orderMap = new Map<T, number>();
  for (const [index, value] of order.entries()) {
    if (!orderMap.has(value)) {
      orderMap.set(value, index);
    }
  }
  return (a: T, b: T): number => {
    const indexA = orderMap.get(a);
    const indexB = orderMap.get(b);
    if (indexA === undefined) {
      return indexB === undefined ? 0 : 1;
    }
    if (indexB === undefined) {
      return -1;
    }
    return indexA - indexB;
  };
};

export const ordering = {
  nullsLast: nullLastCompare,
  nullsFirst: nullFirstCompare,
  default: defaultCompare,
  reversed: reversedDefaultCompare,
  manual: manualOrderComparator,
};
```

## 4. Common Ordering Strategies

| Ordering | Behavior |
| --- | --- |
| `ordering.default` | Primitive type order, then `<`/`>` within each type (UTF-16 code units for strings), with `NaN` and invalid dates last |
| `ordering.reversed` | Reverse of default (descending) |
| `ordering.nullsLast` | `null`/`undefined` sort after all non-null values |
| `ordering.nullsFirst` | `null`/`undefined` sort before all non-null values |
| `ordering.manual(…)` | Sort by first position in an explicit array; unlisted go last |
| `reverse(cmp)` | Wrap any comparator to invert its direction |

## 5. Usage Examples

### Simple priority + ID sort

```typescript
issues.sort(
  comparisonChain<Issue>()
    .compare((i) => i.priority)
    .compare((i) => i.id)
    .result(),
);
```

### Descending date with ID tiebreaker

```typescript
staleItems.sort(
  comparisonChain<StaleItem>()
    .compare((s) => s.daysSinceUpdate, ordering.reversed)
    .compare((s) => s.issue.id)
    .result(),
);
```

### Multi-field with nulls

```typescript
items.sort(
  comparisonChain<Item>()
    .compare((i) => i.title, ordering.nullsLast)
    .compare((i) => i.url, ordering.nullsLast)
    .compare((i) => i.sequenceNum, ordering.nullsLast)
    .result(),
);
```

### Custom enum ordering

```typescript
const statusOrder = ['active', 'pending', 'archived'] as const;

items.sort(
  comparisonChain<Item>()
    .compare((i) => i.status, ordering.manual(statusOrder))
    .compare((i) => i.name)
    .result(),
);
```

### With a custom comparator (e.g. natural sort)

```typescript
import { naturalCompare } from './sort.js';

items.sort(
  comparisonChain<Item>()
    .compare((i) => i.priority)
    .compare((i) => getShortId(i), (a, b) => naturalCompare(a, b))
    .result(),
);
```

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
