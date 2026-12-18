export const TestData = {
  validUsers: {
    admin: {
      email: 'admin@example.com',
      password: 'AdminPass123!',
      role: 'admin',
    },
    user1: {
      email: 'user1@example.com',
      password: 'UserPass123!',
      role: 'user',
    },
    user2: {
      email: 'user2@example.com',
      password: 'UserPass123!',
      role: 'user',
    },
  },

  invalidUsers: {
    invalidEmail: {
      email: 'invalid-email',
      password: 'ValidPass123!',
    },
    emptyPassword: {
      email: 'user@example.com',
      password: '',
    },
    wrongPassword: {
      email: 'user@example.com',
      password: 'WrongPassword',
    },
  },

  searchQueries: {
    product: 'laptop',
    service: 'cloud hosting',
    invalidQuery: 'xyzabc123nonexistent',
  },

  apiEndpoints: {
    users: '/api/users',
    products: '/api/products',
    orders: '/api/orders',
  },
};

export const columnNames = [
  'Name',
  'Start date',
  'End date',
  'Type'
]

export const orderBy = [
  'ascending',
  'descending'
] as const

export const paginationScenarios = [
  {
    name: 'first page',
    mode: undefined,
    story: 'Validate Pages Forward',
    severity: 'critical',
    useRandomPage: false
  },
  {
    name: 'last page',
    mode: 'last-to-first',
    story: 'Validate Pages Backward',
    severity: 'normal',
    useRandomPage: false
  },
  {
    name: 'random generated page',
    mode: undefined,
    story: 'Validate Random Page',
    severity: 'normal',
    useRandomPage: true
  }
] as const

export const searches = [
  {
    searchText: "test",
    searchType: "No Result"
  },
  {
    searchText: "testtest",
    searchType: "With Result"
  }
] as const


export const Journal = {
  PAGE_TITLE: 'Journal Manager',
  PAGE_DESCRIPTION: 'Overview of registered journals and journal collections. Create, update, and maintain journals and collections here.',
  MANAGE_JOURNALS: 'Manage Journals',
  MANAGE_COLLECTIONS: 'Manage Collections',
  MAIN_TAB: 'Journals',
  ONE_JOURNAL_ONLY_ERROR: 'It is only possible to create one new journal at a time.',
  NEW_JOURNAL: 'New Journal',
  CLEAR_FILTERS: 'Clear Filters',
  APPLY_FILTERS: 'Apply Filters',
  NO_JOURNALS_MATCH: 'No journals match the search criteria',
  NO_COLLECTIONS_MATCH: 'No collections match the search criteria',
  READ_ONLY_TITLE: 'JM read-only validation (never saved)',
  REQUIRED_INFORMATION_FIELDS: ['Title', 'Open Access Status', 'ISSN', 'E-ISSN'],
  REQUIRED_PUBLISHING_OPTION_FIELDS: ['Version', 'Publishing Option Agreement', 'From Date'],
  REQUIRED_COLLECTION_FIELDS: ['Name'],
} as const;

export const agreementColumns = [
  {
    index: 1,
    name: 'Name'
  },
  {
    index: 2,
    name: 'Start Date'
  },
  {
    index: 3,
    name: 'End Date'
  },
  {
    index: 4,
    name: 'Type'
  },
]

export const applyAllInstitutionsText = 'The agreement will apply to all institutions in the selected country'
export const namingPattern = 'AutTest-'
export const editted = '(edited)'
export const capType = {
  cappedQuota: 'Capped Quota',
  cappedValue: 'Capped Value',
  unlimited: 'Unlimited'
}

import { envConfig } from '../config/environment.config'
export const dateFormat = envConfig.getConfig().dateFormat

// Per-env display-name overrides for form values. (Emptied after COL-1542 removed the non-
// corresponding "Applies To" author options — no override needed for "Corresponding Author".)
const ENV_VALUE_OVERRIDES: Record<string, Record<string, string>> = {}

const currentEnv = envConfig.getEnvironment()

