import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { readBoundedRegularFileBytes, writeRegularFileAtomically } from './bounded-file.js';

export const DOC_CACHE_SOURCE_SUFFIX = '.tbd-source';

function sourceRecordPath(docPath: string): string {
  return join(dirname(docPath), `.${digest(basename(docPath))}${DOC_CACHE_SOURCE_SUFFIX}`);
}

function digest(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

/** Remove the source record when pruning its cached document. */
export async function removeDocSourceRecord(docPath: string): Promise<void> {
  await rm(sourceRecordPath(docPath), { force: true });
}

/** Record the source and content of a document fetched during refresh. */
export async function verifyDocSource(
  docPath: string,
  source: string,
  content: string,
): Promise<void> {
  if ((await readDocSourceRecord(docPath, content)) === source) {
    return;
  }
  await writeRegularFileAtomically(
    sourceRecordPath(docPath),
    JSON.stringify({ source, digest: digest(content) }),
  );
}

/** Undefined means no source record. Null means a record cannot verify these bytes. */
export async function readDocSourceRecord(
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
