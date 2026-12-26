---
title: Convex Limits and Best Practices
description: Comprehensive reference for Convex platform limits, workarounds, and performance best practices
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: convex
---
# Convex Limits and Best Practices

**Last Updated**: 2026-12-25

For Convex function syntax, validators, explicit 2-argument `ctx.db.*` calls, schema
conventions, crons, and ID type safety, see `convex-rules`. Before installing or running
Convex CLI tools or packages, follow `supply-chain-hardening` (prefer
`pnpm exec convex dev` or `bun run convex dev` over bare `npx`).

* * *

## Executive Summary

Convex enforces platform-level limits to keep transactions predictable, reactive
subscriptions fast, and multi-tenant workloads isolated.
Understanding these limits prevents runtime errors, OCC retry storms, and unexpected
billing spikes.

Key thresholds covered in this reference:

- **Per-transaction database limits**: 16 MiB read / 32,000 documents scanned; 16 MiB
  written / 16,000 documents written; 4,096 index ranges.
- **Document & value limits**: 1 MiB max document size; 8,192 max array elements; 16
  nesting levels for documents (64 for Convex values).
- **Execution & runtime limits**: Queries and mutations get 1 second of user JS
  execution. Actions get 30 minutes in the Convex runtime and 25 minutes in Node.js.
  Some callers stop waiting after 5 minutes.
  Node.js memory is configurable (`512` or `2048` MiB via `convex.json`).
- **Scaling primitives**: composite indexes, bounded `.take()` / cursor pagination,
  explicit 2-argument `ctx.db.*` signatures, `@convex-dev/aggregate` (`TableAggregate` /
  `DirectAggregate`), namespacing, and scheduled batch work.

* * *

## Core Limits Reference

### 1. Transaction Read/Write Limits

**Hard limits per query or mutation invocation:**

| Limit Type | Value | Notes |
| --- | --- | --- |
| **Maximum data read** | 16 MiB per query/mutation | Includes all scanned document bytes, not just returned rows |
| **Maximum documents scanned** | 32,000 documents per query/mutation | Hard limit |
| **Maximum data written** | 16 MiB per mutation | Hard limit |
| **Maximum documents written** | 16,000 documents per mutation | Hard limit |
| **Maximum index ranges (`db.get`/`db.query`)** | 4,096 per transaction | Hard limit |

**Self-hosted configuration:**

For self-hosted deployments, these defaults can be overridden via environment variables:

```bash
export TRANSACTION_MAX_READ_SIZE_BYTES=33554432  # 32 MiB
export TRANSACTION_MAX_READ_SIZE_ROWS=64000
export TRANSACTION_MAX_NUM_USER_WRITES=32000
export TRANSACTION_MAX_USER_WRITE_SIZE_BYTES=33554432  # 32 MiB
```

**Key constraint:** The read limit counts **all scanned document bytes**, not just
returned results.
Convex does not support field projection—reading any document reads the
entire document.

**Error manifestation:** `"transaction exceeded resource limits"` runtime error.

**Common causes:**

- Using `.collect()` on unbounded result sets without pagination.
- Scanning tables with large documents (approaching the 1 MiB limit).
- Counting operations that scan large documents (even with `.take(limit)`).
- Post-index filtering with `.filter()` instead of composite indexes.