export function resolveEnvValue(value: string): string {
  return ENV_VALUE_OVERRIDES[currentEnv]?.[value] ?? value
}

export const agreementStatus = {
  active: 'Active',
  expired: 'Expired',
  cancelled: 'Cancelled',
  upcoming: 'Upcoming',
  x: 'X',
  invalid: 'Invalid',
  expirestoday: 'Expires Today'
}
export const result = {
  created: 'created',
  updated: 'updated',
  error: 'error'
} as const

export const editStatus = {
  valid: 'valid',
  invalid: 'invalid',
  cancel: 'cancel'
} as const

export const articleStatus = {
  Submitted: 'Submitted',
  Accepted: 'Accepted',
  Published: 'Published',
  Inactive: 'Inactive'
}

export const sortBy = [
  'Newest first',
  'Oldest first',
  'Journal A-Z',
  'Journal Z-A'
]

export const searchTerms = [
  'Act',
  'Brain',
  'Bro',
  '0000',
  '109238091823'
]

export const invoiceStatus = {
  All: 'all invoices',
  AcceptedPending: 'Accepted pending invoice',
  InvoiceReceived: 'Invoice received',
  PaymentPending: 'Payment pending',
  PaymentCompleted: 'Payment completed',
  Cancelled: 'Cancelled',
} as const

export type InvoiceStatusKey = keyof typeof invoiceStatus

export const invoiceTabOrder: InvoiceStatusKey[] = [
  'All',
  'AcceptedPending',
  'InvoiceReceived',
  'PaymentPending',
  'PaymentCompleted',
  'Cancelled',
]

export const invoiceStatusFilterTabs: InvoiceStatusKey[] = [
  'AcceptedPending',
  'InvoiceReceived',
  'PaymentPending',
  'PaymentCompleted',
  'Cancelled',
]

export const searchableInvoiceColumns = [
  'Article Title',
  'Journal title',
  'Manuscript ID',
  'Invoice ID',
] as const

export const invoiceAction = {
  Create: 'Create invoice',
  Manage: 'Manage invoice',
  View: 'View invoice',
} as const

export type InvoiceActionLabel = (typeof invoiceAction)[keyof typeof invoiceAction]

export const expectedActionByStatus: Partial<Record<InvoiceStatusKey, InvoiceActionLabel | 'None'>> = {
  AcceptedPending: invoiceAction.Create,
  PaymentPending: invoiceAction.Manage,
  PaymentCompleted: invoiceAction.View,
  InvoiceReceived: invoiceAction.Manage,
  Cancelled: 'None',
}

export interface InvoiceActionNavigationTest {
  id: string
  action: InvoiceActionLabel
  sourceTab: InvoiceStatusKey
  invoiceIdMode: 'with-id' | 'without-id'
}

export const invoiceActionNavigationTests: ReadonlyArray<InvoiceActionNavigationTest> = [
  { id: 'IM-025', action: invoiceAction.Create, sourceTab: 'AcceptedPending',  invoiceIdMode: 'without-id' },
  { id: 'IM-026', action: invoiceAction.Manage, sourceTab: 'PaymentPending',   invoiceIdMode: 'with-id'    },
  { id: 'IM-027', action: invoiceAction.View,   sourceTab: 'PaymentCompleted', invoiceIdMode: 'with-id'    },
]

export function sourceTabForAction(action: InvoiceActionLabel): InvoiceStatusKey {
  const entry = invoiceActionNavigationTests.find((t) => t.action === action)
  if (!entry) {
    throw new Error(`No source tab mapped for action '${action}' — add it to invoiceActionNavigationTests`)
  }
  return entry.sourceTab
}

export interface InvoiceActionVisibilityTest {
  id: string
  statusKey: InvoiceStatusKey
}

export const invoiceActionVisibilityTests: ReadonlyArray<InvoiceActionVisibilityTest> = [
  { id: 'IM-028', statusKey: 'AcceptedPending'  },
  { id: 'IM-029', statusKey: 'PaymentPending'   },
  { id: 'IM-030', statusKey: 'PaymentCompleted' },
  { id: 'IM-031', statusKey: 'InvoiceReceived' },
  { id: 'IM-032', statusKey: 'Cancelled'        },
]

