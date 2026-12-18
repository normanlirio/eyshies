import { createStepRecordStore } from './workflow.step-record';

/**
 * What `workflow-resubmissions` actually resubmitted THIS RUN.
 *
 * Read by `workflow-resubmission-ingestion` to skip the journals that had
 * nothing to resubmit — resubmission is downstream of reject, which skips any
 * journal `workflow-setup` found no `rejectMscId` for. See
 * workflow.step-record.ts for why this file exists rather than an entry in
 * msc-ids.json, and why EMPTY and ABSENT must stay distinguishable.
 *
 * The recorded `mscId` is the PRE-resubmission id, and it is a presence marker,
 * not a lookup key: submitting a resubmission moves the manuscript back to
 * "Under Consideration" with a NEW id, which is exactly why the verify matches
 * on the title suffix instead.
 */
export interface ResubmittedRecord {
  mscId: string;
  title: string;
  account: string;
}

const store = createStepRecordStore<ResubmittedRecord>(
  'resubmitted.json',
  '[workflow-resubmissions]',
);

export const RESUBMITTED_PATH = store.path;
export const readResubmitted = store.read;
export const recordResubmitted = store.record;
export const initResubmitted = store.init;
