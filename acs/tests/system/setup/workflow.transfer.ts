import { expect } from '@playwright/test';
import { test } from '@/system/fixtures/workflow.fixture';
import { Scholar1Manager } from '@/system/utils/Scholar1Manager';
import { logger } from '@/system/utils/logger.instance';
import { workflowCredentials, workflowJournals } from '@system/helpers/workflow.data';
import {
  describeAccount,
  persistCandidates,
  resolveLiveCandidates,
} from '@system/helpers/workflow.candidates';
import { JOURNAL_TITLES } from '@/system/fixtures/config/journal-titles';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { LOCKS } from '@/system/constants/test-locks';

const LOG_LABEL = '[workflow-transfer]';

// Immediate Transfer setup — mirrors workflow.revision.ts, swapping only the final
// decision. What genuinely differs per journal is what Scholar1 shows once the
// transfer row is picked:
//   ol -> a panel of "offer the author these journals" CHECKBOXES, left as
//         pre-ticked (acs-ao + acs-jo); the author picks on their dashboard.
//   am -> a single "Transfer to:" DROPDOWN that must be set to one target.
//   es -> the same CHECKBOX panel as ol, but the offer is set explicitly:
//         Scholar1 pre-ticks acs-ao, and we want acs-jo instead.
// Add a journal here only once its own shape is confirmed and wired below.
// `ea` is deliberately NOT here — ACS ES&T Air is out of scope for transfer by
// team decision (2026-11-17), not because its shape is unwired. Leave it out of
// TRANSFER_TARGETS and TRANSFER_ACCEPT_TARGETS too; those three lists have to
// agree or a journal gets transferred with nobody to accept it.
const ALL_TRANSFER_JOURNALS: (keyof typeof workflowJournals)[] = ['ol', 'am', 'es', 'ja', 'se', 'jo', 'jf'];

// Run a subset with TRANSFER_JOURNALS (comma-separated), e.g.
//   TRANSFER_JOURNALS=am npm run test:workflow-transfer
// Unset runs every wired journal. Mirrors the SKIP_S1_* env flags the
// unsubmit/reject setups use, and keeps this a single test driving one Scholar1
// session (Scholar1 only allows one editor logged in at a time).
const journals = (() => {
  const requested = (process.env.TRANSFER_JOURNALS ?? '')
    .split(',')
    .map((code) => code.trim().toLowerCase())
    .filter(Boolean);

  if (!requested.length) return ALL_TRANSFER_JOURNALS;

  // Fail loudly on a typo or an unwired journal — silently running nothing would
  // look like a pass.
  const unwired = requested.filter(
    (code) => !ALL_TRANSFER_JOURNALS.includes(code as keyof typeof workflowJournals),
  );
  if (unwired.length) {
    throw new Error(
      `TRANSFER_JOURNALS="${process.env.TRANSFER_JOURNALS}": no transfer step wired for "${unwired.join(', ')}". ` +
        `Wired journals: ${ALL_TRANSFER_JOURNALS.join(', ')}.`,
    );
  }

  return ALL_TRANSFER_JOURNALS.filter((code) => requested.includes(code));
})();

// OL: the journals Scholar1 pre-ticks in the transfer panel — left ticked on
// purpose, so the author picks the target from the offer on their dashboard.
// The journals a manuscript can be transferred TO. Scholar1 writes each one two
// different ways — the checkbox panel as "<name> - <code>", the dropdown as
// "<code> - <name>" — so name each journal ONCE here and derive both spellings.
// Names come from JOURNAL_TITLES where the suite already has them; ACS Omega is
// local because it is a transfer destination only, never a journal we submit to.
const TRANSFER_DESTINATIONS = {
  ao: { code: 'acs-ao', name: JOURNAL_TITLES.ACS_AO },
  jo: { code: 'acs-jo', name: JOURNAL_TITLES.ACS_JO },
  am: { code: 'acs-am', name: JOURNAL_TITLES.ACS_AM },
} as const;

type TransferDestination = (typeof TRANSFER_DESTINATIONS)[keyof typeof TRANSFER_DESTINATIONS];

/** Label beside a checkbox in the transfer panel, e.g. "ACS Omega - acs-ao". */
const checkboxLabel = ({ code, name }: TransferDestination) => `${name} - ${code}`;

/** Option text in the "Transfer to:" dropdown, e.g. "acs-ao - ACS Omega". */
const dropdownLabel = ({ code, name }: TransferDestination) => `${code} - ${name}`;

