import {
  AUTHORS,
  CORRESPONDING_AUTHOR,
  SUBMITTING_AGENT,
} from '../config/authors';
import { ManuscriptTypeEnum } from '../types/enums';
import { FundingInfo, ManuscriptKeywords } from '../types/types';

export const ACS_ES_CONFIG = {
  [ManuscriptTypeEnum.ADDITIONS_AND_CORRECTIONS]: {
    sections: [
      {
        fileUpload: ['Manuscript File', 'Cover Letter', 'Other Files'],
        manuscriptInfo: ['Manuscript Title'],
        authorInfo: {
          correspondingAuthor: {
            email: CORRESPONDING_AUTHOR.info.email,
            firstName: CORRESPONDING_AUTHOR.info.firstName,
            lastName: CORRESPONDING_AUTHOR.info.lastName,
          },
          authors: [
            {
              email: AUTHORS[0].info.email,
              firstName: AUTHORS[0].info.firstName,
              lastName: AUTHORS[0].info.lastName,
            },
          ],
          submittingAgent: {
            email: SUBMITTING_AGENT.info.email,
            firstName: SUBMITTING_AGENT.info.firstName,
            lastName: SUBMITTING_AGENT.info.lastName,
          },
        },
        fundingInfo: ['Funder', 'Grand ID'],
        detailsAndComments: [
          'Open Access Mandates',
          'Previous Submission to This Journal',
        ],
      },
    ],
  },
  [ManuscriptTypeEnum.ARTICLE]: {
    sections: [
      /* ... */
    ],
  },
  // ... add other types as needed
} as const;

export const FILEUPLOAD_BUTTONS = [
  {
    type: 'manuscriptFile',
    button: 'Add Manuscript File',
    document: 'manuscript.docx',
  },
  {
    type: 'coverLetter',
    button: 'Add Cover Letter',
    document: 'coverletter.docx',
  },
  {
    // A REVISION or RESUBMISSION form renders this instead of Cover Letter —
    // also required. It sits in its own "View and respond to decision letter"
    // section, above File Upload. See ACSTestHelper.performFileUploads.
    //
    // Was labelled "Add Response to Decision" until the platform renamed it
    // between 2026-11-06 and 2026-11-09 (CI run 42560751929).
    type: 'responseToReviewers',
    button: 'Add Response to Reviewers',
    document: 'coverletter.docx',
    // A FRESH submission form does not render this one. Anything asking "which
    // upload fields should be on screen" must filter it out — see
    // FRESH_FORM_UPLOAD_BUTTONS.
    revisionOnly: true,
  },
  {
    type: 'otherFiles',
    button: 'Add Other Files',
    document: 'coverletter.docx',
  },
];

/**
 * The upload fields a FRESH submission form renders — every entry above except
 * the revision/resubmission-only one.
 *
 * `FILEUPLOAD_BUTTONS` is two things at once: a LOOKUP keyed on `type` (what
 * ACSTestHelper and the regression specs use, where an extra entry is
 * harmless) and, read whole, the list of fields expected on screen. Adding the
 * revision-only "Add Response to Reviewers" entry on 2026-11-09 was right for
 * the first use and silently broke the second — `fileupload.spec.ts` asserts
 * every listed button is visible, and a fresh form has no such field. Derive
 * the on-screen list here so the next entry cannot repeat it.
 */
export const FRESH_FORM_UPLOAD_BUTTONS = FILEUPLOAD_BUTTONS.filter(
  (field) => !field.revisionOnly,
);

export const MANUSCRIPT_KEYWORDS: ManuscriptKeywords = {
  title: 'Organocatalytic Synthesis of Cyclopentanes',
  author: 'Jordan Smith',
  authorEmail: 'jordan@stu.dc.ph',
  correspondingAuthor: 'Alex Rivera',
  correspondingAuthorEmail: 'alex@stu.dc.ph',
  fundingInfo: [
    {
      funder: 'National Science Foundation',
      grantId: 'CHE-2345678',
      typeAheadItem:
        'Center for Hierarchical Manufacturing, National Science Foundation',
    },
    {
      funder: 'National Institutes of Health',
      grantId: 'NIH-321235',
      typeAheadItem: 'National Institutes of Health (NIH)',
    },
  ],
};

export const FUNDING_INFO: FundingInfo[] = [
  {
    funder:
      'Center for Hierarchical Manufacturing, National Science Foundation',
    grantId: 'CHE-2345678',
    typeAheadItem:
      'Center for Hierarchical Manufacturing, National Science Foundation',
  },
  {
    funder: 'National Institutes of Health (NIH)',
    grantId: 'NIH-321235',
    typeAheadItem: 'National Institutes of Health (NIH)',
  },
];

export const MSC_AUTHORS = [
  {
    email: MANUSCRIPT_KEYWORDS.authorEmail,
    firstName: MANUSCRIPT_KEYWORDS.author.split(' ')[0],
    lastName: MANUSCRIPT_KEYWORDS.author.split(' ')[1],
    fullName: MANUSCRIPT_KEYWORDS.author,
    isCorresponding: false,
    isSubmitting: false,
  },
  {
    email: MANUSCRIPT_KEYWORDS.correspondingAuthorEmail,
    firstName: MANUSCRIPT_KEYWORDS.correspondingAuthor.split(' ')[0],
    lastName: MANUSCRIPT_KEYWORDS.correspondingAuthor.split(' ')[1],
    fullName: MANUSCRIPT_KEYWORDS.correspondingAuthor,
    isCorresponding: true,
    isSubmitting: true,
  },
];

export const MSC_FUNDING_INFO = [
  {
    funder: 'National Science Foundation',
    grant_id: 'CHE-2345678',
  },
  {
    funder: 'National Institutes of Health',
    grant_id: 'NIH-321235',
  },
  {
    funder: 'International Development Research Centre (IDRC)',
    grant_id: 'IDRC-108765',
  },
  {
    funder: 'World Health Organization (WHO)',
    grant_id: 'WHO-2023-SCI-045',
  },
  {
    funder:
      'United Nations Educational, Scientific and Cultural Organization (UNESCO)',
    grant_id: 'UNESCO-RSP-2022-117',
  },
];