**Source:** [Convex Production Limits](https://docs.convex.dev/production/state/limits)

### 2. Document Size and Structure Limits

**Hard limits per document or Convex value:**

| Limit | Value | Scope |
| --- | --- | --- |
| **Maximum document size** | 1 MiB (1,048,576 bytes) | Table documents |
| **Maximum fields per object/document** | 1,024 fields | Objects and documents |
| **Maximum nesting depth (documents)** | 16 levels | Stored table documents |
| **Maximum nesting depth (values)** | 64 levels | Function arguments and return values |
| **Maximum array elements** | 8,192 elements per array | Document fields and returned query arrays |
| **Maximum top-level field name / identifier length** | 64 characters | Top-level document field names, table names, index names |
| **Maximum nested field name length** | 1,024 characters | Nested object property names |

**Key constraints:**

- Field names must be nonempty and cannot start with `$` or `_` (reserved for system
  fields).
- Only plain old JavaScript objects are supported (no custom prototypes).
- Strings are stored as UTF-8 and must be valid Unicode sequences.
- System fields (`_id`, `_creationTime`) are automatically added and count toward
  limits.
- These limits are hard-coded in the value serialization layer and cannot be changed via
  plan upgrades or environment variables.

**Note on the 8,192 array element limit:** This cap applies to both:

1. Arrays stored **within** documents (e.g., `tags: string[]`).
2. Arrays **returned** by query functions (the result set itself—queries returning more
   than 8,192 documents fail even if total data size is under 16 MiB).

For bounded query results, leave headroom under 8,192:

```typescript
// SAFE: Explicit limit under 8,192 with margin
const events = await ctx.db.query('events').take(8000);

// DANGEROUS: Could exceed 8,192 elements or 16 MiB read limit
const events = await ctx.db.query('events').collect();
```

**Source:** [Convex Production Limits](https://docs.convex.dev/production/state/limits)

### 3. Deployment Classes, Concurrency, and Execution Limits

Convex Cloud organizes deployments into four classes (**S16**, **S256**, **D1024**, and
**D2048**), where **S** denotes serverless (shared infrastructure) and **D** denotes
dedicated database hardware.
The number indicates concurrent query capacity.

**Deployment classes and concurrent execution limits:**

| Capability / Limit | S16 | S256 | D1024 | D2048 |
| --- | --- | --- | --- | --- |
| **Plan availability** | Free, Starter, Business, Enterprise | Professional, Business, Enterprise | Business, Enterprise | Business, Enterprise |
| **Concurrent queries** | 16 | 256 | 1,024 | 2,048 |
| **Concurrent mutations** | 16 | 256 | 512 | 1,024 |
| **Concurrent Convex Runtime & HTTP actions** | 64 | 512 | 1,024 | 2,048 |
| **Concurrent Node.js actions** | 64 | 256 | 1,024 | 2,048 |
| **Concurrent scheduled jobs** | 8 | 256 | 512 | 1,024 |
| **Concurrent client sessions** | 1,000 | 10,000 | 100,000 | 200,000 |
| **Max dataset size** | 1 TB | 1 TB | 4 TB | 8 TB |

*Limits on dedicated classes (`D1024`/`D2048`) can be increased on a case-by-case basis
for Business and Enterprise customers.*

**Self-hosted concurrency configuration:**

```bash
export APPLICATION_MAX_CONCURRENT_QUERIES=64
export APPLICATION_MAX_CONCURRENT_MUTATIONS=64
export APPLICATION_MAX_CONCURRENT_V8_ACTIONS=64
export APPLICATION_MAX_CONCURRENT_NODE_ACTIONS=64
export APPLICATION_MAX_CONCURRENT_HTTP_ACTIONS=64
export SCHEDULED_JOB_EXECUTION_PARALLELISM=20
```

**Execution time limits (hard limits):**

| Function Type | Timeout | Notes |
| --- | --- | --- |
| **Query / Mutation (JS execution)** | 1 second | Hard user execution timeout |
| **Convex Runtime (V8) Action** | 30 minutes | Default runtime (no `"use node";`) |
| **Node.js Runtime Action** | 25 minutes | Files with `"use node";` directive |

The HTTP API, `ConvexHttpClient`, and the CLI’s `convex run` stop waiting for an action
after 5 minutes. The action continues, so retrying can duplicate side effects.
A Node.js action calling `ctx.runAction` also times out after 5 minutes.
Use a WebSocket client to wait for a longer action, or schedule it and track its
outcome.

**HTTP action limits:**

| Limit | Value | Notes |
| --- | --- | --- |
| **Request body size** | No general size cap | `multipart/form-data` bodies are limited to 20 MiB |
| **Response body size** | 100 MiB | Streaming supported |
| **Concurrent I/O operations** | 1,000 | e.g., concurrent `fetch()` calls per action |

The separate file-storage upload URL accepts files of any size with a 2-minute POST
timeout. [HTTP action limits](https://docs.convex.dev/functions/http-actions#limits),
[file upload limits](https://docs.convex.dev/file-storage/upload-files#limits)

**Scheduled functions (hard limits):**

| Limit | Value | Notes |
| --- | --- | --- |
| **Max scheduled per mutation** | 1,000 | Functions scheduled in a single mutation |
| **Max argument size per scheduled function** | 4 MiB | Per individual scheduled call |
| **Total scheduled argument size per mutation** | 16 MiB | Combined across all scheduled calls in one mutation |
| **Max outstanding scheduled functions** | 1,000,000 | Pending scheduled jobs per deployment |

**Handling long-running action work:**

For batch jobs that may exceed the 25-minute Node.js timeout (or 30-minute Convex
Runtime timeout):

1. **Resumable checkpoint pattern:** Persist a cursor in a database table
   (`{ operation, lastCursor, completed }`), process one batch per action invocation,
   and schedule the next batch via `ctx.scheduler.runAfter(0, ...)`.
2. **Sampling strategy:** For statistical audits or smoke validations, process a bounded
   subset and label the result as sampled.
3. **Reduce round-trips:** Batch reads and writes inside each query/mutation instead of
   issuing per-item `ctx.runQuery` / `ctx.runMutation` calls.

**Source:** [Convex Production Limits](https://docs.convex.dev/production/state/limits)

### 3.1 Logging Limits

Convex keeps up to 256 log lines per query or mutation and 1,024 per action.
It drops additional lines.

**Workarounds:**

- Log start, completion, and periodic milestones (e.g., every 100 items or pages) rather
  than every loop iteration.
- Return summary metrics in the function’s return value instead of logging every record.
- For high-volume traces, send summary events or use an external telemetry sink.
  Log streaming only forwards the lines Convex retains.

```typescript
// BAD: One log per item can exhaust the function's log budget.
for (let i = 0; i < items.length; i++) {
  console.log(`Processing item ${i}`);
}

// GOOD: Logs ~10 milestone lines for 1,000 items
for (let i = 0; i < items.length; i++) {
  if (i % 100 === 0) {
    console.log(`Progress: ${i}/${items.length} items processed`);
  }
}
```

### 3.2 Action Runtimes and Memory Limits

**Runtime comparison:**

| Aspect | Convex Runtime (default) | Node.js Runtime (`"use node";`) |
| --- | --- | --- |
| **Memory limit** | 64 MiB | 512 MiB default; configurable to 2,048 MiB |
| **Execution timeout** | 30 minutes | 25 minutes |
| **Max argument size** | 16 MiB | 5 MiB |
| **Max return value size** | 16 MiB | 16 MiB |
| **Cold starts** | None (V8 isolate) | Possible |
| **Supported Node.js versions** | N/A | Node.js 22, 24 (default), and 26 |
| **NPM packages** | Web-standard / `fetch`-based | Full Node.js ecosystem |

**Configuring Node.js version and memory in `convex.json`:**

```json
{
  "node": {
    "nodeVersion": "24",
    "defaultMemoryMb": 2048
  }
}
```

*Note: `node.defaultMemoryMb` accepts `512` (default) or `2048` (Beta); Node.js actions
bill at the configured memory size.*

**Self-hosted memory configuration:**

```bash
export ISOLATE_MAX_USER_HEAP_SIZE=134217728      # 128 MiB for V8 (default 64 MiB)
export ISOLATE_MAX_HEAP_EXTRA_SIZE=67108864      # 64 MiB extra
export AWS_STATIC_LAMBDA_MEMORY_LIMIT_MB=1024    # 1 GiB for Node.js (default 512 MiB)
```

**Key constraints:**

- The `"use node";` directive applies to the **entire file**—you cannot mix runtimes in
  one file, and `"use node";` files may only contain actions (no queries or mutations).
- Start with the default Convex Runtime (faster startup, 30-minute timeout, 16 MiB
  args). Switch to `"use node";` only when you need >64 MiB memory or Node.js-only
  packages/APIs.

```typescript
'use node';

import { v } from 'convex/values';
import { internalAction } from './_generated/server';

export const memoryIntensiveAction = internalAction({
  args: { sourceUrl: v.string() },
  returns: v.number(),
  handler: async (_ctx, args) => {
    // Runs with 512 MiB (or 2,048 MiB via convex.json node.defaultMemoryMb)
    const response = await fetch(args.sourceUrl);
    const payload = await response.text();
    return payload.length;
  },
});
```

To request custom limits on Business/Enterprise plans, contact Convex support via the
dashboard or support@convex.dev.

**Sources:** [Convex Runtimes](https://docs.convex.dev/functions/runtimes),
[Convex Actions](https://docs.convex.dev/functions/actions),
[Convex Production Limits](https://docs.convex.dev/production/state/limits)

### 4. Plans, Storage, and Bandwidth/Egress Pricing

*Pricing and quotas change periodically.
Always verify current rates at [Convex Pricing](https://www.convex.dev/pricing).
Deployments outside US East may carry a regional usage multiplier (e.g., 1.3×).*

**Plans and team limits:**

| Plan | Base Price | Developer Seats | Deployment Classes |
| --- | --- | --- | --- |
| **Free / Starter** | \$0/month + usage | 1–6 developers | `S16` |
| **Professional** | \$25/developer/month | Up to 20 developers | `S256` |
| **Business** | \$2,500/month minimum | Custom | `S16`, `S256`, `D1024`, `D2048` |
| **Enterprise** | Custom (\$2,500+/month minimum) | Custom (SSO/SAML, custom MSA) | `S16`, `S256`, `D1024`, `D2048` |

**Database storage, database I/O, and data egress:**

| Resource | Free / Starter | Professional | Business / Enterprise |
| --- | --- | --- | --- |
| **Database storage** | 0.5 GB included (\$0.22/GB overage on Starter) | 50 GB included (\$0.20/GB overage) | 50 GB+ included (\$0.20/GB serverless; \$0.45/GB dedicated) |
| **Database I/O (bandwidth)** | 1 GB/mo included (\$0.22/GB overage) | 50 GB/mo included (\$0.20/GB overage) | \$0.20/GB serverless; \$0.15/GB dedicated |
| **Data egress (files & backups)** | 1 GB/mo included (\$0.132/GB overage) | 50 GB/mo included (\$0.12/GB overage) | \$0.12/GB |

**Key constraints:**

- Database storage includes all tables **and indexes** (each index stores an additional
  copy of indexed entries).
- Database I/O counts bytes transferred between functions and the database; data egress
  counts bytes transferred out of Convex (serving user files, accessing files in
  functions, generating/restoring backups).

**Sources:** [Convex Pricing](https://www.convex.dev/pricing),
[Convex Production Limits](https://docs.convex.dev/production/state/limits)

### 5. Index and Schema Limits

**Index and schema limits (hard limits):**

| Limit | Value | Notes |
| --- | --- | --- |
| **Maximum database indexes per table** | 32 | Total across index types up to 64 in OSS backend defaults |
| **Maximum fields per index** | 16 | Queried in definition order |
| **Maximum index name length** | 64 characters | Identifier length limit |
| **Maximum tables per deployment** | 10,000 | Per deployment |
| **Maximum user modules** | 4,096 | Configurable in self-hosted deployments |

**Full-text search indexes:**

| Limit | Value |
| --- | --- |
| **Maximum full-text indexes per table** | 4 |
| **Maximum filter fields per full-text index** | 16 |
| **Maximum results per query** | 1,024 |

**Vector search indexes:**

| Limit | Value |
| --- | --- |
| **Maximum vector indexes per table** | 4 |
| **Maximum filter fields per vector index** | 16 |
| **Maximum vector dimensions** | 4,096 |
| **Maximum results per query** | 256 (default 10) |

**Key constraints:**

- Index fields must be queried in the exact order they are defined.
  Querying by `(field1, field2)` and `(field2, field1)` requires two separate indexes.
- Indexes add write overhead on insert/update and count toward database storage quota.

**Sources:**
[Convex Production Limits](https://docs.convex.dev/production/state/limits),
[Full Text Search](https://docs.convex.dev/search/text-search),
[Vector Search](https://docs.convex.dev/search/vector-search)

### 6. Function, Code Bundle, and Environment Variable Limits

**Code bundle and payload limits (hard limits):**

| Limit | Value | Notes |
| --- | --- | --- |
| **Maximum deployment bundle size** | 230 MB | Combined bundled functions |
| **Maximum argument size (Convex Runtime)** | 16 MiB | Queries, mutations, V8 actions |
| **Maximum argument size (Node.js Action)** | 5 MiB | `"use node";` actions |
| **Maximum return value size** | 16 MiB | All function types |

**Environment variable limits (hard limits):**

| Limit | Value | Notes |
| --- | --- | --- |
| **Maximum environment variables** | 512 | Per deployment (configurable via `ENV_VAR_LIMIT` when self-hosted) |
| **Maximum variable name length** | 256 characters | Per variable |
| **Maximum variable value size** | 8 KiB | Per variable |
| **Maximum total size of all env vars** | 512 KiB | Combined across deployment |

**Source:** [Convex Production Limits](https://docs.convex.dev/production/state/limits)

### 7. Runtime Architecture and Isolation Model

Understanding how Convex executes functions helps when designing high-concurrency
workloads.

#### 7.1 V8 Isolate Execution Model

Convex runs queries, mutations, and default actions inside **V8 JavaScript isolates**
hosted by a multi-tenant execution service rather than heavyweight containers:

- **Fast startup:** ~10 ms isolate spin-up vs.
  hundreds of milliseconds to seconds for container-based runtimes.
- **Per-invocation isolation:** Each function invocation gets a fresh isolate context
  with its own memory budget (64 MiB for Convex Runtime; 512 MiB or 2,048 MiB for
  Node.js). Memory is **not** shared across concurrent invocations.
- **Horizontal scaling:** On Convex Cloud, function execution scales horizontally across
  multi-tenant isolate workers, while the deployment backend coordinates transactional
  commits and conflict detection.

```
┌──────────────┐     ┌──────────────┐     ┌─────────────────────┐
│   Client     │────▶│   Backend    │────▶│ Execution Service   │
│  (your app)  │     │ (per-deploy) │     │ (multi-tenant V8)   │
└──────────────┘     └──────────────┘     └─────────────────────┘
                            │                        │
                            ▼                        ▼
                     ┌──────────────┐     ┌─────────────────────┐
                     │  Database    │     │ Isolated JS Context │
                     │  (commits)   │     │ (per invocation)    │
                     └──────────────┘     └─────────────────────┘
```

#### 7.2 Local Development vs. Cloud vs. Self-Hosted

| Deployment Mode | Architecture | Memory Limits | Scaling |
| --- | --- | --- | --- |
| **Local (`pnpm exec convex dev` / `bun run convex dev`)** | Local backend subprocess, SQLite storage | Same 64 MiB / 512 MiB+ limits | Single process |
| **Convex Cloud** | Managed multi-tenant execution + dedicated/serverless DB | Same 64 MiB / 512–2,048 MiB limits | Scales by deployment class (`S16`–`D2048`) |
| **Self-Hosted** | Open-source backend, single host by default | Configurable via env vars | Single machine unless customized |

*(Follow `supply-chain-hardening` when invoking the CLI—use your package manager’s
locked binary via `pnpm exec convex dev` or `bun run convex dev` instead of bare
`npx`.)*

#### 7.3 Implications for Concurrent Workloads

When running multiple concurrent workers that invoke actions and mutations in parallel:

1. **Per-invocation memory is independent:** Worker A using 50 MiB in a Convex Runtime
   action does not reduce Worker B’s 64 MiB budget.
2. **Concurrency slots depend on deployment class:** `S16` allows 64 concurrent actions
   (16 queries/mutations), `S256` allows 512 Convex / 256 Node.js actions (256
   queries/mutations), and `D1024`/`D2048` allow 1,024–2,048.
3. **OCC conflicts are usually the real bottleneck:** Multiple concurrent workers
   updating the same document trigger retry loops (see Pitfall 5).
4. **Scheduled fan-out has its own cap:** Scheduling from one mutation is capped at
   1,000 calls, 4 MiB per call, and 16 MiB total arguments per mutation.

**Sources:** [How Convex Works](https://stack.convex.dev/how-convex-works),
[Local Deployments](https://docs.convex.dev/cli/local-deployments),
[Self-Hosting Documentation](https://docs.convex.dev/self-hosting)

* * *

## Function Calling Rules and Composition Patterns

Violating Convex’s composition rules introduces unnecessary overhead, race conditions,
or runtime errors. These rules align directly with `convex-rules`.

### Function Type Call Matrix

| Caller Type | Callee Target | Method | Guidance |
| --- | --- | --- | --- |
| **Query** | Same-app read logic | Plain TS helper (`QueryCtx`) | Preferred; no extra validation or context overhead |
| **Query** | Convex Component query | `ctx.runQuery(components.*)` | Required across Component boundaries |
| **Query** | Same-app query | Avoid `ctx.runQuery` | Use a plain TS helper instead |
| **Query** | Any mutation | Not allowed | Queries are read-only |
| **Mutation** | Same-app read/write logic | Plain TS helper (`QueryCtx` / `MutationCtx`) | Preferred; keeps single-transaction efficiency |
| **Mutation** | Convex Component query/mutation | `ctx.runQuery` / `ctx.runMutation` | Required across Component boundaries |
| **Mutation** | Explicit sub-transaction | `ctx.runMutation(internal.*)` | Only when you need isolated rollback if callee throws |
| **Action / HTTP Action** | Queries | `ctx.runQuery(internal.*)` | Each call is a separate read transaction |
| **Action / HTTP Action** | Mutations | `ctx.runMutation(internal.*)` | Each call is a separate write transaction |
| **Action** | Cross-runtime or Component action | `ctx.runAction(...)` | Only when crossing V8 ↔ Node.js or a Component boundary |
| **Action** | Same-runtime action logic | Plain TS helper | Never nest `ctx.runAction` within the same runtime |
| **Mutation / Action** | Background work | `ctx.scheduler.runAfter(...)` | Asynchronous scheduling |

### Key Principles

1. **Use plain TypeScript helpers within the same app’s queries and mutations:**
   Although `ctx.runQuery` and `ctx.runMutation` exist on `QueryCtx`/`MutationCtx` (for
   Convex Components and explicit sub-transactions), calling your own app’s functions
   through them adds argument/return validation and isolated JS context overhead.
2. **Use `ctx.runQuery` and `ctx.runMutation` for Components, sub-transactions, and
   actions:** Components (`components.<name>.*`) isolate their own tables and must be
   called via `ctx.runQuery` / `ctx.runMutation`. Inside a mutation, `ctx.runMutation`
   runs in a sub-transaction whose writes roll back if it throws without aborting the
   outer mutation (if caught).
3. **Actions orchestrate across transactions:** Each `ctx.runQuery` or `ctx.runMutation`
   from an action runs in its own transaction—there is no atomicity across separate
   calls. Consolidate read-modify-write logic into a single mutation.
4. **Never nest same-runtime `ctx.runAction` calls:** Use `ctx.runAction` only when
   crossing runtimes (V8 ↔ Node.js) or calling a Component action.
   Otherwise extract a plain TypeScript helper function.

### Pattern: Helper Functions for Shared Logic

```typescript
import { v } from 'convex/values';
import { Id } from './_generated/dataModel';
import { query, QueryCtx } from './_generated/server';

const recordLimit = 100;

async function getCompletedRecords(ctx: QueryCtx, userId: Id<'users'>, limit: number) {
  return await ctx.db
    .query('records')
    .withIndex('by_user_and_status', (q) =>
      q.eq('userId', userId).eq('status', 'completed'),
    )
    .take(limit);
}

export const getUserStats = query({
  args: { userId: v.id('users') },
  returns: v.object({ completedCount: v.number(), hasMoreCompleted: v.boolean() }),
  handler: async (ctx, args) => {
    const records = await getCompletedRecords(ctx, args.userId, recordLimit + 1);
    return {
      completedCount: Math.min(records.length, recordLimit),
      hasMoreCompleted: records.length > recordLimit,
    };
  },
});

export const getUserHistory = query({
  args: { userId: v.id('users') },
  returns: v.array(v.object({ id: v.id('records'), date: v.number() })),
  handler: async (ctx, args) => {
    const records = await getCompletedRecords(ctx, args.userId, recordLimit);
    return records.map((r) => ({ id: r._id, date: r._creationTime }));
  },
});
```

### Pattern: Actions Orchestrating Queries and Mutations

```typescript
import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction } from './_generated/server';

export const processData = internalAction({
  args: { recordId: v.id('records') },
  returns: v.null(),
  handler: async (ctx, args) => {
    // 1. Read data (separate transaction)
    const data = await ctx.runQuery(internal.data.getData, {
      recordId: args.recordId,
    });

    // 2. External I/O or heavy compute (outside any DB transaction)
    const processed = transform(data);

    // 3. Write results (separate transaction)
    await ctx.runMutation(internal.data.updateStats, {
      recordId: args.recordId,
      stats: processed,
    });
    return null;
  },
});
```

**Important:** Steps 1 and 3 above are **not atomic**. Another mutation can modify the
record between the query and mutation calls.

### Pattern: Atomic Operations in a Single Mutation

```typescript
// WRONG: Action with race condition between read and write
export const incrementCounterUnsafe = internalAction({
  args: { counterId: v.id('counters') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const counter = await ctx.runQuery(internal.counters.getCounter, {
      counterId: args.counterId,
    });
    await ctx.runMutation(internal.counters.updateCounter, {
      counterId: args.counterId,
      value: counter.value + 1, // Race condition!
    });
    return null;
  },
});

// CORRECT: Single atomic mutation with 2-argument ctx.db.* calls
export const incrementCounter = mutation({
  args: { counterId: v.id('counters') },
  returns: v.null(),
  handler: async (ctx, args) => {
    const counter = await ctx.db.get('counters', args.counterId);
    if (!counter) {
      throw new Error('Counter not found');
    }
    await ctx.db.patch('counters', args.counterId, {
      value: counter.value + 1,
    });
    return null;
  },
});
```

**Sources:** [Convex Functions](https://docs.convex.dev/functions),
[Actions](https://docs.convex.dev/functions/actions),
[Queries](https://docs.convex.dev/functions/query-functions),
[Mutations](https://docs.convex.dev/functions/mutation-functions)

* * *

## Common Pitfalls and Workarounds

### Pitfall 1: Exceeding the 16 MiB Read Limit with `.collect()`

**Symptom:** Runtime error `"transaction exceeded resource limits"` when querying tables
with many or large documents.

**Root cause:** Using `.collect()` on queries that grow without bound.
Because Convex reads entire documents (no field projection), even moderate document
counts exceed 16 MiB if individual documents are large.

```typescript
// DANGEROUS: Fails as the events table grows
const allEvents = await ctx.db.query('events').collect();
```

**Workarounds:**

1. **Use `.take(n)` for fixed limits:**

   ```typescript
   const recentEvents = await ctx.db.query('events').order('desc').take(100);
   ```

2. **Use `.paginate(paginationOpts)` for cursor-based pagination:**

   ```typescript
   import { paginationOptsValidator, paginationResultValidator } from 'convex/server';
   import { v } from 'convex/values';
   import { query } from './_generated/server';

   const eventValidator = v.object({
     _id: v.id('events'),
     _creationTime: v.number(),
     eventType: v.string(),
   });

   export const listEvents = query({
     args: { paginationOpts: paginationOptsValidator },
     returns: paginationResultValidator(eventValidator),
     handler: async (ctx, args) => {
       return await ctx.db.query('events').order('desc').paginate(args.paginationOpts);
     },
   });
   ```

3. **Use the `limit + 1` pattern for “N+” UI badges:**

   ```typescript
   const events = await ctx.db.query('events').take(limit + 1);
   const hasMore = events.length > limit;
   const displayLabel = hasMore ? `${limit}+` : `${events.length}`;
   ```

**Sources:** [Pagination Guide](https://docs.convex.dev/database/pagination),
[Queries that Scale](https://stack.convex.dev/queries-that-scale)

### Pitfall 2: Large Documents Causing Read Limit Issues Even with `.take()`

**Symptom:** Queries fail with read limit errors even with small `.take(n)` values.

**Root cause:** Individual documents approach the 1 MiB limit, so reading even ~18–20
documents exceeds the 16 MiB transaction read cap.

```typescript
// Fails if message documents average ~900 KB each: 20 * 900 KB = 18 MB > 16 MiB
const rows = await ctx.db
  .query('messages')
  .withIndex('by_parent', (q) => q.eq('parentId', parentId))
  .take(20);
```

**Workarounds:**

1. **Separate large payloads into detail tables or file storage:**

   ```typescript
   // Keep listing/counting table light (< 10 KB per document)
   messages: defineTable({
     parentId: v.id('threads'),
     role: v.string(),
     contentSummary: v.string(),
     detailId: v.id('messageDetails'),
   }).index('by_parent', ['parentId']),

   // Fetch full payload on demand only
   messageDetails: defineTable({
     fullContent: v.string(),
   }),
   ```

2. **Pre-aggregate counters or use `@convex-dev/aggregate`** (see Pitfall 3) instead of
   scanning large documents to compute counts or sums.

### Pitfall 3: Counting and Aggregating Over Large Datasets

**Symptom:** Accurate counts, sums, or ranks over thousands to millions of records
exceed the 16 MiB / 32,000-document read limit when computed by scanning.

```typescript
// SLOW and fails at scale
const errorCount = (
  await ctx.db
    .query('events')
    .withIndex('by_type', (q) => q.eq('eventType', 'error'))
    .collect()
).length;
```

**Workarounds:**

1. **Use the official `@convex-dev/aggregate` component:**

   [Convex Aggregate Component](https://github.com/get-convex/aggregate) provides O(log
   n) counts, sums, percentiles, and offset lookups backed by an internal B-tree.
   Use `TableAggregate` to mirror a Convex table (typically wired to `convex-helpers`
   Triggers), or `DirectAggregate` for custom non-table aggregates.

   ```typescript
   import { TableAggregate } from '@convex-dev/aggregate';
   import { components } from './_generated/api';
   import { DataModel, Id } from './_generated/dataModel';

   // Define a namespaced TableAggregate over the `events` table
   export const eventsByParent = new TableAggregate<{
     Namespace: Id<'parents'>;
     Key: [string, number];
     DataModel: DataModel;
     TableName: 'events';
   }>(components.aggregate, {
     name: 'eventsByParent',
     namespace: (doc) => doc.parentId,
     sortKey: (doc) => [doc.eventType, doc._creationTime],
     sumValue: (doc) => doc.tokenCount,
   });

   // Query count with a tuple prefix bound
   const errorCount = await eventsByParent.count(ctx, {
     namespace: parentId,
     bounds: { prefix: ['error'] },
   });

   // Query sum over a bounded time window for one event type
   const errorTokens = await eventsByParent.sum(ctx, {
     namespace: parentId,
     bounds: {
       lower: { key: ['error', startTs], inclusive: true },
       upper: { key: ['error', endTs], inclusive: true },
     },
   });
   ```

   **Key features:**
   - **Namespaces:** Partition trees by entity (`namespace: (doc) => doc.parentId`) to
     eliminate cross-entity OCC contention.
   - **Tuple `sortKey` & `bounds`:** Supports `{ prefix: [...] }`, `{ eq: ... }`, and
     `{ lower: { key, inclusive }, upper: { key, inclusive } }`.
   - **`sumValue`:** Tracks numeric totals alongside counts.
   - **Batch queries:** `countBatch()`, `sumBatch()`, and `atBatch()`.
   - **Triggers:** `eventsByParent.trigger()` / `idempotentTrigger()` keep the aggregate
     in sync with table writes automatically.

2. **Maintain write-time counters (small concurrency only):**

   ```typescript
   await ctx.db.patch('entities', entityId, {
     errorCount: (record.errorCount ?? 0) + 1,
     totalTokens: (record.totalTokens ?? 0) + tokens,
   });
   ```

   *Limitation:* High write rates on the same document cause OCC conflicts and do not
   support ad-hoc range filtering.

3. **Statistical sampling for approximate metrics:** Sample a fixed `.take(1000)` window
   only when exact counts are unnecessary.

**Source:** [Convex Aggregate Component](https://github.com/get-convex/aggregate)

### Pitfall 4: Post-Index Filtering Instead of Composite Indexes

**Symptom:** Queries are slow or hit read limits despite using `.withIndex()`.

**Root cause:** Chaining `.filter()` after `.withIndex()` still reads every document
matching the index prefix before discarding non-matching rows in JS.

```typescript
// INEFFICIENT: Scans all items for parentId before filtering status
const items = await ctx.db
  .query('items')
  .withIndex('by_parent', (q) => q.eq('parentId', parentId))
  .filter((q) => q.eq(q.field('status'), 'active'))
  .take(100);
```

**Workaround:** Define a composite index matching the exact query predicates:

```typescript
// convex/schema.ts
items: defineTable({
  parentId: v.id('parents'),
  status: v.string(),
}).index('by_parent_and_status', ['parentId', 'status']),

// Query using the composite index
const items = await ctx.db
  .query('items')
  .withIndex('by_parent_and_status', (q) =>
    q.eq('parentId', parentId).eq('status', 'active'),
  )
  .take(100);
```

**Sources:**
[Indexes and Query Performance](https://docs.convex.dev/database/reading-data/indexes),
[Queries that Scale](https://stack.convex.dev/queries-that-scale)

### Pitfall 5: Optimistic Concurrency Control (OCC) Conflicts

**Symptom:** Mutations retry repeatedly or fail with write conflicts under concurrency.

**Root cause:** Concurrent mutations read and write the same documents.
Convex detects conflicting read/write sets at commit time and retries.

```typescript
// High-contention hotspot if many concurrent mutations patch the same record
const record = await ctx.db.get('records', recordId);
if (!record) {
  throw new Error('Record not found');
}
await ctx.db.patch('records', recordId, {
  eventCount: record.eventCount + 1,
});
```

**Workarounds:**

1. **Consolidate related writes into a single atomic mutation:**

   ```typescript
   // WRONG: Action issues two separate mutations (non-atomic)
   export const startWorkflowUnsafe = internalAction({
     args: { ownerId: v.id('users') },
     returns: v.null(),
     handler: async (ctx, args) => {
       const sessionId = await ctx.runMutation(internal.workflows.createSession, {
         ownerId: args.ownerId,
       });
       await ctx.runMutation(internal.workflows.createWorkflow, { sessionId });
       return null;
     },
   });

   // CORRECT: One atomic mutation creates both documents
   export const createSessionAndWorkflow = mutation({
     args: { ownerId: v.id('users') },
     returns: v.object({
       sessionId: v.id('sessions'),
       workflowId: v.id('workflows'),
     }),
     handler: async (ctx, args) => {
       const sessionId = await ctx.db.insert('sessions', {
         ownerId: args.ownerId,
       });
       const workflowId = await ctx.db.insert('workflows', { sessionId });
       return { sessionId, workflowId };
     },
   });
   ```

2. **Batch inserts in one mutation instead of looping `ctx.runMutation`:**

   ```typescript
   export const createEntities = internalMutation({
     args: {
       configs: v.array(v.object({ name: v.string() })),
     },
     returns: v.array(v.id('entities')),
     handler: async (ctx, args) => {
       const ids = [];
       for (const config of args.configs) {
         ids.push(await ctx.db.insert('entities', config));
       }
       return ids;
     },
   });
   ```

3. **Stagger scheduled mutations that touch shared documents:**

   ```typescript
   for (let i = 0; i < items.length; i++) {
     await ctx.scheduler.runAfter(100 * i, internal.items.processItem, {
       itemId: items[i],
     });
   }
   ```

4. **Isolate writes with namespaced `@convex-dev/aggregate` trees:**

   ```typescript
   // Insert document and mirror it into a namespaced TableAggregate
   const eventId = await ctx.db.insert('events', {
     parentId: entityId,
     eventType: 'error',
     tokenCount: 42,
   });
   const eventDoc = await ctx.db.get('events', eventId);
   if (eventDoc) {
     await eventsByParent.insert(ctx, eventDoc);
   }
   ```

5. **Keep aggregate reads tightly bounded** so reactive queries and mutations depend on
   as few B-tree nodes as possible:

   ```typescript
   // WIDE: Depends on every key inside the namespace
   const allCount = await eventsByParent.count(ctx, { namespace: entityId });

   // BOUNDED: Only depends on the ['error', ...] range
   const errorCount = await eventsByParent.count(ctx, {
     namespace: entityId,
     bounds: { prefix: ['error'] },
   });
   ```

6. **Keep `rootLazy: true` (the default):** `Aggregate` initializes trees with
   `rootLazy: true` so concurrent writes shard across child nodes instead of contending
   on the root node. Only set `rootLazy: false` (via `clear`) for read-heavy, low-write
   workloads; use `makeRootLazy` if you need to revert an eager root.

**Workflow idempotency (`@convex-dev/workflow` / `@convex-dev/workpool`):**

- Step actions can be retried automatically even after succeeding if recording the step
  result hits a transient error.
- Make every step action idempotent: check for an existing result before performing
  external side effects, and write results to the database inside the step rather than
  returning large payloads.

**Self-hosted OCC retry configuration:**

```bash
export UDF_EXECUTOR_OCC_MAX_RETRIES=8            # default: 4
export UDF_EXECUTOR_OCC_INITIAL_BACKOFF_MS=20    # default: 10
export UDF_EXECUTOR_OCC_MAX_BACKOFF_MS=5000      # default: 2000
```

**Sources:** [Convex Aggregate Component](https://github.com/get-convex/aggregate),
[@convex-dev/workpool](https://www.npmjs.com/package/@convex-dev/workpool)

### Pitfall 6: Storage and Bandwidth Overages

**Symptom:** Unexpected overage bills from unbounded data retention, redundant indexes,
or large reactive query payloads.

**Workarounds:**

1. **Implement a scheduled archival policy:**

   ```typescript
   import { v } from 'convex/values';
   import { internal } from './_generated/api';
   import { internalAction } from './_generated/server';

   export const archiveOldRuns = internalAction({
     args: {},
     returns: v.object({ archived: v.number() }),
     handler: async (ctx) => {
       const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
       const oldRecords = await ctx.runQuery(internal.records.getCompleted, {
         beforeDate: cutoff,
       });

       for (const record of oldRecords) {
         await exportRecordToS3(record);
         await ctx.runMutation(internal.records.remove, {
           recordId: record._id,
         });
       }
       return { archived: oldRecords.length };
     },
   });
   ```

2. **Prune unused indexes** (each index consumes database storage quota).

3. **Monitor usage proactively** via dashboard metrics and configure alerts at 75–80% of
   included storage/bandwidth quotas.

### Pitfall 7: Pagination Loops in Queries and Mutations (and Infinite-Loop Bugs)

**Symptom:** Pagination loops hang until timeout, fail in `convex-test`, or run forever
even inside an action.

**Root causes:**

1. **Queries and mutations have a 1-second JS execution timeout** and should never loop
   over `.paginate()`.
2. **`continueCursor` is ALWAYS a non-null `string`**, even on the final page when
   `isDone === true`. Looping `while (cursor !== null)` is a **guaranteed infinite
   loop**!

```typescript
// BROKEN: Pagination loop in a query AND guaranteed infinite loop (`continueCursor` is never null!)
export const countAllTurnsBroken = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let total = 0;
    let cursor: string | null = null;
    do {
      const page = await ctx.db
        .query('conversationTurns')
        .paginate({ cursor, numItems: 100 });
      total += page.page.length;
      cursor = page.continueCursor;
    } while (cursor !== null); // INFINITE LOOP: continueCursor is always a string!
    return total;
  },
});
```

**Workarounds:**

1. **Use `.take(limit)` for bounded queries (or `@convex-dev/aggregate` for exact
   counts):**

   ```typescript
   export const countTurns = query({
     args: { conversationId: v.id('conversations') },
     returns: v.number(),
     handler: async (ctx, args) => {
       const turns = await ctx.db
         .query('conversationTurns')
         .withIndex('by_conversation', (q) =>
           q.eq('conversationId', args.conversationId),
         )
         .take(1000);
       return turns.length;
     },
   });
   ```

2. **Paginate from an action, terminating on `isDone`:**

   ```typescript
   // CORRECT: Action loops until `isDone` is true
   export const processAllTurns = internalAction({
     args: {},
     returns: v.object({ totalProcessed: v.number() }),
     handler: async (ctx) => {
       let cursor: string | null = null;
       let isDone = false;
       let totalProcessed = 0;

       while (!isDone) {
         const result = await ctx.runMutation(internal.turns.processTurnsBatch, {
           cursor,
           numItems: 100,
         });
         totalProcessed += result.processed;
         cursor = result.continueCursor;
         isDone = result.isDone;
       }

       return { totalProcessed };
     },
   });

   // Mutation processes one page and returns both `continueCursor` and `isDone`
   export const processTurnsBatch = internalMutation({
     args: {
       cursor: v.union(v.string(), v.null()),
       numItems: v.number(),
     },
     returns: v.object({
       processed: v.number(),
       continueCursor: v.string(),
       isDone: v.boolean(),
     }),
     handler: async (ctx, args) => {
       const page = await ctx.db
         .query('conversationTurns')
         .paginate({ cursor: args.cursor, numItems: args.numItems });

       // Process page.page here
       return {
         processed: page.page.length,
         continueCursor: page.continueCursor,
         isDone: page.isDone,
       };
     },
   });
   ```

3. **Action-based migration validation (terminating on `isDone`):**

   ```typescript
   export const validateMigration = internalAction({
     args: {},
     returns: v.object({ totalValidated: v.number() }),
     handler: async (ctx) => {
       let cursor: string | null = null;
       let isDone = false;
       let totalValidated = 0;

       while (!isDone) {
         const batch = await ctx.runQuery(internal.migrations.validateBatch, {
           cursor,
           numItems: 500,
         });
         totalValidated += batch.count;
         cursor = batch.continueCursor;
         isDone = batch.isDone;
       }

       return { totalValidated };
     },
   });
   ```

**Common mistakes:**

1. **Declaring `cursor` as `const`:** Prevents advancing to the next page.
2. **Checking `cursor !== null` instead of `!isDone`:** `.paginate()` always returns a
   `string` for `continueCursor`, even when `isDone === true`; checking
   `cursor !== null` loops forever until the action times out.
3. **Running pagination loops inside queries or mutations:** Always paginate across
   batches in an action (or reschedule self-chaining mutations for work exceeding action
   timeouts).

**Sources:** [Convex Actions](https://docs.convex.dev/functions/actions),
[Convex Pagination](https://docs.convex.dev/database/pagination)

### Pitfall 8: Bucket Timestamp Keys to Avoid Monotonic Writes

**Symptom:** High write contention when aggregate sort keys lead with raw
`_creationTime` or another monotonically increasing value.

**Root cause:** Monotonically increasing leading keys direct all concurrent inserts into
the rightmost B-tree leaf node, causing OCC conflicts.

**Workaround:** Bucket timestamps (e.g., to the nearest minute or hour) or lead with a
higher-cardinality partition key:

```typescript
import { DirectAggregate } from '@convex-dev/aggregate';
import { components } from './_generated/api';
import { Id } from './_generated/dataModel';

const eventsByBucket = new DirectAggregate<{
  Namespace: Id<'entities'>;
  Key: [number, string];
  Id: Id<'events'>;
}>(components.aggregate, { name: 'eventsByBucket' });

// BAD: Raw timestamp as leading key concentrates concurrent writes in one leaf node
await eventsByBucket.insert(ctx, {
  namespace: entityId,
  key: [event._creationTime, event.type],
  id: event._id,
  sumValue: event.tokenCount,
});

// GOOD: Bucket timestamp to the nearest minute (or configure in TableAggregate.sortKey)
const bucketedTime = Math.floor(event._creationTime / 60_000) * 60_000;
await eventsByBucket.insert(ctx, {
  namespace: entityId,
  key: [bucketedTime, event.type],
  id: event._id,
  sumValue: event.tokenCount,
});
```

**Source:** [Convex Aggregate Component](https://github.com/get-convex/aggregate)

### Pitfall 9: Dangling Promises in Actions

**Symptom:** `"1 unawaited operation"` warnings in Convex logs, or intermittent errors
leaking into subsequent action invocations when Node.js environments are reused.

**Root cause:** Fire-and-forget patterns (`void fn()`, `fn().catch(...)`) leave promises
unresolved when the action returns.

```typescript
// BAD: Fire-and-forget promises are unawaited when the action returns
export const processDataUnsafe = internalAction({
  args: { jobId: v.string() },
  returns: v.string(),
  handler: async (_ctx, args) => {
    void logger.trackEvent({ event: 'started', jobId: args.jobId }); // Dangling!
    const result = await doWork(args.jobId);
    logger.trackEvent({ event: 'completed', result }).catch((err) => {
      console.error('Logging failed:', err);
    }); // Still dangling!
    return result;
  },
});
```

**Workaround:** Always `await` every promise before returning.
Only catch-and-continue for explicitly **best-effort, non-critical telemetry** (never
swallow core business or persistence failures; see `error-handling-rules`):

```typescript
// CORRECT: All promises awaited; best-effort telemetry explicitly isolated
export const processData = internalAction({
  args: { jobId: v.string() },
  returns: v.string(),
  handler: async (_ctx, args) => {
    try {
      // Best-effort non-critical telemetry: failure must not abort the job
      await logger.trackEvent({ event: 'started', jobId: args.jobId });
    } catch (err) {
      console.warn('Best-effort telemetry failed:', err);
    }

    const result = await doWork(args.jobId);

    try {
      // Best-effort non-critical telemetry
      await logger.trackEvent({ event: 'completed', jobId: args.jobId });
    } catch (err) {
      console.warn('Best-effort telemetry failed:', err);
    }

    return result;
  },
});
```

**Patterns to avoid:**

| Pattern | Issue | Fix |
| --- | --- | --- |
| `void asyncFn()` | Promise not awaited | `await asyncFn()` |
| `asyncFn().catch(...)` | Returned promise is still unawaited | `await asyncFn()` inside `try`/`catch` |
| `setTimeout(() => asyncFn(), 0)` | Escapes action scope | `await ctx.scheduler.runAfter(0, internal.module.fn, args)` |
| Returning before awaiting | Orphaned promise | `await` all async work before returning |

**Source:** [Convex Actions Documentation](https://docs.convex.dev/functions/actions)

### Pitfall 10: Nested Same-Runtime Action Calls

**Symptom:** Actions calling other actions via `ctx.runAction()` in the same runtime
waste idle resources and can hit unexpected intermediate timeouts before the outer
action’s timeout.

**Root cause:** Each `ctx.runAction()` spawns an extra function invocation with its own
memory and CPU billing while the parent sits idle waiting.

```typescript
// BAD: Nested action call inside the same Node.js runtime
'use node';

import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction } from './_generated/server';

export const parentActionUnsafe = internalAction({
  args: { payload: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    return await ctx.runAction(internal.jobs.childAction, {
      payload: args.payload,
    });
  },
});
```

**Workaround:** Extract shared logic into a plain TypeScript helper function:

```typescript
// CORRECT: Plain TypeScript helper shared by both actions
'use node';

import { v } from 'convex/values';
import { internalAction } from './_generated/server';

async function processDataHelper(payload: string): Promise<string> {
  return await processData(payload);
}

export const parentAction = internalAction({
  args: { payload: v.string() },
  returns: v.string(),
  handler: async (_ctx, args) => {
    return await processDataHelper(args.payload);
  },
});

export const childAction = internalAction({
  args: { payload: v.string() },
  returns: v.string(),
  handler: async (_ctx, args) => {
    return await processDataHelper(args.payload);
  },
});
```

**When `ctx.runAction()` is appropriate:**

| Scenario | Appropriate? | Reason |
| --- | --- | --- |
| V8 action calling Node.js action | Yes | Cross-runtime boundary |
| Node.js action calling V8 action | Yes | Cross-runtime boundary |
| Calling a Convex Component action | Yes | Component boundary |
| Workflow `step.runAction()` | Yes | Durable workflow orchestration (ensure targets are leaf actions) |
| Node.js action calling Node.js action | No | Same runtime—call a plain TypeScript helper |
| V8 action calling V8 action | No | Same runtime—call a plain TypeScript helper |

**Sources:** [Convex Actions](https://docs.convex.dev/functions/actions),
[Convex Best Practices](https://docs.convex.dev/understanding/best-practices/)

* * *

## Best Practices Checklist

### Query Design

1. **Never use `.collect()` on unbounded tables**—use `.take(n)`, `.paginate()`, or
   `limit + 1` for “N+” indicators.
2. **Use composite indexes** instead of `.withIndex(...).filter(...)`.
3. **Keep scanned documents small (< 10 KB)**—store large blobs in detail tables or file
   storage.
4. **Always use 2-argument `ctx.db.*` signatures** (`ctx.db.get('table', id)`, etc.; see
   `convex-rules`).

### Aggregation and Counting

5. **Use `@convex-dev/aggregate` (`TableAggregate` / `DirectAggregate`)** for counts and
   sums over large datasets, partitioned with `namespace`.
6. **Bound all aggregate reads** using `bounds: { prefix: [...] }` or
   `bounds: { lower, upper }` to minimize reactivity and OCC conflicts.
7. **Bucket timestamp keys** rather than leading with raw monotonic `_creationTime`.

### Concurrency and Actions

8. **Consolidate related writes into single atomic mutations** and batch inserts rather
   than looping `ctx.runMutation`.
9. **Terminate pagination loops on `isDone`** (never `cursor !== null`), and run
   pagination loops only in actions or self-rescheduling mutations.
10. **Await every promise in actions**—never leave `void fn()` or `.catch()` dangling.
11. **Keep scheduled fan-out bounded** (<= 1,000 calls, <= 4 MiB/call, <= 16 MiB total
    args per mutation).
12. **Never nest same-runtime `ctx.runAction()` calls**—extract plain TypeScript
    helpers.

### Storage, Security, and Code Quality

13. **Monitor storage, database I/O, and egress** and archive historical data before
    approaching quotas.
14. **Remove unused indexes** (indexes consume database storage).
15. **Include `args` and `returns` validators** on every Convex function and separate
    public (`query`/`mutation`/`action`) from private (`internal*`) APIs.

* * *

## Quick Reference Tables

### Limit Quick Reference (December 2026)

*Verify current values against
[Convex Production Limits](https://docs.convex.dev/production/state/limits).
For custom limits on Business/Enterprise plans, contact support@convex.dev.*

| Category | Limit Type | Value | Notes |
| --- | --- | --- | --- |
| **Transaction Read** | Maximum data read | 16 MiB | All scanned bytes |
|  | Maximum documents scanned | 32,000 | Per query/mutation |
|  | Maximum index ranges (`db.get`/`db.query`) | 4,096 | Per transaction |
| **Transaction Write** | Maximum data written | 16 MiB | Per mutation |
|  | Maximum documents written | 16,000 | Per mutation |
| **Document & Value** | Maximum document size | 1 MiB | 1,048,576 bytes |
|  | Maximum fields per object/document | 1,024 | Hard limit |
|  | Maximum nesting depth | 16 (document) / 64 (value) | Table doc vs. args/returns |
|  | Maximum array elements | 8,192 | Stored arrays & query returns |
|  | Maximum field name length | 64 (top-level) / 1,024 (nested) | Top-level & identifiers vs. nested |
| **Execution Time** | Query / Mutation JS timeout | 1 second | Hard limit |
|  | Convex Runtime (V8) action | 30 minutes | Default runtime |
|  | Node.js Runtime action | 25 minutes | Some callers time out after 5 minutes |
|  | File-storage upload URL | 2 minutes | Upload POST |
| **HTTP Actions** | Request body size | No general size cap | 20 MiB for `multipart/form-data` |
|  | Response body size | 100 MiB | Streaming supported |
|  | Concurrent I/O operations | 1,000 | Per action |
| **Action Memory** | Convex Runtime (V8) | 64 MiB | Per invocation |
|  | Node.js Runtime | 512 MiB (or 2,048 MiB) | `node.defaultMemoryMb` in `convex.json` |
| **Payloads & Code** | Deployment bundle size | 230 MB | Combined bundle |
|  | Arguments / Return values | 16 MiB (5 MiB Node.js args) | Per function call |
| **Scheduled Functions** | Max scheduled per mutation | 1,000 | Per mutation |
|  | Max arg size per call / per mutation | 4 MiB / 16 MiB | Hard limit |
|  | Max outstanding scheduled | 1,000,000 | Per deployment |
| **Logging** | Log lines per execution | 256 per query or mutation, 1,024 per action | Excess lines are dropped |
| **Concurrency** | Queries (`S16`/`S256`/`D1024`/`D2048`) | 16 / 256 / 1,024 / 2,048 | By deployment class |
|  | Mutations (`S16`/`S256`/`D1024`/`D2048`) | 16 / 256 / 512 / 1,024 | By deployment class |
|  | V8 & HTTP Actions (`S16`–`D2048`) | 64 / 512 / 1,024 / 2,048 | By deployment class |
|  | Node.js Actions (`S16`–`D2048`) | 64 / 256 / 1,024 / 2,048 | By deployment class |
| **Indexes & Schema** | Database indexes per table | 32 | Up to 16 fields per index |
|  | Full-text / Vector indexes per table | 4 / 4 | Up to 16 filters each |
|  | Full-text / Vector results per query | 1,024 / 256 | Vector max 4,096 dimensions |
|  | Tables / User modules | 10,000 / 4,096 | Per deployment |
| **Environment Vars** | Max count / total size | 512 / 512 KiB | Per deployment |
|  | Max name / value size | 256 chars / 8 KiB | Per variable |

### Common Error Messages and Solutions

| Error Message / Symptom | Likely Cause | Solution |
| --- | --- | --- |
| `"transaction exceeded resource limits"` | Read limit (16 MiB) or scan limit (32,000 docs) exceeded | Replace `.collect()` with `.take()` or `.paginate()`; split large fields into detail tables |
| `"document too large"` | Document exceeds 1 MiB | Move large blobs to detail tables or Convex file storage |
| `"JavaScript execution ran out of memory (maximum memory usage: 64 MB)"` | Action exceeded Convex Runtime 64 MiB limit | Move to `"use node";` (512 MiB default, up to 2,048 MiB via `convex.json`) |
| Action timeout | 5-minute caller deadline or execution limit (30 min V8, 25 min Node.js) | Check the action’s outcome before retrying side effects. Checkpoint and reschedule large jobs. |
| Logs truncated silently | Exceeded the function’s log budget | Log periodic milestones and return summaries |
| High OCC retry rates | Write contention on shared documents | Consolidate/batch writes, namespace aggregates, bucket timestamps |
| Slow query performance | Unindexed scan or post-index `.filter()` | Add composite index matching query predicates |
| `"1 unawaited operation"` warning | Dangling promises from `void fn()` or `.catch()` | `await` every promise before returning |

### Decision Matrix: When to Use Each Pattern

| Use Case | Recommended Pattern | Alternative |
| --- | --- | --- |
| **Count/sum over < 100 records** | Direct query with bounded `.take()` / `.collect()` | N/A |
| **Count/sum over 100–1,000 records** | `.take(limit + 1)` with “N+” display | `@convex-dev/aggregate` |
| **Count/sum over > 1,000 records** | `@convex-dev/aggregate` (`TableAggregate`) | Write-time counters (low write contention only) |
| **List 10–100 records** | `.take(n)` | `.paginate()` for multi-page UIs |
| **List unbounded records** | `.paginate(paginationOpts)` | Never `.collect()` |
| **Large text/binary fields (> 10–50 KB)** | Separate detail table or file storage | Compression if stored in file storage |
| **High-frequency counters** | `@convex-dev/aggregate` with namespaces | Sharded counter documents |
| **Long-running job (< 30 min V8 / < 25 min Node)** | Action with milestone logging | Scheduled batch mutations |
| **Long-running job (> action timeout)** | Checkpointed resumable action / scheduled chain | Sampling for audits |
| **Historical data retention** | Export to external object storage (S3, R2) & delete | Dedicated deployment class |

### Recommended Limit Values for Common Scenarios

Always verify that `returned_count <= 8,192` (array limit) **and**
`scanned_count × avg_doc_size < 16 MiB` (transaction read limit):

| Scenario | Recommended Limit | Rationale |
| --- | --- | --- |
| **Bounded list/event returns** | <= 8,000 items | Stays under the 8,192 returned-array element limit with headroom |
| **Small-document scan (<= 1 KB/doc)** | <= 10,000 scanned | Stays safely below 16 MiB read and 32,000-doc scan caps (aggregate or paginate if returning to client) |
| **Large-blob collections (10–900 KB/item)** | Store blobs in detail table or file storage; keep listing docs < 2 KB and `.take(1000)` | Never scan hundreds of large documents in one transaction (e.g., 1,000 × 900 KB = 900 MB, far above 16 MiB) |
| **Dashboard tab counts** | 50–100 with `limit + 1` | Fast reactive queries with clear “100+” UI labels |
| **Truncated preview fields** | ~500 characters | Keeps summary documents small for listing queries |
| **Single document blob ceiling** | <= 900 KB max (detail table only) | Leaves headroom under 1 MiB doc cap; fetch by ID one at a time, never in list scans |
| **Relational child lists** | <= 8,000 returned (or `.paginate()`) | Respects the 8,192 array return cap; paginate for larger collections |
| **Large assets / HTML / transcripts** | Convex file storage (optionally compressed) | Avoids document size and transaction read caps entirely |

### When to Use File Storage vs. Document Fields

| Content Size | Strategy | Implementation |
| --- | --- | --- |
| **< 1 KB** | Store in document field | Direct field storage |
| **1–10 KB** | Store in document field | Acceptable if table is not scanned in large batches |
| **10–50 KB** | Separate detail table or file storage | Fetch on demand by ID; omit from listing tables |
| **50–900 KB** | Detail table (single-doc fetch) or file storage | Never include in multi-row scans |
| **> 900 KB** | Convex file storage | Mandatory above 1 MiB document limit; compress large text/HTML if appropriate |

* * *

## References

- [Convex Production Limits](https://docs.convex.dev/production/state/limits)
- [Convex Pricing](https://www.convex.dev/pricing)
- [Convex Best Practices](https://docs.convex.dev/understanding/best-practices)
- [Convex Runtimes](https://docs.convex.dev/functions/runtimes)
- [Indexes and Query Performance](https://docs.convex.dev/database/reading-data/indexes)
- [Pagination Guide](https://docs.convex.dev/database/pagination)
- [Full Text Search](https://docs.convex.dev/search/text-search)
- [Vector Search](https://docs.convex.dev/search/vector-search)
- [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)
- [Environment Variables](https://docs.convex.dev/production/environment-variables)
- [Queries that Scale](https://stack.convex.dev/queries-that-scale)
- [Convex Aggregate Component](https://github.com/get-convex/aggregate)
- [Convex Helpers](https://github.com/get-convex/convex-helpers)

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
