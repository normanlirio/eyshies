import * as fs from 'fs';
import * as path from 'path';
import { logger } from '@/system/utils/logger.instance';

/**
 * A record of what a workflow setup step ACTUALLY did this run, per journal.
 *
 * WHY THESE FILES EXIST
 * ---------------------
 * An ingestion verify tests one journal at a time, but only the journals the
 * setup step acted on have anything to verify — and these steps legitimately
 * act on nothing when an earlier step in the chain skipped that journal. Without
 * a record of what happened, a seeding gap is reported as test failures: run
 * 43364188969 (2026-11-13) resubmitted 2 of 8 and the verify failed the other 6.
 * The cross-job rule in acs/CLAUDE.md is that when a step skips, its downstream
 * verify must skip on the SAME condition; this is that condition, recorded as
 * fact rather than inferred.
 *
 * WHY NOT msc-ids.json
 * --------------------
 * These steps run CONCURRENTLY with other jobs that are downloading the
 * `msc-ids` artifact, so re-uploading it with `overwrite: true` would race them
 * — the hazard called out in acs-workflows.yml above `workflow-transfer`. A
 * separate artifact that only one verify consumes has no such coupling.
 *
 * EMPTY IS NOT ABSENT, AND THAT IS THE WHOLE POINT
 * ------------------------------------------------
 * `init()` writes `{}` rather than deleting the file. A reader must treat EMPTY
 * as "the step ran and did nothing, so skip everything" and ABSENT as "I cannot
 * tell, so verify everything and say so loudly". If a step that did nothing left
 * no file behind, those two would be the same thing and the degenerate case — an
 * empty queue on both accounts, which a second chain run in one morning produces
 * — would fail every journal instead of skipping them.
 */
export interface StepRecordStore<T> {
  /** Absolute path of the backing file. */
  path: string;
  /** Everything recorded this run, or `null` when the file is not there. */
  read(): Record<string, T> | null;
  /** Record one journal, merging into whatever is already there. */
  record(journal: string, value: T): void;
  /** Start the record EMPTY, so a run only ever reports its own work. */
  init(): void;
}

export function createStepRecordStore<T>(
  fileName: string,
  logLabel: string,
): StepRecordStore<T> {
  const filePath = path.resolve(__dirname, '../fixtures/data', fileName);

  const read = (): Record<string, T> | null => {
    if (!fs.existsSync(filePath)) return null;

    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (error) {
      // A corrupt file must not be read as "nothing happened" — that would skip
      // every journal and leave the job vacuously green. Treat it as absent,
      // which falls back to verifying everything.
      logger.warn(`${logLabel} could not read ${filePath}:`, error);
      return null;
    }
  };

  const write = (all: Record<string, T>): void => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(all, null, 2));
  };

  return {
    path: filePath,
    read,
    // Written after EACH journal rather than once at the end, so a run that
    // dies part-way still records the journals it did finish.
    record: (journal, value) => write({ ...(read() ?? {}), [journal]: value }),
    // Also stops a local re-run inheriting the previous run's journals.
    init: () => write({}),
  };
}
