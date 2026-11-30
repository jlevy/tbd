import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { readBoundedRegularFileBytes, writeRegularFileAtomically } from './bounded-file.js';

export const DOC_CACHE_SOURCE_SUFFIX = '.tbd-source';

function sourceRecordPath(docPath: string): string {
  return join(dirname(docPath), `.${digest(basename(docPath))}${DOC_CACHE_SOURCE_SUFFIX}`);
}

function digest(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** A retained copy has unknown provenance until a refresh verifies its bytes. */
export async function markRetainedDocSource(docPath: string): Promise<void> {
  await writeRegularFileAtomically(sourceRecordPath(docPath), '{}');
}

/** Update provenance for a document that was previously retained. */
export async function verifyRetainedDocSource(
  docPath: string,
  source: string,
  content: string,
): Promise<void> {
  const path = sourceRecordPath(docPath);
  try {
    await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw error;
  }
  await writeRegularFileAtomically(path, JSON.stringify({ source, digest: digest(content) }));
}

/** Undefined means no retention record. Null means a record cannot verify these bytes. */
export async function readRetainedDocSource(
  docPath: string,
  content: string,
): Promise<string | null | undefined> {
  try {
    const bytes = await readBoundedRegularFileBytes(sourceRecordPath(docPath), 64 * 1024);
    const record = JSON.parse(Buffer.from(bytes).toString('utf8')) as {
      source?: unknown;
      digest?: unknown;
    };
    return typeof record?.source === 'string' && record.digest === digest(content)
      ? record.source
      : null;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : null;
  }
}