// ol: the journals Scholar1 pre-ticks. We leave them ticked (see
// MSCDetails.verifyTransferJournalsOffered) — the author picks the real target on
// their dashboard, which is far more stable than driving Scholar1's checkboxes.
const TRANSFER_JOURNAL_OFFERS: Partial<
  Record<keyof typeof workflowJournals, readonly string[]>
> = {
  ol: [checkboxLabel(TRANSFER_DESTINATIONS.ao), checkboxLabel(TRANSFER_DESTINATIONS.jo)],
};

// The single target chosen from the "Transfer to:" dropdown. It differs per
// journal because each journal offers a different set — se isn't offered acs-jo
// at all, so it transfers to acs-am.
const TRANSFER_TARGETS: Partial<Record<keyof typeof workflowJournals, string>> = {
  am: dropdownLabel(TRANSFER_DESTINATIONS.jo),
  se: dropdownLabel(TRANSFER_DESTINATIONS.am),
  jo: dropdownLabel(TRANSFER_DESTINATIONS.ao),
  jf: dropdownLabel(TRANSFER_DESTINATIONS.ao),
  // No `ea` entry on purpose — see ALL_TRANSFER_JOURNALS above.
};

// The exact offer to leave ticked in the checkbox panel, applied strictly:
// es has acs-ao pre-ticked (it gets unticked), ja pre-ticks nothing at all.
// Either way setTransferJournals asserts the final offer, so the check still means
// something even when there was nothing to untick.
const TRANSFER_SELECTIONS: Partial<
  Record<keyof typeof workflowJournals, readonly string[]>
> = {
  es: [checkboxLabel(TRANSFER_DESTINATIONS.jo)],
  ja: [checkboxLabel(TRANSFER_DESTINATIONS.jo)],
};

type TransferFn = (s1: Scholar1Manager) => Promise<void>;

// How a journal reaches its decision table differs, mirroring how that journal's
// own reject/revision steps do it.
type PrepareFn = (s1: Scholar1Manager) => Promise<void>;

// ol/am: a recommendation must be submitted before the decision table unlocks.
// Complete Checklist already present means that was done on an earlier attempt and
// "Make Recommendation" is gone — go straight to the table.
const withRecommendation: PrepareFn = async (s1) => {
  if (await s1.mscDetails.isCompleteChecklistPresent()) {
    await s1.mscDetails.clickManuscriptInformation();
  } else {
    await s1.mscDetails.makeAndSubmitImmediateRejectOL();
  }
};

// es: the decision table is already on the page once the manuscript is open — its
// reject (stepEICRejectAndResubmit) and revision steps take no pre-step either.
const noPreparation: PrepareFn = async () => {};

// se: same idea as withRecommendation, but through the SE-specific helper its
// reject/revision steps use — it tolerates a manuscript whose recommendation is
// already done by opening Manuscript Information instead.
const withSERecommendation: PrepareFn = async (s1) => {
  await s1.mscDetails.makeAndSubmitImmediateRejectSE();
};

// jf: assign an Executive Editor first when the checklist isn't there yet, then
// open Manuscript Information. Mirrors stepJFImmediateRejectAndResubmit verbatim,
// doubled calls included — see its FIXME(workflow-jf): those look unintended, but
// changing JF's Scholar1 interaction needs a live JF run to confirm.
const withJFExecutiveEditor: PrepareFn = async (s1) => {
  if (!(await s1.mscDetails.isCompleteChecklistPresent())) {
    await s1.mscDetails.clickAssignExecutiveEditor();
    await s1.mscDetails.selectAndAssignExecutiveEditor();
    await s1.mscDetails.selectAndAssignExecutiveEditor();
    await s1.mscDetails.clickManuscriptInformation();
  }
  await s1.mscDetails.clickManuscriptInformation();
};

// ja: the decision lives in the EIC Immediate Decision panel, same as its
// reject/revision steps — open that panel instead of the decision table.
const openEICPanel: PrepareFn = async (s1) => {
  await s1.mscDetails.clickEICImmediateDecision();
};

// Where the transfer row is picked from, once the journal's panel is open.
type PickFn = (s1: Scholar1Manager) => Promise<boolean>;

const pickFromDecisionTable: PickFn = (s1) => s1.mscDetails.clickImmediateTransfer();
const pickFromEICPanel: PickFn = (s1) => s1.mscDetails.clickImmediateTransferEIC();

