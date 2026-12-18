import { expect } from '@playwright/test';
import PageManager from '@/system/utils/PageManager';
import { ACSTestHelper } from './ACSTestHelper';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { TRANSFER_SUBMITTED_SUFFIX } from './workflow.config';
import {
  WORKFLOW_JOURNAL_CONFIGS,
  transferTargetConfigFor,
  type WorkflowJournalConfig,
} from '@/system/fixtures/journal-config/workflow-submission-config';
import { JOURNAL_TITLES } from '@/system/fixtures/config/journal-titles';
import { SECTION_SELECTION } from '@/system/fixtures/section-testdata/manuscript-info';
import { getAutomatedTimestamp } from '@/system/utils/helper';
import { logger } from '@/system/utils/logger.instance';

const LOG_LABEL = '[workflow-transfer-submit]';

// The Manuscript Type field, and the label it renders once a type is chosen.
const TYPE_FIELD = 'fieldset#manuscript_type .multiselect-wrapper';
const TYPE_SELECTED_LABEL = '.multiselect-single-label';
// Any section below Manuscript Type — present only once the form body mounts.
const FORM_BODY_SECTION = 'fieldset#file_upload';

/**
 * The journal code a transfer TARGET's form belongs to, by its title.
 *
 * This is the lookup that decides which journal's config the form is filled
 * against, and it is the TARGET's, never the source's — an ol -> jo draft opens
 * JO's form, so it needs JO's manuscript type (Article, not OL's Communication)
 * and JO's radio questions. Filling it against the source journal is the 2026-08-07
 * WORKFLOW_JOURNAL_CONFIGS drift bug in a new place: it surfaces as one
 * Review-Submission "Required" bounce-back per journal, one at a time.
 */
const TARGET_JOURNAL_CODE: Record<string, string> = {
  [JOURNAL_TITLES.ACS_JO]: 'jo',
  [JOURNAL_TITLES.ACS_AM]: 'am',
  [JOURNAL_TITLES.ACS_AO]: 'ao',
};

/** The target journal's config, or null when that journal has no entry. */
export function targetConfigFor(
  targetJournal: string,
): { code: string; config: WorkflowJournalConfig } | null {
  const code = TARGET_JOURNAL_CODE[targetJournal];
  if (!code) return null;
  const config = WORKFLOW_JOURNAL_CONFIGS[code];
  return config ? { code, config } : null;
}

/**
 * The title the transferred manuscript is submitted under — built FRESH, in the
 * same shape as submitWorkflowManuscript's:
 * `WF:transfer - ACS_<SOURCE SLOT> <MMDD-HHMM> - <target type> - Transfer test`.
 *
 * The obvious alternative — keep the manuscript's existing title for its lineage
 * and just swap the type segment — was tried first and is WRONG in two ways that
 * only a full chain run shows (measured 2026-11-16):
 *
 * 1. **The old title's `ACS_<CODE>` is not this journal's.** A transferred
 *    manuscript keeps its original token for ever, so when it lands in the target
 *    journal and that journal's slot transfers it onward the next night, the
 *    record is keyed `am` while the title still reads `ACS_SE`. The ingestion
 *    verify looks cards up by `ACS_<code>`, so it would never find it — or worse,
 *    match a different manuscript that does carry `ACS_AM`. This is systematic,
 *    not a one-off: `se -> ACS AM` every night means AM's slot keeps inheriting
 *    SE-titled manuscripts.
 * 2. **The old title is not unique.** The title survives the transfer, so the
 *    source card and the newly submitted one carry the SAME title and both sit in
 *    "Under Consideration" — a `hasText` lookup matches two cards and throws on
 *    strict mode. The suite's generated titles were never unique (2026-10-01);
 *    across a transfer they are actively duplicated.
 *
 * The TYPE segment is the target journal's, and that is not cosmetic either: the
 * verify derives the expected type from the title (submissionTypeFromTitle), so
 * an ol -> jo manuscript reading "- Communication" would be asserted as a
 * Communication while Scholar1 has it as JO's Article.
 *
 * Lineage is not lost — the source manuscript's id and its pre-transfer title are
 * both recorded in transferred.json and logged at submit time.
 */
export function transferredTitleFor(
  sourceJournal: string,
  targetType: string,
): string {
  return (
    `WF:transfer - ACS_${sourceJournal.toUpperCase()} ${getAutomatedTimestamp()}` +
    ` - ${targetType}${TRANSFER_SUBMITTED_SUFFIX}`
  );
}