// ── Invoice Form (IM-036..IM-046) ───────────────────────────────────

export const expectedCurrencyOptions = ['USD', 'GBP', 'EUR', 'CHF'] as const
export const requiredCreateFormLabels = ['Currency', 'Account', 'Title'] as const
export const nonRequiredCreateFormLabels = ['Invoice ID', 'Invoice Ref ID', 'Invoice Due Date'] as const
export interface ManageInvoiceEditTest {
  id: string
  fieldLabel: string
  testValueFn: () => string
  compareMode: 'exact' | 'numeric'
}

export const manageInvoiceEditTests: ReadonlyArray<ManageInvoiceEditTest> = [
  { id: 'IM-043', fieldLabel: 'Invoice Ref ID',  testValueFn: () => `AUTOMATION_TEST_${Date.now()}`, compareMode: 'exact' },
  { id: 'IM-044', fieldLabel: 'Invoice Due Date', testValueFn: () => '06/06/2026', compareMode: 'exact' },
  { id: 'IM-045', fieldLabel: 'Exchange Rate',   testValueFn: () => '1.50', compareMode: 'numeric' },
  { id: 'IM-046', fieldLabel: 'Payment Charge',  testValueFn: () => '12.34', compareMode: 'numeric' },
]

export const invoiceListStatus = {
  // Tab labels on the new Invoice List (Vue) page. These are the PUBLISHER labels (Demo, Karger).
  // Institutions (e.g. Tampere) show 'Approval pending' for this first tab instead, and their first
  // tab also renders a Total panel — make AcceptedPending customer-type-aware (and revisit
  // assertNoTotalPanelOnAcceptedPending) if IL is ever run against institutions. The KEY stays
  // 'AcceptedPending' (referenced across the spec + POM); only the display label changed.
  AcceptedPending: 'Invoice pending',
  PaymentPending: 'Payment pending',
  PaymentCompleted: 'Payment completed',
  Cancelled: 'Cancelled',      // substring-matches the actual 'Invoice cancelled' tab
  Other: 'Other',
} as const

export type InvoiceListStatusKey = keyof typeof invoiceListStatus

// The card sub-status (invoice-card__status) is NOT returned by the API — the frontend derives it
// from statusId + viewerProfileType (+ an invoiceCreated fallback). Publishers and institutions show
// different text for the same statusId. This mirrors the IL dev's (Yuriy) exact rule; the API's
// statusLabel is a legacy field we deliberately ignore (the displayed copy was agreed with Marjorie
// & Romy, so it differs on purpose).
const CARD_SUBSTATUS_PUBLISHER: Record<number, string> = {
  6: 'Article accepted',   // Invoice pending
  4: 'Invoice created',    // Payment pending
  5: 'Payment completed',  // Payment completed
  12: 'Cancelled',         // Invoice cancelled
}
const CARD_SUBSTATUS_INSTITUTION: Record<number, string> = {
  6: 'Article accepted',
  8: 'Invoice created',    // Approval pending
  4: 'Payment request approved',
  5: 'Payment completed',
  12: 'Cancelled',
}
/** Expected card sub-status, mirroring the IL frontend's derivation. */
export function expectedCardSubStatus(statusId: number, viewerProfileType: string, invoiceCreated: string | null): string {
  const table = viewerProfileType === 'Publisher' ? CARD_SUBSTATUS_PUBLISHER : CARD_SUBSTATUS_INSTITUTION
  return table[statusId] ?? (invoiceCreated ? 'Invoice created' : 'Article created')
}

export const invoiceListTabOrder: InvoiceListStatusKey[] = [
  'AcceptedPending',
  'PaymentPending',
  'PaymentCompleted',
  'Cancelled',
]

export const invoiceTabToStatusId: Record<InvoiceListStatusKey, number> = {
  AcceptedPending: 6,
  PaymentPending: 4,
  PaymentCompleted: 5,
  Cancelled: 12,
  Other: 7,
}

