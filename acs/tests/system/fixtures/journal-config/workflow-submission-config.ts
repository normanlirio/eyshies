import { JOURNAL_PATHS } from './journal-configs';
import {
  DETAILS_COMMENTS_SET1,
  DETAILS_COMMENTS_SET2,
} from '../section-testdata/details-comments';
import { ManuscriptTypeEnum } from '../types/enums';
import type { ManuscriptTestConfig } from '../types/interfaces';
// Every journal's ARTICLE/COMMUNICATION fieldsToFill (identical across all 8) is
// the shared FULL_FIELDS constant; reuse it instead of a third local copy.
import {
  BASIC_FIELDS,
  FULL_FIELDS as MINIMAL_FIELDS,
} from './config-builder';

/**
 * ACS Omega's Details & Comments questions — Conflict of Interest and Previous
 * Submission, and nothing else (read off the live form 2026-11-16).
 *
 * It does NOT ask "Open Access Mandates" or "Open Access Publication Charge
 * Payment": the journal is fully open access, so those two hybrid-journal
 * questions are replaced by the Article Publishing Charges acknowledgement at
 * the top of the form. Filling it with the shared MINIMAL_FIELDS hangs the full
 * 150s on an "Open Access Mandates" radio that will never exist.
 */
const AO_FIELDS: ManuscriptTestConfig['fieldsToFill'] = {
  conflictOfInterest: true,
  natureOfCompetingInterest: true,
  previousSubmission: true,
  previousSubmissionDetails: true,
};

export const WORKFLOW_SLOTS = ['unsubmit', 'reject', 'revision', 'transfer'] as const;
export type WorkflowSlot = (typeof WORKFLOW_SLOTS)[number];

export const SLOT_MSC_KEY: Record<WorkflowSlot, string> = {
  unsubmit: 'mscId',
  reject: 'rejectMscId',
  revision: 'revisionMscId',
  transfer: 'transferMscId',
};

export interface WorkflowJournalConfig {
  journalPath: string;
  manuscriptKey: string;
  manuscriptType: ManuscriptTypeEnum;
  hasAbstract: boolean;
  hasSectionSelection: boolean;
  // The section list is shared across journals (SECTION_SELECTION) but each
  // journal only accepts its own subset — matches the sectionPattern each
  // <journal>-full-submission.spec.ts passes to initializeTestContext().
  sectionSelection?: string;
  // JA-only: "CIF Data Collection" is a required radio question on the
  // Article manuscript-info form — matches ja-config.ts's hasCIF flag.
  hasCIF?: boolean;
  // JO/OL-only: Data Availability Statement, CIF Data Collection, and Primary
  // Research Data radio questions — matches <journal>-config.ts's
  // hasManuscriptInfoRadioForms flag (see how jo/ol full-submission specs
  // fan it out to fillManuscriptInfoRadioForm's three options).
  hasManuscriptInfoRadioForms?: boolean;
  // ACS Omega-only: the required "Article Publishing Charges" acknowledgement,
  // which sits between Manuscript Type and File Upload — matches ao-config.ts's
  // hasArticlePublishingCharges flag. ACS Omega is not a workflow journal; it is
  // here as a transfer TARGET (jo/jf/ea transfer into it).
  hasArticlePublishingCharges?: boolean;
  // ACS Omega-only: this journal is a transfer DESTINATION, never one the
  // workflow chain drives. It has a config because a transferred submission has
  // to be filled against the TARGET journal's form, but it has no unsubmit /
  // reject / revision / transfer slot of its own — see WORKFLOW_JOURNAL_CODES.
  destinationOnly?: boolean;
  detailsCommentsSet: typeof DETAILS_COMMENTS_SET2;
  fieldsToFill: ManuscriptTestConfig['fieldsToFill'];
}