/**
 * Submit the draft an accepted transfer left behind, on the form
 * startTransferredSubmission() has already opened.
 *
 * The draft arrives PRE-POPULATED from the source manuscript — manuscript file,
 * cover letter, title, abstract, authors and funders are all carried over
 * (verified live 2026-11-16 on an ol -> jo draft), so this neither re-uploads
 * files nor rebuilds the author list. What does NOT carry over is anything the
 * TARGET journal asks and the source did not: the manuscript type is unset, and
 * JO's Data Availability / CIF / Primary Research Data radios and the Conflict
 * of Interest question come through unanswered. Those are what Review Submission
 * bounces on, and they are exactly what this fills.
 */
export async function completeTransferredSubmission(
  pageManager: PageManager,
  sourceJournal: string,
  targetJournal: string,
): Promise<{ title: string } | null> {
  const target = targetConfigFor(targetJournal);
  if (!target) {
    logger.warn(
      `${LOG_LABEL} [${sourceJournal}] no workflow config for target journal ` +
        `"${targetJournal}" — cannot fill its form, skipping`,
    );
    return null;
  }

  // Which FORM this draft opens depends on the manuscript type it carried over
  // from the source, not on the target journal alone — so read the type off the
  // draft first and resolve the config for that type. Filling an "Additions and
  // Corrections" form against the journal's Article config hangs 150s on the
  // first field the research form has and this one does not.
  const manuscriptType = await resolveManuscriptType(pageManager, target.config);
  const config = transferTargetConfigFor(target.code, manuscriptType);
  if (!config) {
    logger.warn(
      `${LOG_LABEL} [${sourceJournal}] the transferred draft carries manuscript type ` +
        `"${manuscriptType}", which no config describes for target "${targetJournal}" ` +
        `(${target.code}) — skipping rather than filling a form we cannot describe. ` +
        'Add it to transferTargetConfigFor() once its form shape has been measured.',
    );
    return null;
  }

  const helper = new ACSTestHelper(pageManager);
  const { manuscriptManager } = pageManager;
  const page = pageManager.getPage();
  const manuscript = (manuscriptManager as any)[config.manuscriptKey];
  const { fileUpload, manuscriptInfo, detailsComments, termsAndConditions } =
    manuscript;

  // The rest of the form mounts only once a type is chosen, so wait for a
  // section from the body rather than assuming it is already there. Generous,
  // because this is a fresh render of the target journal's whole form.
  await page
    .locator(FORM_BODY_SECTION)
    .waitFor({ state: 'visible', timeout: TIMEOUTS.UPLOAD_COMPLETE });

  // ACS Omega opens with a required "Article Publishing Charges"
  // acknowledgement between Manuscript Type and File Upload.
  if (config.hasArticlePublishingCharges) {
    await manuscript.articlePublishingCharges.acknowledge();
  }

  // The files came with the transfer. Assert that rather than taking it on
  // trust: an empty draft would otherwise fail at Review Submission, three
  // steps later, pointing at whatever is asserted there instead of at the
  // missing file (the 2026-10-21 "Upload failed" lesson).
  await expect(
    fileUpload.getAttachedFileName('Manuscript File'),
    `${LOG_LABEL} [${sourceJournal}] the transferred draft carried no manuscript file`,
  ).toBeVisible();

  // The TARGET journal's sections are its own, so nothing carries across a
  // transfer: an se -> am manuscript arrives with AM's "Section Selection"
  // unanswered, and Review Submission bounces on "Please select an option"
  // (measured live 2026-11-16).
  if (config.hasSectionSelection) {
    await manuscriptInfo.selectSectionSelectionOption(
      config.sectionSelection ?? SECTION_SELECTION[0],
    );
  }

  if (config.hasCIF) {
    await helper.fillManuscriptInfoRadioForm({
      manuscriptInfo,
      hasCIFDataCollection: true,
    });
  }

  if (config.hasManuscriptInfoRadioForms) {
    await helper.fillManuscriptInfoRadioForm({
      manuscriptInfo,
      hasDataAvailability: true,
      hasCIFDataCollection: true,
      hasPrimaryResearchData: true,
    });
  }

  await helper.fillDetailsComments(
    detailsComments,
    config.detailsCommentsSet,
    config.fieldsToFill,
  );

  const previousTitle = await manuscriptInfo.getManuscriptTitleText();
  const title = transferredTitleFor(sourceJournal, config.manuscriptType);
  await manuscriptInfo.fillManuscriptTitle(title);

  await manuscript.clickReviewSubmission();
  await assertReachedReview(pageManager, sourceJournal);
  await helper.submitManuscript(manuscript, termsAndConditions);

  await expect(manuscript.completeSubmissionForm).toBeVisible({
    timeout: TIMEOUTS.SUBMISSION_COMPLETE,
  });

  logger.warn(
    `${LOG_LABEL} [${sourceJournal}] submitted into "${targetJournal}" as "${title}" ` +
      `(was "${previousTitle}")`,
  );
  return { title };
}