export const invoiceListSortBy = ['Newest first', 'Oldest first'] as const
export type InvoiceListSort = (typeof invoiceListSortBy)[number]

export const invoiceListActionByTab: Record<InvoiceListStatusKey, string | null> = {
  AcceptedPending: 'Create invoice',
  PaymentPending: 'Manage invoice',
  PaymentCompleted: 'Manage invoice',
  Cancelled: null,
  Other: null,
}

export const invoiceSearchTerms = ['Blood', 'Karger', 'a', '0000'] as const

export const INVOICE_DASH_VALUES = new Set(['—', '–', '-', '', 'N/A', 'Not applicable'])

export const licenseTabs = {
  MyTaskList: { href: '#invoiceStatus0', label: 'My Task List' },
  AllArticles: { href: '#invoiceStatus1', label: 'All Articles' },
} as const

export type LicenseTabKey = keyof typeof licenseTabs

export const licenseTabOrder: LicenseTabKey[] = ['MyTaskList', 'AllArticles']

/** Columns whose cell values the Licence Management list can be searched by (LM-004..007). */
export const searchableLicenseColumns = ['Title', 'Journal title', 'Manuscript ID', 'Corresponding Author'] as const
export type SearchableLicenseColumn = (typeof searchableLicenseColumns)[number]

export const noArticleFound = "No articles found"

export const journals = "Journals"
export const submissionDate = "Submission date"
export const acceptanceDate = "Acceptance date"
export const publishedDate = "Published date"
export const agreementApplied = "Agreement Applied"
export const affiliatedOrganization = "Affiliated organization"

export const filterBy: Record<string, string[][]> = {
  Standalone: [
    [journals],
    [submissionDate],
    [acceptanceDate],
    [publishedDate],
    [agreementApplied],
    [affiliatedOrganization],
  ],
  Paired: [
    [journals, submissionDate],
    [journals, acceptanceDate],
    [journals, publishedDate],
    [journals, agreementApplied],
    [journals, affiliatedOrganization],
    [submissionDate, acceptanceDate],
    [submissionDate, publishedDate],
    [submissionDate, agreementApplied],
    [submissionDate, affiliatedOrganization],
    [acceptanceDate, publishedDate],
    [acceptanceDate, agreementApplied],
    [acceptanceDate, affiliatedOrganization],
    [publishedDate, agreementApplied],
    [publishedDate, affiliatedOrganization],
    [agreementApplied, affiliatedOrganization],
  ],
  Triple: [
    [journals, submissionDate, acceptanceDate],
    [journals, submissionDate, publishedDate],
    [journals, submissionDate, agreementApplied],
    [journals, submissionDate, affiliatedOrganization],
    [journals, acceptanceDate, publishedDate],
    [journals, acceptanceDate, agreementApplied],
    [journals, acceptanceDate, affiliatedOrganization],
    [journals, publishedDate, agreementApplied],
    [journals, publishedDate, affiliatedOrganization],
    [journals, agreementApplied, affiliatedOrganization],
    [submissionDate, acceptanceDate, publishedDate],
    [submissionDate, acceptanceDate, agreementApplied],
    [submissionDate, acceptanceDate, affiliatedOrganization],
    [submissionDate, publishedDate, agreementApplied],
    [submissionDate, publishedDate, affiliatedOrganization],
    [submissionDate, agreementApplied, affiliatedOrganization],
    [acceptanceDate, publishedDate, agreementApplied],
    [acceptanceDate, publishedDate, affiliatedOrganization],
    [acceptanceDate, agreementApplied, affiliatedOrganization],
    [publishedDate, agreementApplied, affiliatedOrganization],
  ],
  Quad: [
    [journals, submissionDate, acceptanceDate, publishedDate],
    [journals, submissionDate, acceptanceDate, agreementApplied],
    [journals, submissionDate, acceptanceDate, affiliatedOrganization],
    [journals, submissionDate, publishedDate, agreementApplied],
    [journals, submissionDate, publishedDate, affiliatedOrganization],
    [journals, submissionDate, agreementApplied, affiliatedOrganization],
    [journals, acceptanceDate, publishedDate, agreementApplied],
    [journals, acceptanceDate, publishedDate, affiliatedOrganization],
    [journals, acceptanceDate, agreementApplied, affiliatedOrganization],
    [journals, publishedDate, agreementApplied, affiliatedOrganization],
    [submissionDate, acceptanceDate, publishedDate, agreementApplied],
    [submissionDate, acceptanceDate, publishedDate, affiliatedOrganization],
    [submissionDate, acceptanceDate, agreementApplied, affiliatedOrganization],
    [submissionDate, publishedDate, agreementApplied, affiliatedOrganization],
    [acceptanceDate, publishedDate, agreementApplied, affiliatedOrganization],
  ],
  Quint: [
    [journals, submissionDate, acceptanceDate, publishedDate, agreementApplied],
    [journals, submissionDate, acceptanceDate, publishedDate, affiliatedOrganization],
    [journals, submissionDate, acceptanceDate, agreementApplied, affiliatedOrganization],
    [journals, submissionDate, publishedDate, agreementApplied, affiliatedOrganization],
    [journals, acceptanceDate, publishedDate, agreementApplied, affiliatedOrganization],
    [submissionDate, acceptanceDate, publishedDate, agreementApplied, affiliatedOrganization],
  ],
  Full: [
    [journals, submissionDate, acceptanceDate, publishedDate, agreementApplied, affiliatedOrganization],
  ],
  ClearFilter: [
    [journals],
    [journals, submissionDate],
    [journals, submissionDate, acceptanceDate],
    [journals, submissionDate, acceptanceDate, publishedDate],
    [journals, submissionDate, acceptanceDate, publishedDate, agreementApplied],
    [journals, submissionDate, acceptanceDate, publishedDate, agreementApplied, affiliatedOrganization],
  ],
}

