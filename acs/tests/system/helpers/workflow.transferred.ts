import { createStepRecordStore } from './workflow.step-record';

/**
 * What `workflow-transfer-accept` actually accepted, started AND SUBMITTED this
 * run, keyed by SOURCE journal.
 *
 * Read by `workflow-transfer-ingestion` to skip the journals that had no
 * transfer to complete — see workflow.step-record.ts for why the file exists at
 * all and why EMPTY and ABSENT must stay distinguishable.
 *
 * `title` is the title the manuscript was SUBMITTED under, and it is the only
 * durable handle: the transfer creates a new publication record in the target
 * journal, so the source msc id does not carry over and the new one is not
 * assigned until Scholar1 registers the submission.
 */
export interface TransferredRecord {
  /** The source manuscript's id, before the transfer. A marker, not a key. */
  mscId: string;
  /** The title it was submitted under, carrying TRANSFER_SUBMITTED_SUFFIX. */
  title: string;
  /** The journal it was transferred INTO. */
  targetJournal: string;
  /** The draft's publication id (`data-qa-id`) in the target journal. */
  draftId: string;
  account: string;
}

const store = createStepRecordStore<TransferredRecord>(
  'transferred.json',
  '[workflow-transfer-accept]',
);

export const TRANSFERRED_PATH = store.path;
export const readTransferred = store.read;
export const recordTransferred = store.record;
export const initTransferred = store.init;