export const WORKFLOW_JOURNAL_CONFIGS: Record<string, WorkflowJournalConfig> = {
  // hasAbstract/hasSectionSelection mirror each journal's ARTICLE (or, for ol,
  // COMMUNICATION) manuscript-type config in its <journal>-config.ts — the
  // canonical source of which fields Scholar1 actually requires per type.
  am: {
    journalPath: JOURNAL_PATHS.ACS_AM,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: true,
    sectionSelection: 'Applications of Polymer, Composite, and Coating Materials',
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  ea: {
    journalPath: JOURNAL_PATHS.ACS_EA,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: false,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  es: {
    journalPath: JOURNAL_PATHS.ACS_ES,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: true,
    sectionSelection: 'Biogeochemical Cycling',
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  ja: {
    journalPath: JOURNAL_PATHS.ACS_JA,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: false,
    hasCIF: true,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  jf: {
    journalPath: JOURNAL_PATHS.ACS_JF,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: true,
    sectionSelection: 'Chemistry and Biology of Aroma and Taste',
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  jo: {
    journalPath: JOURNAL_PATHS.ACS_JO,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: false,
    hasManuscriptInfoRadioForms: true,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  ol: {
    journalPath: JOURNAL_PATHS.ACS_OL,
    manuscriptKey: 'communication',
    manuscriptType: ManuscriptTypeEnum.COMMUNICATION,
    hasAbstract: true,
    hasSectionSelection: false,
    hasManuscriptInfoRadioForms: true,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  se: {
    journalPath: JOURNAL_PATHS.ACS_SE,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: false,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: MINIMAL_FIELDS,
  },
  // ACS Omega is NOT one of the eight workflow journals — it is here only as a
  // transfer TARGET (jo/jf/ea transfer into it), so completing one of those
  // transferred submissions means filling ACS Omega's form, not the source
  // journal's. Mirrors research(ARTICLE, { hasArticlePublishingCharges: true })
  // in ao-config.ts: abstract, no section selection, no manuscript-info radios,
  // plus the required charges acknowledgement every ACS Omega type carries.
  ao: {
    journalPath: JOURNAL_PATHS.ACS_AO,
    manuscriptKey: 'article',
    manuscriptType: ManuscriptTypeEnum.ARTICLE,
    hasAbstract: true,
    hasSectionSelection: false,
    hasArticlePublishingCharges: true,
    destinationOnly: true,
    detailsCommentsSet: DETAILS_COMMENTS_SET2,
    fieldsToFill: AO_FIELDS,
  },
};

/**
 * ACS Omega's Additions and Corrections form asks ONE Details & Comments
 * question: "Previous Submission to This Journal".
 *
 * Not BASIC_FIELDS (which adds the two Open Access questions — ACS Omega is
 * fully open access, so it asks neither) and not AO_FIELDS (which adds
 * Conflict of Interest — only its research types ask that). Measured live
 * 2026-11-27 on acs-ao: the only `.radio-list__fieldset` on the form is
 * "Previous Submission to This Journal".
 */
const AO_ADDITIONS_AND_CORRECTIONS_FIELDS: ManuscriptTestConfig['fieldsToFill'] = {
  previousSubmission: true,
  previousSubmissionDetails: true,
};

/**
 * The config for a TRANSFER TARGET's form, by journal AND manuscript type.
 *
 * `WORKFLOW_JOURNAL_CONFIGS` describes exactly one type per journal — its
 * research type (Article, or Communication for ol). That is right for every
 * step that CREATES a manuscript, because it chooses the type. A transferred
 * draft does not: it arrives carrying the SOURCE manuscript's type, and keeps
 * it whenever the target journal also offers it. Fill an "Additions and
 * Corrections" form against the journal's Article config and every field the
 * research form has and this one does not hangs for the full 150s — which is
 * what took out 8 of 12 journals in CI run 45754858961 (2026-11-26).
 *
 * The A&C shape was measured live on all three targets, 2026-11-27: no
 * Article Publishing Charges, no Section Selection, no Data Availability /
 * CIF / Primary Research Data radios, and no Conflict of Interest on ANY of
 * them. So the A&C variant turns every one of those off rather than inheriting
 * the journal's research answer.
 *
 * Returns null for a type nothing has characterised — the caller must skip
 * that journal loudly rather than fill a form it cannot describe.
 */
export function transferTargetConfigFor(
  code: string,
  manuscriptType: string,
): WorkflowJournalConfig | null {
  const base = WORKFLOW_JOURNAL_CONFIGS[code];
  if (!base) return null;
  if (manuscriptType === base.manuscriptType) return base;

  if (manuscriptType === ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS) {
    return {
      ...base,
      manuscriptKey: 'additionsCorrections',
      manuscriptType: ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
      hasAbstract: false,
      hasSectionSelection: false,
      sectionSelection: undefined,
      hasCIF: false,
      hasManuscriptInfoRadioForms: false,
      hasArticlePublishingCharges: false,
      detailsCommentsSet: DETAILS_COMMENTS_SET1,
      fieldsToFill:
        code === 'ao' ? AO_ADDITIONS_AND_CORRECTIONS_FIELDS : BASIC_FIELDS,
    };
  }

  return null;
}

/**
 * The journals the workflow chain actually DRIVES — the eight, without ACS Omega.
 *
 * Use this, never `Object.keys(WORKFLOW_JOURNAL_CONFIGS)`, anywhere the question
 * is "which journals does this step run for". The map is a lookup table AND was
 * being read as a work-list, so adding `ao` to it on 2026-11-16 silently added
 * two seeding tests (`submit fresh reject/revision manuscript for ao`) and made
 * workflow-setup's completeness check demand an `ao` entry it can never have.
 * Exactly the "a map that doubles as a work-list" trap recorded in acs/CLAUDE.md
 * for TRANSFER_ACCEPT_TARGETS, one file over.
 */
export const WORKFLOW_JOURNAL_CODES = Object.keys(WORKFLOW_JOURNAL_CONFIGS).filter(
  (code) => !WORKFLOW_JOURNAL_CONFIGS[code].destinationOnly,
);