/**
 * The manuscript type this draft's form is for — read off the draft if it has
 * one, otherwise the target journal's own type, selected here.
 *
 * Both halves matter. A draft opened for the first time has NO type selected, so
 * the form is just the Manuscript Type fieldset and nothing else. A transferred
 * draft usually DOES have one: the source manuscript's type carries over
 * whenever the target journal offers it too (an ol -> jo "Additions and
 * Corrections" stays A&C; an ol -> jo "Communication" arrives unset, because JO
 * has no Communication). Once a type is set the whole form is mounted, which
 * means several `.multiselect-wrapper` elements are on the page and
 * ManuscriptType's page-wide locator goes strict-mode ambiguous ("resolved to 2
 * elements": the type and the special-issue dropdowns). So the selection is only
 * ever attempted while it is genuinely the only one there.
 *
 * What it returns is what decides the rest of the fill, so it must be the type
 * actually on the form and never an assumption about it.
 */
async function resolveManuscriptType(
  pageManager: PageManager,
  config: WorkflowJournalConfig,
): Promise<string> {
  const page = pageManager.getPage();
  // Scoped to the Manuscript Type fieldset, which is what makes this readable in
  // BOTH states — ManuscriptType's own locator is page-wide and matches the
  // special-issue dropdown too once the form body is up.
  const typeField = page.locator(TYPE_FIELD);

  // Wait for the field to RENDER before asking whether it holds a value. The
  // page may still be mid-ScholarOne-SSO-hop at this point (every first
  // navigation to a target journal bounces through manuscriptcentral.com), and
  // `isVisible()` does not wait — on a blank page it answers "no value", which
  // reads as "type unset" for a draft that has one. Cost one run on 2026-11-16.
  await typeField.waitFor({ state: 'visible', timeout: TIMEOUTS.UPLOAD_COMPLETE });

  const selected = typeField.locator(TYPE_SELECTED_LABEL);
  if (await selected.isVisible()) {
    const carriedOver = ((await selected.textContent()) ?? '').trim();
    logger.warn(
      `${LOG_LABEL} manuscript type carried over as "${carriedOver}" — leaving it`,
    );
    return carriedOver;
  }

  // Only reached while the type is genuinely unset, which is also the only time
  // the page-wide locator inside selectManuscriptType() is unambiguous: with no
  // type chosen, the form body has not mounted and this is the sole dropdown.
  await pageManager.manuscriptManager.manuscriptType.selectManuscriptType(
    config.manuscriptType,
  );
  return config.manuscriptType;
}

/**
 * Fail at Review Submission, naming what the form refused.
 *
 * Review Submission stays on the form when a required field is unanswered, so
 * the run carries on and dies at whatever the next step touches — in practice
 * the Terms & Conditions checkboxes, three frames away, reported as a missing
 * locator. The form has already said what is wrong; it just says it in a
 * validation message nobody reads. This surfaces those messages instead.
 *
 * Only VISIBLE ones count: every validation message in this app is pre-rendered
 * hidden, so reading text alone reports problems on a perfectly good form.
 */
async function assertReachedReview(
  pageManager: PageManager,
  sourceJournal: string,
): Promise<void> {
  const page = pageManager.getPage();
  // By ROLE, and that is the whole trick: the Terms inputs are in the DOM on the
  // form page too, so waiting for one to be attached proves nothing. They only
  // enter the accessibility tree once the review step actually renders — which
  // is also exactly what TermsAndConditions.checkAll() waits for, so this guard
  // fails in the same place it would, but with the reason attached.
  const termsCheckbox = page
    .locator('fieldset#terms_and_conditions')
    .getByRole('checkbox')
    .first();

  if (
    await termsCheckbox
      .waitFor({ state: 'attached', timeout: TIMEOUTS.SECTION_VISIBILITY })
      .then(() => true)
      .catch(() => false)
  ) {
    return;
  }

  // Each message with the section it sits in: "Required" on its own names
  // nothing, and these forms raise it from several sections at once.
  const blocking = await page.evaluate(() => {
    const visible = (element: Element) =>
      (element as HTMLElement).offsetParent !== null;
    return Array.from(document.querySelectorAll('li.validation__entry'))
      .filter(visible)
      .map((entry) => {
        const section = entry.closest('fieldset[id]')?.id ?? 'unknown section';
        return `${section}: "${entry.textContent?.trim() ?? ''}"`;
      });
  });

  throw new Error(
    `${LOG_LABEL} [${sourceJournal}] Review Submission did not advance — the form ` +
      `is still blocking on: ${
        blocking.length
          ? blocking.join(', ')
          : '(no visible validation message — check the page state)'
      }`,
  );
}
