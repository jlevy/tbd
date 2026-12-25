---
title: General Coding Rules
description: Rules for constants, magic numbers, cryptographic hash checks, and general coding practices
author: Joshua Levy (github.com/jlevy) with LLM assistance
category: general
---
# General Coding Rules

## Constants and Magic Numbers

- NEVER hardcode domain magic numbers (limits, thresholds, timeouts, retry counts,
  buffer sizes) directly in code.
  Always use descriptive named constants.
  Trivial structural literals whose meaning is obvious in context (such as `0`, `1`, or
  `-1` for loop bounds, counts, or indices) do not need named constants.

- All numeric constants must have clear, descriptive names and docstrings explaining
  their purpose.

- Constants should be defined in appropriate settings files (e.g., `settings.ts`) for
  easy maintenance. Do not restate a constant’s value in a comment; see
  `general-comment-rules`.

  ```typescript
  // BAD: Hardcoded numbers
  const tradeCount = Math.min(trades.length, 50);

  // GOOD: Named constants with documentation
  /**
   * Execution statistics counting limits for dialog tab display.
   * These control the "X+" display thresholds and query performance.
   */
  export const EXECUTION_STATS_LIMITS = {
    /** Maximum trades to count before displaying a truncated "X+" cap */
    maxTradeCount: 50,
    /** Maximum conversation turns to count before displaying a truncated "X+" cap */
    maxConversationTurnCount: 100,
  } as const;

  // Usage:
  const tradeCount = Math.min(trades.length, EXECUTION_STATS_LIMITS.maxTradeCount);
  ```

## Cryptographic Hash Checks

Cryptographic hashes (SHA-256 and similar) verify data across a trust boundary.
A common agent antipattern is hash checking as process ceremony: real costs in code,
complexity, and failure modes, no benefit.
NEVER add a hash check “for good luck”; if you cannot name the failure or tampering it
catches, remove it.

- **The test**: A comparison adds assurance only if the two hashes are computed
  independently, with the data outside your control in between (another party, an
  untrusted channel, long-lived storage).
  When one trusted process computes both sides moments apart, the check can only catch
  bugs in the check itself.

- **Appropriate**:

  - Verifying untrusted external data against a fixed, known, trusted value, such as a
    downloaded artifact against a checksum pinned in your repo (see
    `supply-chain-hardening`).

  - A content-addressed store that must resist adversarial collisions (use an unkeyed
    collision-resistant cryptographic hash such as SHA-256 or BLAKE3), or a hash table
    exposed to untrusted keys that must resist hash-flooding DoS (use a keyed hash such
    as SipHash; an internal hash table over trusted keys needs only a fast
    non-cryptographic hash).

  - Integrity manifests for many files persisted long-term, when external verification
    is genuinely needed later.

- **Ceremony**:

  - Hashing both sides of your own save-then-read-back round trip: the comparison
    verifies nothing. To prevent readers from observing a partial or truncated write,
    publish files atomically (write to a temp file in the same directory, then rename).
    When crash durability is required, flush file data and the parent directory with
    `fsync` (or platform equivalent) around the rename—see `filesystem-rules`. Silent
    storage media bit-rot is a separate concern handled by checksummed filesystems or
    long-term integrity manifests, not same-process read-back hashes.

  - Content-hashing a reference to an external resource, such as a file in a GitHub
    repository, when an exact release or Git revision is the clearer, maintainable pin.

  - A digest that is only ever recorded: with no comparison to give it meaning, it costs
    a hash line at every writer, a `sha256` slot in every schema and a valid digest in
    every fixture, and it invites a same-process comparison later.
    Do not add a digest slot without naming the reader that will refuse on it.

- **Identity before bytes**: When contents must be compared, compare identity (paths,
  roles, counts) first, and bytes only across a boundary the process does not control.
  A byte change under identical identity is usually a harness or log rewrite, not a
  defect: a fan-in record rewritten on a retry makes a publication gate refuse a correct
  run.

<!-- This document follows common-doc-guidelines.md.
See github.com/jlevy/practical-prose and review guidelines before editing.
-->
