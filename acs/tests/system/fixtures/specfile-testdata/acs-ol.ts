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
  journal: 'OL',
};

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

export const OL_TEST_DATA = {
  keywords: ['organic letters', 'synthesis', 'organic chemistry', 'catalysis'],
  abstract:
    'This manuscript presents a comprehensive study on advanced organic synthesis methodologies and their applications...',
  supportingInfo: 'Additional supporting information available at...',
};