export const uiToAPIStatusMap: Record<string, string> = {
  Inactive: 'Cancelled',
}

export const apiToUIStatusMap: Record<string, string> = {
  Cancelled: 'Inactive',
}

export const fieldFallbackRules: Record<string, Record<string, string>> = {
  author: {
    Submitted: 'Missing',
    Pending: 'Missing',
    Accepted: 'Missing',
    Published: 'Missing',
    Inactive: 'Data unavailable',
  },
  organization: {
    Submitted: 'Missing',
    Pending: 'Missing',
    Accepted: 'Missing',
    Published: 'Missing',
    Inactive: 'Data unavailable',
  },
  manuscriptId: {
    Submitted: 'Data pending',
    Pending: 'Missing',
    Accepted: 'Missing',
    Published: 'Missing',
    Inactive: 'Data unavailable',
  },
  doi: {
    Submitted: 'Not yet available',
    Pending: 'Not yet available',
    Accepted: 'Not yet available',
    Published: 'Missing',
    Inactive: 'Data unavailable',
  },
  license: {
    Submitted: 'Not yet available',
    Pending: 'Not yet available',
    Accepted: 'Data pending',
    Published: 'Data pending',
    Inactive: 'Not applicable',
  },
  agreementApplied: {
    Submitted: 'Not yet available',
    Pending: 'Not yet available',
    Accepted: 'Data pending',
    Published: 'Data pending',
    Inactive: 'Not applicable',
  },
}

export const FALLBACK_VALUES = new Set(
  Object.values(fieldFallbackRules).flatMap(statusMap => Object.values(statusMap))
)

export const demoInstitutionalAgreement = [
  'University of Glasgow & Lund',
  'Country waiver - Afganistan',
  'NRFound'
]

export const devInsitutionalAgreement = [
  'German Academic Consortium',
  'Sun Yat-sen University',
  'IR',
  'CSAL',
  'MALMAD',
  'NRFound'
]

export const preprodInstitutionalAgreement = [
  'DTU Discount Agreement 2025',
  'Hinari Group A - Afghanistan',
  'Hinari Group A - Angola',
  'NRFound'
]

export const invoiceTabs = {
  
}

export const NR_FOUND = 'NRFound'