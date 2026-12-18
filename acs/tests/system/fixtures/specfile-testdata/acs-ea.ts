import {
  AUTHORS,
  CORRESPONDING_AUTHOR,
  SUBMITTING_AGENT,
} from '../config/authors';
import { ManuscriptTypeEnum } from '../types/enums';
import { FundingInfo } from '../types/types';

export const ACS_EA_CONFIG = {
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
    type: 'otherFiles',
    button: 'Add Other Files',
    document: 'coverletter.docx',
  },
];

export const MANUSCRIPT_KEYWORDS = {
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
  journal: 'EA',
};

export const FUNDING_INFO: FundingInfo[] = [
  {
    funder: 'Department of Energy',
    grantId: 'DOE-2345678',
    typeAheadItem:
      'Advanced Research Projects Agency-Energy, Department of Energy (ARPA-E)',
  },
  {
    funder: 'Environmental Protection Agency (EPA)',
    grantId: 'EPA-321235',
    typeAheadItem: 'Environmental Protection Agency (EPA)',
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