async function openTransferDecision(
  s1: Scholar1Manager,
  prepare: PrepareFn,
  pick: PickFn = pickFromDecisionTable,
): Promise<void> {
  await prepare(s1);

  const picked = await pick(s1);
  expect(
    picked,
    '"Immediate Transfer after Editorial Review" row not found in the decision table',
  ).toBe(true);
}

const transferSteps: Partial<Record<keyof typeof workflowJournals, TransferFn>> = {
  ol: async (s1) => {
    await openTransferDecision(s1, withRecommendation);
    await s1.mscDetails.verifyTransferJournalsOffered(TRANSFER_JOURNAL_OFFERS.ol!);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  am: async (s1) => {
    await openTransferDecision(s1, withRecommendation);
    await s1.mscDetails.selectTransferTarget(TRANSFER_TARGETS.am!);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  es: async (s1) => {
    await openTransferDecision(s1, noPreparation);
    await s1.mscDetails.setTransferJournals(TRANSFER_SELECTIONS.es!);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  jo: async (s1) => {
    await openTransferDecision(s1, noPreparation);
    await s1.mscDetails.selectTransferTarget(TRANSFER_TARGETS.jo!);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  jf: async (s1) => {
    await openTransferDecision(s1, withJFExecutiveEditor);
    await s1.mscDetails.selectTransferTarget(TRANSFER_TARGETS.jf!);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  se: async (s1) => {
    await openTransferDecision(s1, withSERecommendation);
    await s1.mscDetails.selectTransferTarget(TRANSFER_TARGETS.se!);
    await s1.mscDetails.checkOtherReason();
    await s1.mscDetails.clickCommitDecision();
  },
  ja: async (s1) => {
    await openTransferDecision(s1, openEICPanel, pickFromEICPanel);
    await s1.mscDetails.setTransferJournals(TRANSFER_SELECTIONS.ja!);
    await s1.mscDetails.checkOtherReason();
    // JA commits through the EIC panel, like its reject/revision steps.
    await s1.mscDetails.clickCommitDecisionEIC();
  },
};

test('immediate transfer after editorial review', { lock: LOCKS.SCHOLAR1_EDITOR }, async ({ pageManager, browser, baseURL }) => {
  test.setTimeout(TIMEOUTS.WORKFLOW_REJECT);
  // Scan live, then record what we resolved so the downstream dashboard verify checks
  // the manuscript this job actually processed — see workflow.candidates.ts.
  const candidates = await resolveLiveCandidates(browser, baseURL!, journals, 'transfer', LOG_LABEL);
  persistCandidates(candidates, 'transfer');

  // pageManager.scholar1, not a bare `new Scholar1Manager()`, so the
  // _scholar1Lifecycle fixture captures video + a failure screenshot.
  const s1 = pageManager.scholar1;

  // Scholar1 allows a single editor login at a time — sign in ONCE and drive every
  // journal through the same session.
  await s1.open({ loadStoredAuth: false });
  try {
    await s1.login.signIn(workflowCredentials.email, workflowCredentials.password);

    for (const [index, journal] of journals.entries()) {
      const label = `[${index + 1}/${journals.length}] [${journal}]`;
      const mscId = candidates[journal]?.mscId;
      if (!mscId) {
        logger.warn(`${LOG_LABEL} ${label} no manuscript under consideration, skipping`);
        continue;
      }

      // Back to journal selection — works from the post-login landing, a committed
      // detail page, or a prior skip.
      await s1.dashboard.goHome();
      logger.warn(
        `${LOG_LABEL} ${label} processing mscId=${mscId} ` +
          `(owned by ${describeAccount(candidates[journal].account)})`,
      );
      await s1.dashboard.selectJournal(workflowJournals[journal]);
      await s1.adminDashboard.searchManuscript(mscId);
      await s1.searchResults.viewDetails();

      // A Playwright retry re-runs this whole loop and can re-resolve a manuscript
      // this attempt already transferred, which has no decision entry point left.
      if (await s1.mscDetails.hasCommittedDecision()) {
        logger.warn(`${LOG_LABEL} ${label} already decisioned — skipping`);
        continue;
      }

      await transferSteps[journal]!(s1);

      await s1.mscDetails.verifyTransferCommitted();
      logger.warn(`${LOG_LABEL} ${label} transfer committed`);
    }
  } finally {
    await s1.close();
  }
});
