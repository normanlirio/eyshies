import { RadioFormQuestion } from '../types/types';

export const SPECIAL_ISSUE_SELECTION_OPTIONS = [
  'From Silos to Interconnected Systems: Tackling Complex Environmental Problems Holistically VSI',
  'Nobel Symposium 2025: The Future of Chemical Safety and Sustainable Materials Chemistry VSI',
  'Safe and Just Earth System Boundaries for Novel Entities VSI',
  'Advancing a Circular Economy VSI',
  '60th Anniversary of Environmental Science and Technology VSI',
  'Skeletal Editing, Molecular Metamorphosis, and Structural Reprogramming in Organic Synthesis VSI',
  'The 2025 Los Angeles Fires VSI',
  'Functional Aerogels VSI',
  'Singapore: Excellence in Chemistry VSI',
  'XXXII International Conference on Polyphenols (ICP2025) VSI',
  'CRISPR in Sensing VSI',
  'The 2025 Los Angeles Fires VSI',
];

// The specific special-issue the EA submission and API-mocking specs select.
// Named so those specs share one value instead of each retyping the literal.
export const EA_SPECIAL_ISSUE_TITLE = 'The 2025 Los Angeles Fires VSI';

export const SECTION_SELECTION = [
  'Biogeochemical Cycling',
  'Bioremediation and Biotechnology',
  'Data Science',
  'Ecotoxicology and Public Health',
  'Energy and Climate',
  'Occurrence, Fate, and Transport of Aquatic and Terrestrial Contaminants',
  'Occurrence, Fate, and Transport of Contaminants in Indoor Air and Atmosphere',
  'Physico-Chemical Treatment and Resource Recovery',
  'Sustainable Systems',
  'Applications of Polymer, Composite, and Coating Materials',
  'Agricultural and Environmental Chemistry',
  'Chemistry and Biology of Aroma and Taste',
];

export const COMMUNICATION_MANUSCRIPT_INFO: RadioFormQuestion[] = [
  {
    parentField: 'Data Availability Statement',
    options: [
      'Now - the statement is included in the manuscript',
      'Later - the statement will be provided during the revision process',
    ],
  },
  {
    parentField: 'CIF Data Collection',
    options: ['Yes', 'No'],
  },
  {
    parentField: 'Primary Research Data',
    options: [
      'I will share using ACS Chemistry Databank.',
      'I will share using an alternative data repository.',
      'I prefer not to share.',
    ],
  },
  {
    parentField: 'Cover Art Submission',
    options: [
      'Yes, I am interested in purchasing a supplementary journal cover. If my artwork is selected, I acknowledge that a charge will apply.',
      'No, I am not interested in purchasing a supplementary journal cover, but I am uploading artwork for consideration for the front cover of the journal.',
      'No, I am not interested in the front or a supplementary journal cover.',
    ],
  },
];

export const MANUSCRIPT_INFORMATION = {
  title: 'Organocatalytic Synthesis of Cyclopentanes',
  authors: [
    {
      first_name: 'Jordan',
      last_name: 'Smith',
      affiliations: [
        {
          institution: 'Department of Chemistry, Stanford University',
          city: 'Stanford',
          state: 'CA',
          country: 'USA',
        },
      ],
      corresponding_author: false,
      email: 'jordan.smith@chronoshubio.edu',
    },
    {
      first_name: 'Alex',
      last_name: 'Rivera',
      affiliations: [
        {
          institution: 'Department of Chemistry, Stanford University',
          city: 'Stanford',
          state: 'CA',
          country: 'USA',
        },
      ],
      corresponding_author: true,
      email: 'alex.rivera@stanford.edu',
    },
  ],
  funding: [
    {
      funder_name: 'International Development Research Centre',
      acronym: 'IDRC',
      grant_number: 'IDRC-108765',
    },
    {
      funder_name: 'World Health Organization',
      acronym: 'WHO',
      grant_number: 'WHO-2023-SCI-045',
    },
    {
      funder_name:
        'United Nations Educational, Scientific and Cultural Organization',
      acronym: 'UNESCO',
      grant_number: 'UNESCO-RSP-2022-117',
    },
  ],
  corresponding_author: {
    name: 'Alex Rivera',
    email: 'alex.rivera@stanford.edu',
  },
};
