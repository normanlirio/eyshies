import { ManuscriptTypeEnum } from '../types/enums';
import { ManuscriptTestConfig } from '../types/interfaces';
import { additionsCorrections, research } from './config-builder';

/**
 * ACS Omega (acs-ao). Not one of the eight workflow journals — it exists here
 * because it is a transfer TARGET: jo/jf/ea transfer into it, so completing one
 * of those transferred submissions means filling ACS Omega's form.
 *
 * Its four manuscript types were read off the live form on 2026-10-05.
 */
export const ACS_AO_MANUSCRIPT_TYPES: readonly ManuscriptTypeEnum[] = [
  ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS,
  ManuscriptTypeEnum.ARTICLE,
  ManuscriptTypeEnum.PERSPECTIVE,
  ManuscriptTypeEnum.REVIEW,
];

/**
 * ACS Omega's RESEARCH types carry `hasArticlePublishingCharges` — the journal
 * is fully open access, so their forms open with a required charges
 * acknowledgement that the hybrid journals' forms have no equivalent of.
 *
 * **Additions and Corrections does not.** This row claimed it did, inherited
 * from the 2026-10-05 mapping where only Article was verified live; measured on
 * 2026-11-27 the acs-ao A&C form has no `#article_publishing_charges` at all
 * (and no Open Access questions either — its one Details & Comments question is
 * "Previous Submission to This Journal").
 */
export const ACS_AO_MANUSCRIPT_CONFIGS: ManuscriptTestConfig[] = [
  additionsCorrections(),
  research(ManuscriptTypeEnum.ARTICLE, {
    hasArticlePublishingCharges: true,
  }),
  research(ManuscriptTypeEnum.PERSPECTIVE, {
    hasArticlePublishingCharges: true,
  }),
  research(ManuscriptTypeEnum.REVIEW, {
    hasArticlePublishingCharges: true,
  }),
];
