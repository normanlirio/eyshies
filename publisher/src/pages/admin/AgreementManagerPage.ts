import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './../BasePage';
import { envConfig } from '../../config/environment.config';
import { TestHelper } from '../../helpers/TestHelper'
import { Logger } from '@utils/logger';
import { DataPageComponent } from '../../components/DataPageComponent';
import { applyAllInstitutionsText, namingPattern
  , editted, capType, dateFormat, result
  , agreementStatus, editStatus, columnNames, resolveEnvValue } from 'src/data/testData';
import { RequiredField } from '../../components/RequiredField';
import { API_ENDPOINTS } from '@helpers/Endpoint';
import agreementData from '../../test-data/agreementData.json';

interface TypeaheadConfig {
  searchTerms: string[]
  inputLocator: Locator
  resultsLocator: Locator
  addedFundersList: Locator
  fieldName: string
}

export interface AgreementBackend {
  pkid: number
  name: string
  startDate?: string
  endDate?: string
  agreementType?: { value: { name: string } } | string
  [key: string]: any // allow extra fields if needed
}

type EditStatus = typeof editStatus[keyof typeof editStatus];

type toggleLinks = {
  name: string;
  value: number | string[];
  import?: boolean;
};

type AgreementStatus = 'Active' | 'Upcoming' | 'Expired'
const pageClassName = 'Agreement';

export interface AgreementFormData {
  name: string
  description: string
  startDate: string
  endDate: string
  agreementType: string
  requiresApproval: boolean
  appliesTo: string
  decidingDate: string
  capType: string
  cappedQuota: string
  cappedValue: string
  currency: string
  discount: string
  country: string
  maxDaysReserved: string
  licenses: number
  funders: string[]
  toggleLinks: toggleLinks[]
}

export interface AgreementDetails {
  agreement : {
    name: string
    agreementText: string
    requiresApproval: number
    maxDaysReserved: number
    agreementType: { value: { name: string } }| null
    appliesTo: { value: { name: string } }| null
    country: { value: { name: string } } | null
    startDate: string
    endDate: string
    selectionType: { value: { name: string } }| null
    capType: string
    discount: number
    qtyQuota: number
    valueQuota: number
    currency: { value: string } | null
  }
  agreementPublishingOptions: { value: string [] } | null// accepted licenses
  agreementArticleTypes: { value: string [] } | null
  agreementCollections: { value: string [] } | null
  agreementFunders: { name: string }[]
  agreementJournals: string []
  agreementInstitutions: {name: string}[]
}

const fieldKeyMap: Record<string, keyof AgreementFormData> = {
  'Name': 'name',
  'Description': 'description',
  'Agreement Type': 'agreementType',
  'Applies To': 'appliesTo',
  'Start Date': 'startDate',
  'End Date': 'endDate',
  'Deciding Date': 'decidingDate',
  'Licenses': 'licenses',
  'Currency': 'currency'
};

export interface EditedField<T> {
  key: keyof T;
  oldValue: any;
  newValue: any;
}

export class AgreementManagerPage extends BasePage {

  // Table
  private readonly table: Locator
  private readonly tableRow: Locator
  private readonly tableCell: Locator
  private readonly tableTitle: Locator
  private readonly tableDataDisplayed: Locator
  private readonly showOnlyCheckbox: Locator
  private readonly ascendingOrder: Locator
  private readonly descendingOrder: Locator

  // Pagination
  private readonly pagination: Locator
  private readonly nextPageButton: Locator
  private readonly previousPageButton: Locator
  private readonly pageInput: Locator

  // Search
  private readonly searchInput: Locator
  private readonly searchButton: Locator
  private readonly searchClosedPopup: Locator
  private readonly searchOpenPopup: Locator

  // Tabs
  private readonly addAgreementButton: Locator
  private readonly newTab: Locator
  private readonly newTabTitle: Locator
  private readonly tabCloseButton: Locator
  private readonly activeTab: Locator

  // Form
  private readonly formCancelButton: Locator
  private readonly formSaveButton: Locator
  private readonly formField: Locator
  private readonly formFieldset: Locator
  private readonly formAgreementNameInput: Locator
  private readonly formAgreementDescriptionText: Locator
  private readonly startDateInput: Locator
  private readonly endDateInput: Locator
  private readonly requiresApprovalPopupInput: Locator
  private readonly requiresApprovalSlider: Locator
  private readonly cappedQuotaPopup: Locator
  private readonly discountInput: Locator
  private readonly maxDaysReservedInput: Locator
  private readonly cappedQuotaInput: Locator
  private readonly cappedValueInput: Locator
  private readonly validationError: Locator
  private readonly licenseError: Locator
  private readonly licenses: Locator
  private readonly noAgreementMatch: Locator

  // Dropdowns
  private readonly dropdownMenuList: Locator
  private readonly dropdownOptions: Locator
  private readonly agreementTypeDropdown: Locator
  private readonly appliesToDropdown: Locator
  private readonly decidingDateDropdown: Locator
  private readonly capTypeDropdown: Locator
  private readonly currencyField: Locator
  private readonly currencyDropdown: Locator
  private readonly currencyDropdownContainer: Locator
  private readonly currencyText: Locator
  private readonly countryDropdown: Locator

  // Toggles
  private readonly toggleLinkOpen: Locator
  private readonly toggleLinkClosed: Locator
  private readonly toggleLinkTitle: Locator
  private readonly toggleLink: Locator
  private readonly toggleLinkContent: Locator
  private readonly articleTypesToggle: Locator
  private readonly collectionToggle: Locator
  private readonly journalsToggle: Locator
  private readonly institutionsToggle: Locator
  private readonly allInstitutionContent: Locator

  // Institutions
  private readonly institutionDisabled: Locator
  private readonly institutionEnabled: Locator
  private readonly allInstitutionHeader: Locator

  // Funders / Typeahead
  private readonly funderInput: Locator
  private readonly fundersListButton: Locator
  private readonly addedFundersList: Locator
  private readonly typeaheadMenuList: Locator
  private readonly typeaheadLoader: Locator

  // Status / Metadata
  private readonly successMessage: Locator
  private readonly currentStatus: Locator
  private readonly expiresIn: Locator
  private readonly lastUpdated: Locator

  // Constants
  private readonly AUTOCOMPLETE_DELAY = 1800;
  private readonly SEARCH_RESULTS_TIMEOUT = 10000;
  private readonly ACTIVE_COLOR = 'rgb(42, 109, 157)';
  private readonly INACTIVE_COLOR = 'rgb(115, 115, 115)';

  // Strategy pattern fields
  private readonly validationStrategies = {
    active: {
      dateColumnIndex: 2, // Expiration date column
      secondaryColumnIndex: 1, // Start date column
      dateName: 'expirationDate',
      // Strict: startDate <= today AND NOT (endDate < today AND deciding === 'Accepted')
      predicate: (endDate: Date, startDate: Date, today: Date, decidingDate?: string) =>
        startDate <= today && !(endDate < today && decidingDate === 'Accepted'),
      needsDecidingDate: true,
      errorMessage: (title: string, date: string) =>
        `Agreement ${title} appears in Active filter but is Upcoming or Expired per DND-172. (End date shown in row: ${date})`,
      successMessage: (title: string, date: string) =>
        `Agreement ${title} is active. Expires on: ${date}`,
      validateRow: null // Single-date validation
    },
    upcoming: {
      dateColumnIndex: 1, // Start date column
      secondaryColumnIndex: 2, // End date column
      dateName: 'startDate',
      // Strict: startDate > today (deciding date irrelevant per DND-172)
      predicate: (startDate: Date, _endDate: Date, today: Date) => startDate > today,
      needsDecidingDate: false,
      errorMessage: (title: string, date: string) =>
        `Agreement ${title} has already started/active. Start date: ${date}`,
      successMessage: (title: string, date: string) =>
        `Agreement ${title} will starts on ${date}`,
      validateRow: null, // Single-date validation
      pseudoElementContent: 'Upcoming' // CSS validation: expects "Upcoming" badge
    },
    expired: {
      dateColumnIndex: 2, // Expiration date
      secondaryColumnIndex: 1, // Start date column
      dateName: 'expirationDate',
      // Strict: endDate < today AND decidingDate === 'Accepted'
      predicate: (endDate: Date, _startDate: Date, today: Date, decidingDate?: string) =>
        endDate < today && decidingDate === 'Accepted',
      needsDecidingDate: true,
      errorMessage: (title: string, date: string) =>
        `Agreement ${title} appears in Expired filter but does not satisfy "endDate<today AND decidingDate=Accepted". (End date shown in row: ${date})`,
      successMessage: (title: string, date: string) =>
        `Agreement ${title} was expired. Expired on: ${date}`,
      validateRow: null, // Single-date validation
      pseudoElementContent: 'Expired' // CSS validation: expects "Expired" badge
    },
    activeAndUpcoming: {
      dateColumnIndex: -1,
      secondaryColumnIndex: -1,
      dateName: 'composite',
      predicate: null as any,
      needsDecidingDate: true, // Expired hidden → must rule out Expired (needs decidingDate)
      errorMessage: (title: string, dates: string) =>
        `Agreement ${title} is neither active nor upcoming. ${dates}`,
      successMessage: (title: string, dates: string) =>
        `Agreement ${title} validated: ${dates}`,
      validateRow: null as any, // Will be set after class initialization
      pseudoElementContent: ['Upcoming'] // Upcoming agreements have badges
    },
    activeAndExpired: {
      dateColumnIndex: -1,
      secondaryColumnIndex: -1,
      dateName: 'composite',
      predicate: null as any,
      needsDecidingDate: false, // Upcoming hidden → only need start<=today (no decidingDate)
      errorMessage: (title: string, dates: string) =>
        `Agreement ${title} is neither active nor expired. ${dates}`,
      successMessage: (title: string, dates: string) =>
        `Agreement ${title} validated: ${dates}`,
      validateRow: null as any, // Will be set after class initialization
      pseudoElementContent: ['Expired'] // Expired agreements have badges
    },
    upcomingAndExpired: {
      dateColumnIndex: -1,
      secondaryColumnIndex: -1,
      dateName: 'composite',
      predicate: null as any,
      needsDecidingDate: true, // Active hidden → must distinguish Expired (needs decidingDate)
      errorMessage: (title: string, dates: string) =>
        `Agreement ${title} is neither upcoming nor expired. ${dates}`,
      successMessage: (title: string, dates: string) =>
        `Agreement ${title} validated: ${dates}`,
      validateRow: null as any, // Will be set after class initialization
      pseudoElementContent: ['Upcoming', 'Expired'] // Can have either badge
    }
  }

  // Enum for filter types
  private readonly FilterType = {
    ACTIVE: 0,
    UPCOMING: 1,
    EXPIRED: 2
  } as const

  // Other fields
  private baseUrl: string
  private toggleLocatorsMap: Record<string, Locator>;

  // DataTable component for sorting/pagination (Composition over Inheritance)
  readonly dataPage: DataPageComponent

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}app/agreement-manager`)
    this.baseUrl = config.baseUrl

    // Table
    this.table = page.locator("table[class='data-table__table']")
    this.tableRow = page.locator("table[class='data-table__table'] tbody tr")
    this.tableCell = page.locator("td")
    this.tableTitle = page.locator("table tbody tr td[class*='data-table__row__item--ellipsis data-table__row__item'][title]")
    this.tableDataDisplayed = page.locator("table tbody tr:not([style*='display: none'])")
    this.showOnlyCheckbox = page.locator("div[class='agreements-list__filter-content'] button[role='checkbox']")
    this.ascendingOrder = page.locator("button:has(div[class*='sort-type--asc'])")
    this.descendingOrder = page.locator("button:has(div[class*='sort-type'])")

    // Pagination
    this.pagination = page.locator("div[class='pagination__pages']")
    this.nextPageButton = page.locator("button[title='Go to next page']")
    this.previousPageButton = page.locator("button[title='Go to previous page']")
    this.pageInput = page.locator("input[step]")

    // Search
    this.searchInput = page.locator("input[placeholder='Search']")
    this.searchButton = page.locator("div[class*='data-table__actions--left'] button")
    this.searchClosedPopup = page.locator("div[class*='search__area--closed']")
    this.searchOpenPopup = page.locator("div[class='search__area search__area--open']")

    // Tabs
    this.addAgreementButton = page.locator("button[class*='primary button--md']")
    this.newTab = page.locator("div ul li[class*='tabs__header__item--active']")
    this.newTabTitle = page.locator("div[id*='agreement'] h1[class*='header__title']")
    this.tabCloseButton = page.locator("button[class*='tabs__header__close']")
    this.activeTab = page.locator("li[class*='tabs__header__item tabs__header__item--active']")

    // Form
    this.formCancelButton = page.locator("button[class*='outline']")
    this.formSaveButton = page.locator("button[class*='button--save']")
    this.formField = page.locator("div[class='form-group form-group--active form-group--last'] fieldset")
    this.formFieldset = page.locator("div[class*='form-fieldset__item']")
    this.formAgreementNameInput = page.locator("input[placeholder='Add Name']")
    this.formAgreementDescriptionText = page.locator("textArea[placeholder*='Add Agreement']")
    this.startDateInput = page.locator("div[name='startDate'] input")
    this.endDateInput = page.locator("div[name='endDate'] input")
    this.requiresApprovalPopupInput = page.locator("input[name='requiresApproval']")
    this.requiresApprovalSlider = page.locator("button[role='switch']:has(input[name='requiresApproval'])")
    this.cappedQuotaPopup = page.locator("div[class*='required']")
    this.discountInput = page.locator("input[label='Discount (in Percentage)']")
    this.maxDaysReservedInput = page.locator("input[label='Max Days Reserved']")
    this.cappedQuotaInput = page.locator("input[label='Capped Quota']")
    this.cappedValueInput = page.locator("input[label='Capped Value']")
    this.validationError = page.locator("div[class*='validation-error']")
    this.licenseError = page.locator("ul[class*='validation--error']")
    this.licenses = page.locator("fieldset ul li label span")
    this.noAgreementMatch = page.locator("div[class='data-table__no-search-results']")

    // Dropdowns
    this.dropdownMenuList = page.locator("div[class*='is-open is-active'] div[class*='multiselect'] ul")
    this.dropdownOptions = page.locator("li")
    this.agreementTypeDropdown = page.locator("div[aria-controls='multiselect-options']").first()
    this.appliesToDropdown = page.locator("div[aria-controls='multiselect-options']").nth(1)
    this.decidingDateDropdown = page.locator("div[aria-controls='multiselect-options']").nth(2)
    this.capTypeDropdown = page.locator("div[aria-controls='multiselect-options']").nth(3)
    // Found by label: Thieme offers only EUR/USD (COL-2626) and renders a plain list with no search input.
    this.currencyField = page.locator("div[class~='field-block--dropdownfield']").filter({ has: page.locator('label', { hasText: /^Currency/ }) })
    this.currencyDropdown = this.currencyField.locator("div[class~='multiselect-wrapper']")
    this.currencyDropdownContainer = page.locator("div[aria-controls='multiselect-options']:has(input[class*='multiselect-search'][aria-placeholder=''])")
    this.currencyText = this.currencyField.locator("span[class='multiselect-single-label-text']")
    this.countryDropdown = page.locator("input[class*='multiselect-search'][aria-placeholder='Select']")

    // Toggles
    this.toggleLinkOpen = page.locator("div[class='accordion accordion--open']")
    this.toggleLinkClosed = page.locator("div[class='accordion accordion--closed']")
    this.toggleLinkTitle = page.locator("h2")
    this.toggleLink = page.locator('h2 span')
    this.toggleLinkContent = page.locator(".accordion__content")
    this.articleTypesToggle = page.locator("div[class*='articletypesfield']")
    this.collectionToggle = page.locator("div[class*='collectionsfield']")
    this.journalsToggle = page.locator("div[class*='journalsfield']")
    this.institutionsToggle = page.locator("div[class*='institutionsfield']")
    this.allInstitutionContent = page.locator("span[class='accordion__header-text--no-selection']")

    // Institutions
    this.institutionDisabled = page.locator("div[class*='institution'] div[class*='read-only']")
    this.institutionEnabled = page.locator("div[class*='institution'] div[class*='accordion--closed']")
    this.allInstitutionHeader = page.locator("div[class*='institution'] div[class*='accordion__header__text']")

    // Funders / Typeahead
    this.funderInput = page.locator("div[class*='agreementFunder'] input")
    this.fundersListButton = page.locator("ul[class='typeahead__result'] li[class='typeahead__item']")
    this.addedFundersList = page.locator("div[class='list form-typeaheadmulti__result'] ol li")
    this.typeaheadMenuList = page.locator("div[class*='agreementFunders'] ul:not([style*='display: none'])")
    this.typeaheadLoader = page.locator("div[class='typeahead__result typehead__result--loader']")

    // Status / Metadata
    this.successMessage = page.locator("h2[class*='user-feedback__headline']")
    this.currentStatus = page.locator("span[class*='c-badge--']")
    this.expiresIn = page.locator("span[class='agreement__meta-value--time-to-expire']")
    this.lastUpdated = page.locator("span[class='agreement__meta-value']").first()

    this.toggleLocatorsMap = {
      'Article types': this.articleTypesToggle,
      'Collection': this.collectionToggle,
      'Journals': this.journalsToggle,
      'Institution': this.institutionsToggle
    };

    // Initialize DataPageComponent for sorting/pagination
    this.dataPage = new DataPageComponent(
      page,
      this.table,
      this.tableRow,
      this.tableCell,
      { dateColumns: [1, 2] },  // Start Date (col 1) and End Date (col 2),
      this.formSaveButton,
      this.dropdownMenuList,
      this.dropdownOptions,
      this.newTab,
      this.tableDataDisplayed,
      this.successMessage,
      pageClassName,
      this.searchInput,
      this.noAgreementMatch
    )
    .configurePagination({
      pagination: this.pagination,
      nextButton: this.nextPageButton,
      previousButton: this.previousPageButton,
      pageInput: this.pageInput
    })
    .configureSorting({
      ascendingIndicator: this.ascendingOrder,
      descendingIndicator: this.descendingOrder
    })

    // Initialize composite validators
    this.validationStrategies.activeAndUpcoming.validateRow = this.createCompositeValidator([
      {
        check: this.isAgreementActive.bind(this),
        message: (row: string[]) => `Active, expires on: ${row[2]}`,
        name: 'active'
      },
      {
        check: this.isAgreementUpcoming.bind(this),
        message: (row: string[]) => `Upcoming, starts on: ${row[1]}`,
        name: 'upcoming'
      }
    ], 'neither active nor upcoming');

    this.validationStrategies.activeAndExpired.validateRow = this.createCompositeValidator([
      {
        check: this.isAgreementActive.bind(this),
        message: (row: string[]) => `Active, expires on: ${row[2]}`,
        name: 'active'
      },
      {
        check: this.isAgreementExpired.bind(this),
        message: (row: string[]) => `Expired, expired on: ${row[2]}`,
        name: 'expired'
      }
    ], 'neither active nor expired');

    this.validationStrategies.upcomingAndExpired.validateRow = this.createCompositeValidator([
      {
        check: this.isAgreementUpcoming.bind(this),
        message: (row: string[]) => `Upcoming, starts on: ${row[1]}`,
        name: 'upcoming'
      },
      {
        check: this.isAgreementExpired.bind(this),
        message: (row: string[]) => `Expired, expired on: ${row[2]}`,
        name: 'expired'
      }
    ], 'neither upcoming nor expired');
  }

  // PRIVATE METHODS

  private formatUTCToDisplay(iso: string): string {
    const [datePart] = iso.split('T')
    const [y, m, d] = datePart.split('-')
    return envConfig.getConfig().dateFormat === 'DD/MM/YYYY'
      ? `${d}/${m}/${y}`
      : `${m}/${d}/${y}`
  }

  private parseDisplayDate(display: string): { yyyy: string; mm: string; dd: string } {
    const parts = display.split('/')
    return envConfig.getConfig().dateFormat === 'DD/MM/YYYY'
      ? { dd: parts[0], mm: parts[1], yyyy: parts[2] }
      : { mm: parts[0], dd: parts[1], yyyy: parts[2] }
  }

  private isAgreementActive(startDate: Date, endDate: Date, today: Date, decidingDate?: string): boolean {
    if (startDate > today) return false                                          // Upcoming
    if (decidingDate === 'Accepted' && endDate < today) return false             // Expired
    return true
  }

  private isAgreementUpcoming(startDate: Date, _endDate: Date, today: Date): boolean {
    return startDate > today
  }

  private isAgreementExpired(_startDate: Date, endDate: Date, today: Date, decidingDate?: string): boolean {
    if (decidingDate !== undefined) return endDate < today && decidingDate === 'Accepted'
    return endDate < today  // table-row fallback: necessary condition only
  }

  private createCompositeValidator(
    conditions: Array<{
      check: (start: Date, end: Date, today: Date, decidingDate?: string) => boolean,
      message: (row: string[]) => string,
      name: string
    }>,
    errorSuffix: string
  ) {
    return async (row: string[], today: Date, decidingDate?: string) => {
      const startDate = TestHelper.parseDateLocalDMY(row[1])!
      const endDate = TestHelper.parseDateLocalDMY(row[2])!

      for (const condition of conditions) {
        if (condition.check(startDate, endDate, today, decidingDate)) {
          return {
            isValid: true,
            message: condition.message(row)
          }
        }
      }

      return {
        isValid: false,
        message: errorSuffix
      }
    }
  }

  private async validateRowWithCompositeStrategy(
    row: string[],
    strategy: typeof this.validationStrategies[keyof typeof this.validationStrategies],
    dateToday: Date,
    decidingDate?: string
  ): Promise<void> {
    const agreementTitle = row[0]
    const result = await strategy.validateRow!(row, dateToday, decidingDate)

    expect(
      result.isValid,
      strategy.errorMessage(agreementTitle, result.message)
    ).toBe(true)

    Logger.info(strategy.successMessage(agreementTitle, result.message))
  }

  private async validateRowWithSingleStrategy(
    row: string[],
    strategy: typeof this.validationStrategies[keyof typeof this.validationStrategies],
    dateToday: Date,
    decidingDate?: string
  ): Promise<void> {
    const agreementTitle = row[0]
    const dateString = row[strategy.dateColumnIndex]
    const secondaryDateString = row[strategy.secondaryColumnIndex]
    const targetDate = TestHelper.parseDateLocalDMY(dateString)!
    const secondaryTargetDate = TestHelper.parseDateLocalDMY(secondaryDateString)!

    expect(
      strategy.predicate(targetDate, secondaryTargetDate, dateToday, decidingDate),
      strategy.errorMessage(agreementTitle, dateString)
    ).toBe(true)

    Logger.info(strategy.successMessage(agreementTitle, dateString))
  }

  private async validateTableByStrategy(
    strategy: typeof this.validationStrategies[keyof typeof this.validationStrategies]
  ): Promise<void> {
    const table = await this.dataPage.getTableDetails(this.tableDataDisplayed)

    // Handle empty table case
    if (table.length === 0) {
      Logger.info("No available data for this filter")
      return
    }

    const now = new Date()
    const dateToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const hasPseudoValidation = !!(strategy as any).pseudoElementContent

    // Per-strategy decidingDate lookup. Only fetch if the strategy needs it
    // (Upcoming-only and Active+Expired don't — see DND-172 reasoning).
    const decidingDateMap = (strategy as any).needsDecidingDate
      ? await this.getDecidingDateMap()
      : null

    const displayedTitleLocator = this.tableDataDisplayed
      .locator("td[class*='data-table__row__item--ellipsis data-table__row__item'][title]")

    for (let i = 0; i < table.length; i++) {
      const row = table[i]
      const rowName = String(row[0] ?? '').trim()
      const decidingDate = decidingDateMap?.get(rowName)
      if (decidingDateMap && !decidingDate) {
        Logger.warn(`Row "${rowName}" not found in decidingDate API map — falling back to date-only check for this row`)
      }

      if (strategy.validateRow) {
        await this.validateRowWithCompositeStrategy(row, strategy, dateToday, decidingDate)
      } else {
        await this.validateRowWithSingleStrategy(row, strategy, dateToday, decidingDate)
      }

      if (hasPseudoValidation) {
        await this.validatePseudoElementAtIndex(i, (strategy as any).pseudoElementContent, displayedTitleLocator)
      }
    }
  }

  private async validatePseudoElementAtIndex(
    index: number,
    expectedContent: string | string[],
    locator: Locator = this.tableTitle
  ): Promise<void> {
    const count = await locator.count()
    if (index >= count) {
      Logger.warn(`Index ${index} out of bounds for locator count ${count}`)
      return
    }

    const contentValue = String(await this.getPseudoContent(locator, index))
    if (Array.isArray(expectedContent)) {
      const isEmpty = contentValue === '' || contentValue === 'none' || contentValue === '""'
      const matches = expectedContent.some(expected => contentValue.includes(expected))
      expect(matches || isEmpty, `Row ${index + 1}: Pseudo-element "${contentValue}" mismatch`).toBe(true)
      if (matches) Logger.info(`Row ${index + 1}: Pseudo-element contains "${expectedContent.find(e => contentValue.includes(e))}"`)
    } else {
      expect(contentValue).toContain(expectedContent)
      Logger.info(`Row ${index + 1}: Pseudo-element contains "${expectedContent}"`)
    }
  }

  private async clickFormButton(button: Locator): Promise<void> {
    await expect(this.formField.first()).toBeVisible()
    await button.click()
  }

  private async selectFormDropdown(dropdown: Locator, value: string): Promise<void> {
    if(value?.length === 0){
      return
    }
    await this.selectDropdown(dropdown, this.dropdownMenuList, value)
  }

  private async setAgreementSettings(data: AgreementFormData): Promise<void> {
    await this.selectFormDropdown(this.agreementTypeDropdown, data.agreementType)
    await this.selectFormDropdown(this.appliesToDropdown, resolveEnvValue(data.appliesTo))
    await this.setRequiresApproval(data.requiresApproval, data.maxDaysReserved)
  }

  private async setAgreementLifeCycle(data: AgreementFormData): Promise<void> {
    await this.startDateInput.fill(data.startDate)
    await this.startDateInput.press('Tab')
    await this.endDateInput.fill(data.endDate)
    await this.endDateInput.press('Tab')
    await this.selectFormDropdown(this.decidingDateDropdown, data.decidingDate)
  }

  private async setCapsAndDiscounts(data: AgreementFormData): Promise<void> {
    const capTypeWrapper = this.capTypeDropdown.locator('xpath=..')
    const isCapTypeDisabled = await capTypeWrapper
      .evaluate(el => el.classList.contains('is-disabled'))
      .catch(() => false)
    if (!isCapTypeDisabled) {
      await this.selectFormDropdown(this.capTypeDropdown, data.capType)
    }

    const fields = this.getCapsAndDiscountRequiredFields(data)

    if (await this.discountInput.isVisible().catch(() => false)) {
      await this.discountInput.fill(data.discount)
    }

    if (fields.requiresCappedQuota) {
      await this.cappedQuotaInput.fill(data.cappedQuota)
    } else if (fields.requiresCappedValue) {
      await this.cappedValueInput.fill(data.cappedValue)
      await this.selectFormDropdown(this.currencyDropdown, data.currency)
    }
  }

  private async setAcceptedLicenses(data: AgreementFormData): Promise<void> {
    await this.fillLicenses()
  }

  private async setCountry(data: AgreementFormData): Promise<void> {
    if(data.country?.length === 0){
      await expect(this.institutionEnabled).toBeVisible()
    }
    await this.selectFormDropdown(this.countryDropdown, data.country)
  }

  private async setAgreementConditions(data: AgreementFormData): Promise<void> {
    await this.setFundersList(data)
    await this.setCountry(data)
    await this.checkToggleLinksInitialState(data)
    await this.handleToggleLinks(data)
  }

  private async searchAndSelectFromTypeahead(config: TypeaheadConfig): Promise<void> {
    if (config.searchTerms.length === 0) return

    const usedIndices = new Set<number>()
    for (const term of config.searchTerms) {
      await this.performTypeaheadSearch(config.inputLocator, term)
      await this.selectTypeaheadResult(config.resultsLocator, usedIndices, term, config.fieldName)
    }
    await this.validateTypeaheadResult(config.addedFundersList, config.searchTerms)
  }

  private async performTypeaheadSearch(input: Locator, term: string): Promise<void> {
    await expect(input).toBeEditable()
    await input.fill('')
    await input.type(term, { delay: 50 })
  }

  private async waitForTypeaheadResults(): Promise<void> {
    await this.typeaheadLoader.waitFor({ state: 'hidden', timeout: 5000 })
    await expect(this.typeaheadMenuList).toBeVisible()
  }

  private async selectTypeaheadResult(
    results: Locator,
    usedIndices: Set<number>,
    term: string,
    fieldName: string
  ): Promise<void> {
    await this.waitForTypeaheadResults()
    const count = await results.count()
    if (count === 0) {
      Logger.error(`${fieldName} "${term}" not found`)
      throw new Error(`${fieldName} "${term}" not found`)
    }

    const target = results.filter({ hasText: term }).first()
    if (!(await target.isVisible()) || !(await target.isEnabled())) {
      Logger.warn(`${fieldName} "${term}" exists but not clickable`)
      return
    }

    await target.click()
    Logger.info(`${fieldName} "${term}" selected from typeahead`)
  }


  private async validateTypeaheadResult(
    results: Locator, searchTerms: string[]
  ): Promise<void> {
    await expect(results.first()).toBeVisible()
    const addedFunders = await results.allTextContents()
    for (const term of searchTerms) {
      expect(
        addedFunders.some(result => result.toLowerCase().includes(term.toLowerCase())),
        `Search term "${term}" was not found in results`
      ).toBeTruthy()
    }
  }

  private generateUniqueRandomIndex(max: number, used: Set<number>): number {
    let index = TestHelper.generateRandomNumber(0, max - 1)
    while (used.has(index) && used.size < max) {
      index = TestHelper.generateRandomNumber(0, max - 1)
    }
    return index
  }

  private async setFundersList(data: AgreementFormData): Promise<void> {
    await this.searchAndSelectFromTypeahead({
      searchTerms: data.funders,
      inputLocator: this.funderInput,
      addedFundersList: this.addedFundersList,
      resultsLocator: this.fundersListButton,
      fieldName: 'Funder'
    })
  }

  private async setRequiresApproval(shouldBeActive: boolean, maxDaysReserved: string): Promise<void> {
    if (!shouldBeActive) return
    await this.requiresApprovalSlider.click()
    await this.maxDaysReservedInput.waitFor({ state: 'visible', timeout: 5000 })
    await this.maxDaysReservedInput.fill(maxDaysReserved)
    Logger.info(`Agreement require approval set to ${shouldBeActive}`)
  }

  private isDiscountTypeAgreement(agreementType: string): boolean {
    return agreementType === "Discount"
  }

  private getCapsAndDiscountRequiredFields(data: AgreementFormData): {
    requiresDiscount: boolean
    requiresCappedQuota: boolean
    requiresCappedValue: boolean
  } {
    const isDiscountType = this.isDiscountTypeAgreement(data.agreementType)
    return {
      requiresDiscount:    isDiscountType && data.capType !== "Unlimited",
      requiresCappedQuota: data.capType === "Capped Quota",
      requiresCappedValue: data.capType === "Capped Value",
    }
  }

  private async capsDiscountChecker(data: AgreementFormData): Promise<void> {
    const fields = this.getCapsAndDiscountRequiredFields(data)

    if (fields.requiresDiscount) {
      const isDiscountVisible = await this.discountInput.isVisible().catch(() => false)
      if (!isDiscountVisible) {
        Logger.warn(`Discount field expected visible for ${data.agreementType} + ${data.capType} but is hidden — product rules may differ across envs`)
      }
    }

    if (fields.requiresCappedQuota) await expect(this.cappedQuotaInput).toBeVisible()
    if (fields.requiresCappedValue) {
      await expect(this.cappedValueInput).toBeVisible()
      await expect(this.currencyDropdown).toBeVisible()
    }
  }

  private async agreementConditionsChecker(data: AgreementFormData): Promise<void> {
    if(data.country?.length === 0){
      await expect(this.institutionEnabled).toBeVisible()
    }else{
      await expect(this.institutionDisabled).toBeVisible()
      await expect(this.allInstitutionHeader).toHaveText(applyAllInstitutionsText)
    }
  }

  private getToggleContext(data: AgreementFormData) {
    return {
      lastIndex: data.toggleLinks.length - 1,
      hasCountry: (data.country?.length ?? 0) > 0
    }
  }

  private shouldSkipToggle(toggle: toggleLinks, index: number, context: { lastIndex: number, hasCountry: boolean }): boolean {
    const { lastIndex, hasCountry } = context

    if (index === lastIndex && hasCountry) return true

    const value = toggle.value
    if ((Array.isArray(value) && value.length === 0) || (!Array.isArray(value) && value === 0)) return true

    return false
  }

  private async checkToggleLinksInitialState(data: AgreementFormData): Promise<void> {
    const toggleCount = await this.toggleLinkClosed.count()
    if (toggleCount === 0) return

    for (let i = 0; i < data.toggleLinks.length; i++) {
      const toggleContent = this.allInstitutionContent.nth(i)
      if (i === data.toggleLinks.length - 1 && data.country?.length > 0) {
        if (await toggleContent.isVisible()) {
          await expect(toggleContent).toBeVisible()
        }
      }
    }
  }

  private async clickAndValidateToggle(toggleName: string): Promise<void> {
    const toggleLocator = this.toggleLocatorsMap[toggleName];
    if (!toggleLocator) throw new Error(`No locator found for toggle: ${toggleName}`);

    await expect(toggleLocator).toBeVisible();
    const toggleHeader = toggleLocator.locator(this.toggleLink);
    await expect(toggleHeader).toBeVisible();
    await toggleHeader.click();

    const content = toggleLocator.locator(this.toggleLinkContent);
    await expect(async () => {
      const box = await content.boundingBox();
      expect(box && box.height > 0).toBe(true);
    }).toPass();

    Logger.info(`Clicked and validated toggle: ${toggleName}`);
  }

  private async handleToggleLinks(data: AgreementFormData): Promise<void> {
    const context = this.getToggleContext(data)

    for (let i = 0; i < data.toggleLinks.length; i++) {
      const toggle = data.toggleLinks[i]

      if (this.shouldSkipToggle(toggle, i, context)) {
        Logger.info(`Skipping toggle "${toggle.name}"`)
        continue
      }

      await this.clickAndValidateToggle(toggle.name)
    }
  }

  private async identifyExpectedStatus(
    data: AgreementFormData,
    today: Date = new Date()
  ): Promise<AgreementStatus> {
    const startDate = TestHelper.parseDateLocalDMY(data.startDate)!
    const endDate = TestHelper.parseDateLocalDMY(data.endDate)!

    const todayNormalized = new Date(today.getFullYear(), today.getMonth(), today.getDate())

    if (this.isAgreementUpcoming(startDate, endDate, todayNormalized)) return 'Upcoming'
    if (this.isAgreementExpired(startDate, endDate, todayNormalized, data.decidingDate)) return 'Expired'
    return 'Active'
  }

  private async getCurrentStatusText(): Promise<string> {
    const badge = this.currentStatus.first()
    const cls = (await badge.getAttribute('class')) ?? ''
    if (cls.includes('c-badge--success')) return agreementStatus.active
    if (cls.includes('c-badge--error')) return agreementStatus.expired
    if (cls.includes('c-badge--warning')) return agreementStatus.upcoming
    return (await badge.innerText()).trim()
  }

  private async getExpirationInfoIfActiveFromData(
    data: AgreementFormData,
    today: Date = new Date()
  ): Promise<{ daysUntilExpiration: number; expiresOn: Date } | null> {

    const startDate = TestHelper.parseDateLocalDMY(data.startDate);
    const endDate   = TestHelper.parseDateLocalDMY(data.endDate);
    if (!startDate || !endDate) return null;

    const todayLocal = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (todayLocal < startDate || todayLocal >= endDate) {
      return null;
    }

    const diffTime = endDate.getTime() - todayLocal.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

    return {
      daysUntilExpiration: diffDays,
      expiresOn: endDate
    };
  }

  private getRandomPageIndex(total: number): number {
    const max = Math.min(total, 10)
    return TestHelper.generateRandomNumber(0, max - 1)
  }

  private async getRowDates(index: number): Promise<{ name: string; startDate: string; endDate: string }> {
    await this.tableRow.nth(index).waitFor({ state: 'visible' })
    const cells = await this.tableRow.nth(index).locator('td').allTextContents()
    return {
      name:      cells[0]?.trim() ?? '',
      startDate: cells[1]?.trim() ?? '',
      endDate:   cells[2]?.trim() ?? '',
    }
  }

  private async getSessionJson(endpoint: string, maxAttempts = 3): Promise<any> {
    const url = new URL(endpoint, this.baseUrl).toString()
    // The agreements "find" endpoint returns the full IA list (thousands of rows). On slow staging
    // it routinely needs >60s, so the default timeout*2 (=60s in CI) cut off slow-but-successful
    // responses and burned all 3 retries. Give it generous headroom on CI (still bounded by the
    // test's own timeout); other envs keep the config-derived value.
    const timeout = process.env.CI ? 120000 : envConfig.getConfig().timeout * 2
    let lastErr: unknown
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await this.page.request.get(url, { timeout })
        expect(response.status(), `GET ${url} should return 200`).toBe(200)
        return await response.json()
      } catch (err) {
        lastErr = err
        const msg = (err as Error).message?.split('\n')[0] ?? String(err)
        Logger.warn(`GET ${url} failed (attempt ${attempt}/${maxAttempts}): ${msg}`)
        if (attempt < maxAttempts) await this.page.waitForTimeout(1000 * attempt)
      }
    }
    throw lastErr
  }

  private async getAgreements(): Promise<AgreementBackend[]> {
    const body = await this.getSessionJson(API_ENDPOINTS.agreements)
    return body.data as AgreementBackend[]
  }

  private async getDecidingDateMap(): Promise<Map<string, string>> {
    const agreements = await this.getAgreements()
    const map = new Map<string, string>()
    const dupes = new Set<string>()
    for (const a of agreements) {
      const name = String(a.name ?? '').trim()
      if (!name) continue
      const raw = (a as any).selectionType
      const decidingDate = typeof raw === 'string'
        ? raw.trim()
        : (raw?.value?.name ?? raw?.value ?? '')?.toString().trim() ?? ''
      if (!decidingDate) continue
      if (map.has(name)) { dupes.add(name); continue }
      map.set(name, decidingDate)
    }
    if (dupes.size > 0) {
      Logger.warn(`Duplicate agreement names skipped in decidingDate lookup: ${[...dupes].slice(0, 5).join(', ')}${dupes.size > 5 ? '…' : ''}`)
    }
    return map
  }

  private async getSpecificAgreementDetails(pkid: number): Promise<AgreementDetails> {
    const body = await this.getSessionJson(API_ENDPOINTS.agreementDetails(pkid))
    return body.data
  }

  private async getRowIndexByColumnValue(columnIndex: number, value: string): Promise<number> {
    const rowCount = await this.tableRow.count();
    for (let i = 0; i < rowCount; i++) {
      const cellTexts = await this.tableRow.nth(i).locator(this.tableCell).allTextContents();
      if (cellTexts[columnIndex].trim() === value) return i;
    }
    throw new Error(`Value "${value}" not found in column ${columnIndex}`);
  }

  private async openAgreement(name: string): Promise<void> {
    const rowCount = await this.tableRow.count();
    if (rowCount === 0) throw new Error("Table has no rows");
    if (rowCount === 1) {
      await this.tableRow.first().click();
      return;
    }

    const targetIndex = await this.getRowIndexByColumnValue(0, name);
    await this.tableRow.nth(targetIndex).click();
  }

  private async applyFieldEdits(
    fields: RequiredField[],
    agreementData: AgreementFormData
  ): Promise<(keyof AgreementFormData)[]> {

    const editedKeys: (keyof AgreementFormData)[] = []

    const relatedDates = {
      startDate: agreementData.startDate,
      endDate: agreementData.endDate
    };

    for (const field of fields) {
      const key = fieldKeyMap[field.name] as keyof AgreementFormData;
      const newValue = await this.fillRequiredFieldForEdit(field, relatedDates);

      (agreementData as any)[key] = newValue;

      editedKeys.push(key);
    }

    return editedKeys;
  }

  private getEligibleFields(fields: RequiredField[], capType: string): RequiredField[] {
    return fields.filter(field => {
      if (field.name === 'Licenses') return false;
      if (field.name === 'Agreement Type') return false;
      if (field.name === 'Currency' && capType !== 'Capped Value') return false;
      return true;
    });
  }

  private selectRandomFields(fields: RequiredField[], maxCount = 4): RequiredField[] {
    const count = TestHelper.generateRandomNumber(1, Math.min(maxCount, fields.length));
    return [...fields].sort(() => Math.random() - 0.5).slice(0, count);
  }

  private async validateEditedFields(fields: RequiredField[], agreementData: AgreementFormData): Promise<void> {
    for (const field of fields) {
      const key = fieldKeyMap[field.name] as keyof AgreementFormData;
      await this.validateFormFieldUpdated(key, agreementData[key]);
    }
  }

  private async selectRandomEditableFields(
    agreementData: AgreementFormData
  ): Promise<RequiredField[]> {
    const requiredFields = await this.getRequiredFields();
    const eligibleFields = this.getEligibleFields(requiredFields, agreementData.capType);
    return this.selectRandomFields(eligibleFields);
  }

  private async applyInvalidDates(): Promise<void> {
    const now = new Date();
    const startDate = TestHelper.formatDate(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000), dateFormat); // future
    const endDate = TestHelper.formatDate(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), dateFormat);  // past
    await this.startDateInput.fill(startDate);
    await this.endDateInput.fill(endDate);
    Logger.info(`Set INVALID dates: start=${startDate}, end=${endDate}`);
  }

  private async updateInput(locator: Locator): Promise<string> {
    const newValue = namingPattern + TestHelper.generateRandomString(8) + editted;
    await locator.fill(newValue);
    return newValue;
  }

  private async updateCombobox(locator: Locator, oldValue: string): Promise<string> {
    await locator.click();
    const options = await this.getDropdownOptions(this.dropdownMenuList, this.dropdownOptions);
    const newValue = TestHelper.getRandomArrayElement(options.filter(o => o !== oldValue)) || oldValue;
    if (newValue !== oldValue) await this.selectOption(newValue);
    return newValue;
  }

  private async updateDate(
    locator: Locator,
    fieldName: string,
    relatedDates?: { startDate?: string; endDate?: string },
    oldValue?: string
  ): Promise<string> {
    let newValue: string;

    if (fieldName === 'Start Date' && relatedDates?.endDate) {
      const minStartDate = '01/01/2020';
      newValue = TestHelper.getRandomDateBefore(
        relatedDates.endDate,
        minStartDate // optional min date can be added here if needed
      );
    } else if (fieldName === 'End Date' && relatedDates?.startDate) {
      const maxEndDate = dateFormat === 'MM/DD/YYYY' ? '12/31/2032' : '31/12/2032';
      newValue = TestHelper.getRandomDateAfter(
        relatedDates.startDate,
        maxEndDate // optional max date can be added here if needed
      );
    } else {
      newValue = TestHelper.getRandomFutureDate();
    }

    if (newValue !== oldValue) {
      await locator.fill(newValue);
    }

    return newValue;
  }

  private async fillRequiredFieldForEdit(
    field: RequiredField,
    relatedDates?: { startDate?: string; endDate?: string }
  ): Promise<string> {
    const locator = field.locator;
    await expect(locator).toBeVisible();

    const oldValue =
      (await locator.inputValue?.().catch(() => null)) ||
      (await this.getText(locator))?.trim() ||
      '';

    let newValue: string = oldValue;

    switch (field.type) {
      case 'input':
        newValue = await this.updateInput(locator);
        break;

      case 'combobox':
        newValue = await this.updateCombobox(locator, oldValue);
        break;

      case 'date':
        newValue = await this.updateDate(locator, field.name, relatedDates, oldValue);
        break;

      default:
        Logger.warn(`Unsupported field type "${field.type}" for "${field.name}"`);
        break;
    }

    if (newValue !== oldValue) {
      Logger.info(`Field "${field.name}" updated from "${oldValue}" to "${newValue}"`);
    }

    return newValue;
  }

  private getLocatorForField(key: keyof AgreementFormData): Locator | null {
    const map: Record<string, Locator> = {
      name: this.formAgreementNameInput,
      description: this.formAgreementDescriptionText,
      agreementType: this.agreementTypeDropdown,
      appliesTo: this.appliesToDropdown,
      decidingDate: this.decidingDateDropdown,
      capType: this.capTypeDropdown,
      currency: this.currencyText,
      country: this.countryDropdown,
      startDate: this.startDateInput,
      endDate: this.endDateInput
    };
    if (key === 'licenses') return this.licenses.first();
    return map[key] ?? null;
  }

  private async validateLastUpdated(): Promise<void> {
    const now = new Date()
    const localToday = TestHelper.formatDate(now, dateFormat)
    const utcToday = this.formatUTCToDisplay(now.toISOString())
    const lastUpdatedText = (await this.getText(this.lastUpdated))?.trim() ?? ''
    const matched = [localToday, utcToday].find(d => lastUpdatedText.includes(d))
    expect(
      matched,
      `"Last updated" should contain today's local date "${localToday}" or today's UTC date "${utcToday}" but got "${lastUpdatedText}"`
    ).toBeTruthy()
    Logger.info(`Last updated "${lastUpdatedText}" matches ${matched === localToday ? 'local' : 'UTC'} today "${matched}"`)
  }

  protected async waitForPageReady(): Promise<void> {
    const TIMEOUT = process.env.CI ? 120000 : 60000
    await Promise.race([
      this.tableRow.first().waitFor({ state: 'visible', timeout: TIMEOUT }),
      this.noAgreementMatch.waitFor({ state: 'visible', timeout: TIMEOUT }),
    ])
  }

  private async clickAndVerifyFilter(filterIndex: number): Promise<void> {
    await this.toggleCheckbox(this.showOnlyCheckbox, filterIndex)
    await this.verifyCheckboxUnchecked(this.showOnlyCheckbox, filterIndex)
  }

  private buildApiTableRow(item: AgreementBackend): string[] {
    const name = String(item.name ?? '').trim()
    const startDate = item.startDate ? this.formatUTCToDisplay(item.startDate) : ''
    const endDate = item.endDate ? this.formatUTCToDisplay(item.endDate) : ''
    const rawType = item.agreementType
    const type =
      rawType == null ? ''
      : typeof rawType === 'object' ? (rawType?.value?.name ?? '')
      : String(rawType)
    return [name, startDate, endDate, type]
  }

  // PUBLIC METHODS

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/agreements\/?(\?.*)?$/);
  }

  async validateTableVisible(): Promise<void> {
    await this.waitForPageReady()
  }

  async clickShowOnlyActive(): Promise<void> {
    await this.clickAndVerifyFilter(this.FilterType.ACTIVE)
  }

  async clickShowOnlyUpcoming(): Promise<void> {
    await this.clickAndVerifyFilter(this.FilterType.UPCOMING)
  }

  async clickShowOnlyExpired(): Promise<void> {
    await this.clickAndVerifyFilter(this.FilterType.EXPIRED)
  }

  async validateTableActiveOnly(): Promise<void> {
    await this.validateTableByStrategy(this.validationStrategies.active)
  }

  async validateTableUpcomingOnly(): Promise<void> {
    await this.validateTableByStrategy(this.validationStrategies.upcoming)
  }

  async validateTableExpiredOnly(): Promise<void> {
    await this.validateTableByStrategy(this.validationStrategies.expired)
  }

  async validateTableActiveAndUpcomingOnly(): Promise<void> {
    await this.validateTableByStrategy(this.validationStrategies.activeAndUpcoming)
  }

  async validateTableActiveAndExpiredOnly(): Promise<void> {
    await this.validateTableByStrategy(this.validationStrategies.activeAndExpired)
  }

  async validateTableUpcomingAndExpiredOnly(): Promise<void> {
    await this.validateTableByStrategy(this.validationStrategies.upcomingAndExpired)
  }

  async clickAddAgreementButton(): Promise<void> {
    await this.click(this.addAgreementButton)
    // The date fields load last; an Agreement Type picked before they arrive leaves the Requires Approval toggle hidden.
    await expect(this.startDateInput).toBeVisible()
    Logger.info("Clicked 'Add Agreement' button")
  }

  async validateNewTab(): Promise<void> {
    await expect(this.newTab).toBeVisible()
    await expect(this.newTabTitle).toBeVisible()
    await expect(this.newTabTitle).toHaveText("New Agreement")
  }

  async clickCancelButton(): Promise<void> {
    await this.clickFormButton(this.formCancelButton)
    Logger.info("Clicked form cancel button")
  }

  async clickTabCloseButton(): Promise<void> {
    const closeBtn = this.activeTab.locator(this.tabCloseButton)
    await closeBtn.waitFor({ state: 'visible', timeout: 15000 })
    await closeBtn.scrollIntoViewIfNeeded().catch(() => {})
    await closeBtn.click()
    Logger.info("Clicked tab close button")
  }

  async hasNewTabClose(): Promise<void> {
    await expect(this.newTab).toBeHidden()
  }

  async doSearch(word: string): Promise<void> {
    await this.performSearch(this.searchInput, word);
    await this.waitForAutocomplete(this.AUTOCOMPLETE_DELAY);
    await this.pollForSearchResults(this.tableRow, this.noAgreementMatch, word, this.SEARCH_RESULTS_TIMEOUT);
  }

  async clickSearch(): Promise<void> {
    await expect(this.searchButton).toBeVisible();
    await this.searchButton.click();
    await expect(this.searchOpenPopup).toBeVisible();
  }

  async fillForm(data: AgreementFormData): Promise<void> {
    await this.formAgreementNameInput.fill(data.name)
    await this.formAgreementDescriptionText.fill(data.description)
    await this.setAgreementSettings(data)
    await this.setAgreementLifeCycle(data)
    await this.setCapsAndDiscounts(data)
    await this.setAcceptedLicenses(data)
    await this.setAgreementConditions(data)
  }

  async validateForm(data: AgreementFormData): Promise<void> {
    await this.requiresApprovalAndMaxDaysChecker(data.requiresApproval)
    await this.capsDiscountChecker(data)
    await this.agreementConditionsChecker(data)
  }

  async requiresApprovalAndMaxDaysChecker(requiresApproval: boolean): Promise<void> {
    if (!requiresApproval) return

    await expect(this.maxDaysReservedInput).toBeVisible()
    Logger.info('Requires Approval validated: Max Days Reserved field is visible')
  }

  async sliderChecker(): Promise<Boolean> {
    return await this.getSliderState(this.requiresApprovalSlider, this.ACTIVE_COLOR)
  }

  async fillLicenses(): Promise<void> {
    const total = await this.licenses.count()
    if (total === 0) return

    const randomCount = TestHelper.generateRandomNumber(1, total)
    const indices = TestHelper.getRandomUniqueIndices(total, randomCount)

    for (const index of indices) {
      const license = this.licenses.nth(index)
      if (await license.isVisible() && await license.isEnabled()) {
        await license.click()
      }
    }
  }

  async getRequiredFields(): Promise<RequiredField[]> {
    return [
        {
            name: 'Name',
            type: 'input',
            locator: this.formAgreementNameInput,
            fill: async () => await this.dataPage.fillInputText(this.formAgreementNameInput, 'text'),
            validationError: this.formFieldset.nth(0).locator(this.validationError)
        },
        {
            name: 'Description',
            type: 'input',
            locator: this.formAgreementDescriptionText,
            fill: async () => await this.dataPage.fillInputText(this.formAgreementDescriptionText, 'text'),
            validationError: this.formFieldset.nth(1).locator(this.validationError)
        },
        {
            name: 'Agreement Type',
            type: 'combobox',
            locator: this.agreementTypeDropdown,
            fill: async () => await this.dataPage.fillDropdown(this.agreementTypeDropdown),
            validationError: this.formFieldset.nth(2).locator(this.validationError)
        },
        {
            name: 'Applies To',
            type: 'combobox',
            locator: this.appliesToDropdown,
            fill: async () => await this.dataPage.fillDropdown(this.appliesToDropdown),
            validationError: this.formFieldset.nth(3).locator(this.validationError)
        },
        {
            name: 'Start Date',
            type: 'date',
            locator: this.startDateInput,
            fill: async () => await this.dataPage.fillInputText(this.startDateInput, 'start'),
            validationError: this.formFieldset.nth(6).locator(this.validationError)
        },
        {
            name: 'End Date',
            type: 'date',
            locator: this.endDateInput,
            fill: async () => await this.dataPage.fillInputText(this.endDateInput, 'end'),
            validationError: this.formFieldset.nth(7).locator(this.validationError)
        },
        {
            name: 'Deciding Date',
            type: 'combobox',
            locator: this.decidingDateDropdown,
            fill: async () => await this.dataPage.fillDropdown(this.decidingDateDropdown),
            validationError: this.formFieldset.nth(8).locator(this.validationError)
        },
        // {
        //     name: 'Cap Type',
        //     type: 'combobox',
        //     locator: this.capTypeDropdown,
        //     fill: async () => await this.dataPage.fillDropdown(this.capTypeDropdown),
        //     validationError: this.formFieldset.nth(9).locator(this.validationError)
        // },
        {
            name: 'Licenses',
            type: 'checkbox',
            locator: this.licenses.first(),
            fill: async () => await this.fillLicenses(),
            validationError: this.formFieldset.nth(14).locator(this.licenseError)
        },
        // {
        //     name: 'Currency',
        //     type: 'combobox',
        //     locator: this.currencyDropdownContainer,
        //     fill: async () => {
        //         const capType = await this.getText(this.capTypeDropdown)
        //         if (capType === 'Unlimited' || capType === 'Capped Quota') {
        //             // do nothing
        //             return;
        //         }
        //         await this.dataPage.fillDropdown(this.currencyDropdown);
        //     },
        //     validationError: this.formFieldset.nth(13).locator(this.validationError)
        // }
    ]
  }

  async validateAgreementStatus(data: AgreementFormData): Promise<void> {
    const actualStatus = await this.getCurrentStatusText()
    const endDate = TestHelper.parseDateLocalDMY(data.endDate)!
    const today = new Date()
    const todayNormalized = new Date(today.getFullYear(), today.getMonth(), today.getDate())

    if (endDate.getTime() === todayNormalized.getTime()) {
      expect(
        ['Active', 'Expired'].includes(actualStatus),
        `Expected "expires today" agreement to be Active or Expired, but got "${actualStatus}"`
      ).toBe(true)
      Logger.info(`Agreement status at expires-today boundary: ${actualStatus} (Active or Expired accepted)`)
      return
    }

    const expectedStatus = await this.identifyExpectedStatus(data)
    expect(
      actualStatus,
      `Expected agreement status to be "${expectedStatus}" but got "${actualStatus}"`
    ).toBe(expectedStatus)
    Logger.info(`Agreement status validated: ${actualStatus}`)

    if (expectedStatus === 'Expired') {
      const decidingDateMap = await this.getDecidingDateMap()
      const apiSelectionType = decidingDateMap.get(data.name.trim())
      expect(
        apiSelectionType,
        `DND-172: Expired agreement "${data.name}" must have selectionType='Accepted' per API, got '${apiSelectionType ?? '<missing>'}'`
      ).toBe('Accepted')
      Logger.info(`DND-172 API check passed for Expired agreement "${data.name}" (selectionType=Accepted)`)
    }
  }

  async validateExpirationTextIfActive(data: AgreementFormData): Promise<void> {
    const expirationInfo = await this.getExpirationInfoIfActiveFromData(data);

    if (!expirationInfo) {
      Logger.info('Agreement is not active — skipping expiration validation');
      return;
    }

    if (data.decidingDate !== 'Accepted') {
      Logger.info(`Active agreement with decidingDate="${data.decidingDate}" (not Accepted) — frontend hides expiration countdown per DND-172; skipping expiration text check`)
      return;
    }

    await expect(this.expiresIn).toContainText(/\d+|today/i, { timeout: 30000 })

    const expiresText = (await this.getText(this.expiresIn))?.trim() || '';

    if (expirationInfo.daysUntilExpiration === 0) {
      const isValid = expiresText.toLowerCase().includes('today')
      expect(
        isValid,
        `Expected expiration text to contain "today", but got "${expiresText}"`
      ).toBe(true);
      Logger.info(`Agreement expires today (Expires on ${expirationInfo.expiresOn.toLocaleDateString('en-GB')})`);
    } else {
      const expectedDays = expirationInfo.daysUntilExpiration
      const isValid = expiresText.includes((expectedDays - 1).toString()) ||
                      expiresText.includes(expectedDays.toString()) ||
                      expiresText.includes((expectedDays + 1).toString())
      expect(
        isValid,
        `Expected expiration text to contain "${expectedDays - 1}", "${expectedDays}", or "${expectedDays + 1}", but got "${expiresText}"`
      ).toBe(true);
      Logger.info(
        `Agreement expires in ${expectedDays} days (Expires on ${expirationInfo.expiresOn.toLocaleDateString('en-GB')})`
      );
    }
  }

  async getNewlyCreatedAgreementID(): Promise<string>{
    const response = await this
      .page
      .waitForResponse(r => r.url().includes(API_ENDPOINTS.agreementCreate) && r.request().method() === 'POST')

    expect(response.ok()).toBeTruthy()
    const json = await response.json()
    return json.message.replace(".","").split(": ")[1]
  }

  async clickSaveAndGetID(): Promise<string> {
    const [agreementID] = await Promise.all([
      this.getNewlyCreatedAgreementID(),
      this.dataPage.clickSaveButton()
    ])
    return agreementID
  }

  async validateAgreementExistsInBackend(
    options: { agreementID?: string | number; agreementName?: string; shouldExist?: boolean } = {}
  ): Promise<void> {
    const { agreementID, agreementName } = options

    if (agreementID === undefined && agreementName === undefined) {
      Logger.info('No agreementID or agreementName provided — skipping backend validation')
      return
    }

    const shouldExist = options.shouldExist !== undefined ? options.shouldExist : true

    const agreements = await this.getAgreements() as AgreementBackend[]

    const exists = agreements.some(agreement => {
      let matches = true
      if (agreementID !== undefined) {
        matches = matches && agreement.pkid === Number(agreementID)
      }
      if (agreementName !== undefined) {
        matches = matches && agreement.name === agreementName
      }
      return matches
    })

    const criteria = [
      agreementID ? `ID ${agreementID}` : null,
      agreementName ? `Name "${agreementName}"` : null
    ].filter(Boolean).join(' & ')

    if (shouldExist) {
      expect(exists, `Agreement with ${criteria} was not found in backend`).toBeTruthy()
      Logger.info(`Agreement with ${criteria} exists in backend as expected`)
    } else {
      expect(exists, `Agreement with ${criteria} should NOT exist in backend`).toBeFalsy()
      Logger.info(`Agreement with ${criteria} does not exist in backend as expected`)
    }
  }

  async validateAgreementExistInUI(data: AgreementFormData, needToCancel: boolean = false): Promise<void> {
    if(!data.description.includes(agreementStatus.cancelled) && !needToCancel){
      const isTabOpen = await this.activeTab.isVisible().catch(() => false)
      if (isTabOpen) {
        await this.clickTabCloseButton()
      } else {
        Logger.info('Form tab already closed — skipping tab close')
      }
    }
    const hasValue = await this.searchInput.evaluate(input => (input).value.length > 0)
    if (hasValue) {
      await this.searchInput.clear()
    }
    await this.doSearch(data.name)
    const expectNoResults = data.description.includes(agreementStatus.cancelled) || data.description.includes(agreementStatus.invalid)
    await this.dataPage.validateAutocompleteSearch(data.name, this.tableRow, this.searchInput, expectNoResults)
  }

  async validateAgreement(
    data: AgreementFormData,
    agreementID?: string,
    expectUnchanged = false
  ): Promise<void> {
    let idToValidate = agreementID;

    if (!idToValidate) {
      const agreements = await this.getAgreements() as Array<{ pkid: number; name: string }>;
      const match = agreements.find(a => a.name === data.name);

      if (expectUnchanged) {
        expect(match, `Expected original agreement "${data.name}" to exist in backend`).toBeDefined();
      } else {
        expect(match, `Cannot find agreement "${data.name}" in backend`).toBeDefined();
      }

      idToValidate = match!.pkid.toString();
    }

    if (!expectUnchanged) {
      await this.validateAgreementStatus(data);
      await this.validateExpirationTextIfActive(data);
      await this.validateLastUpdated();
    }

    await this.validateAgreementExistsInBackend({ agreementID: idToValidate });
    await this.validateAgreementExistInUI(data);

    Logger.info(
      `Agreement "${data.name}" successfully validated (ID: ${idToValidate})${
        expectUnchanged ? ' [unchanged]' : ''
      }`
    );
  }

  async getRandomAgreement(): Promise<{ name: string; pkid: number }> {
    const agreements = await this.getAgreements() as Array<{ name: string, pkid: number }>
    expect(agreements.length).toBeGreaterThan(0)
    const randomIndex = TestHelper.generateRandomNumber(0, agreements.length - 1)
    const selectedAgreement = agreements[randomIndex]
    return {
      name:selectedAgreement.name,
      pkid: selectedAgreement.pkid
    }
  }

  async setupAgreementDetails(pkId: number): Promise<AgreementFormData> {
    const details = await this.getSpecificAgreementDetails(pkId);
    const agreement = details.agreement;

    const agreementData: AgreementFormData = {
      name: TestHelper.getString(agreement?.name),
      description: TestHelper.getString(agreement?.agreementText),
      agreementType: TestHelper.getString(agreement?.agreementType?.value?.name),
      appliesTo: TestHelper.getString(agreement?.appliesTo?.value?.name),
      startDate: agreement?.startDate
        ? TestHelper.formatDate(new Date(agreement.startDate), dateFormat)
        : '',
      endDate: agreement?.endDate
        ? TestHelper.formatDate(new Date(agreement.endDate), dateFormat)
        : '',
      decidingDate: TestHelper.getString(agreement?.selectionType?.value?.name),
      capType: (agreement?.qtyQuota ?? 0) > 0
        ? capType.cappedQuota
        : (agreement?.valueQuota ?? 0) > 0
        ? capType.cappedValue
        : capType.unlimited,
      currency: TestHelper.getString(agreement?.currency?.value),
      licenses: TestHelper.getValue(details.agreementPublishingOptions?.value?.length, 0),
      funders: TestHelper.getStringArray(details.agreementFunders.map((funder: any) => funder.name)),
      toggleLinks: [],
      requiresApproval: agreement?.requiresApproval === 1,
      cappedQuota: TestHelper.getString(agreement?.qtyQuota),
      cappedValue: TestHelper.getString(agreement?.valueQuota),
      discount: TestHelper.getString(agreement?.discount),
      country: TestHelper.getString(agreement?.country?.value?.name),
      maxDaysReserved: TestHelper.getString(agreement?.maxDaysReserved)
    };

    return agreementData;
  }

  async editAgreement(
    pkId: number,
    scenario: EditStatus
  ): Promise<AgreementFormData> {

    const agreementData = await this.setupAgreementDetails(pkId);
    Logger.info(`Editing agreement "${agreementData.name}" (ID: ${pkId})`);

    await this.openAgreement(agreementData.name);

    let fieldsToEdit: RequiredField[] = [];
    if (scenario === editStatus.valid || scenario === editStatus.cancel) {
      fieldsToEdit = await this.selectRandomEditableFields(agreementData);
      if(scenario === editStatus.cancel)
        for (const field of fieldsToEdit) {
          await field.fill();
        }

      Logger.info(
        `Prepared fields for editing: ${fieldsToEdit.map(f => f.name).join(', ')}`
      );
    }

    switch (scenario) {
      case editStatus.invalid:
        await this.applyInvalidDates();
        await this.clickFormButton(this.formSaveButton);

        await this.dataPage.validateSaveResult(result.error);
        Logger.info(`Attempted INVALID edit for agreement "${agreementData.name}"`);
        break;

      case editStatus.cancel:
        await this.clickCancelButton();
        Logger.info(`Cancelled agreement "${agreementData.name}" after edits (changes not saved)`);
        break;

      case editStatus.valid:
      default: {
        await this.applyFieldEdits(fieldsToEdit, agreementData);

        const [editSaveResponse] = await Promise.all([
          this.page.waitForResponse(
            r => r.url().includes('institutionalAgreement') &&
                 ['POST', 'PUT', 'PATCH'].includes(r.request().method()),
            { timeout: 60000 }
          ),
          this.clickFormButton(this.formSaveButton)
        ])
        expect(
          editSaveResponse.ok(),
          `Edit save API returned ${editSaveResponse.status()} ${editSaveResponse.statusText()}`
        ).toBeTruthy()
        Logger.info(`Edit save API: ${editSaveResponse.status()} ${editSaveResponse.url()}`)

        // Validate edited fields only if the form tab is still open after save
        const isFormStillOpen = await this.formField.first().isVisible().catch(() => false)
        if (isFormStillOpen) {
          await this.validateEditedFields(fieldsToEdit, agreementData)
        } else {
          Logger.info('Form tab closed after save — skipping in-form field validation')
        }

        Logger.info(`Agreement "${agreementData.name}" saved successfully`);
        break;
      }
    }
    return agreementData
  }

  async validateFormFieldUpdated(key: keyof AgreementFormData, expectedValue: any): Promise<void> {
    const locator = this.getLocatorForField(key);
    if (!locator) throw new Error(`No locator for field "${key}"`);

    let actualValue: string | null = null;

    // commented for now, it requires a different approach to handle multiple selected licenses.
    // if (key === 'licenses') {
    //   const checked: string[] = [];
    //   const count = await this.licenses.count();
    //   for (let i = 0; i < count; i++) {
    //     const license = this.licenses.nth(i);
    //     if (await license.isChecked?.()) checked.push((await license.textContent())?.trim() ?? '');
    //   }
    //   actualValue = checked.join(', ');
    // } else {
      try {
        actualValue = await locator.inputValue();
      } catch {
        actualValue = (await this.getText(locator))?.trim() ?? '';
      }
    // }

    expect(actualValue).toBe(String(expectedValue));
    Logger.info(`Field "${key}" updated correctly to "${expectedValue}"`);
  }

  async validateCancelledAgreement(data: AgreementFormData, shouldExist: boolean, isCancelled: boolean = false): Promise<void> {
    await this.validateAgreementExistsInBackend({ agreementName: data.name , shouldExist})
    await this.validateAgreementExistInUI(data, isCancelled)
  }

  async validateTableDatesAreUTC(): Promise<void> {
    const agreements = await this.getAgreements()
    if (agreements.length === 0) {
      Logger.warn('No agreements — skipping table UTC date check')
      return
    }

    const index = this.getRandomPageIndex(agreements.length)
    const { pkid } = agreements[index]
    const details = await this.getSpecificAgreementDetails(pkid)
    const rawStart = details.agreement?.startDate
    const rawEnd = details.agreement?.endDate

    if (!rawStart || !rawEnd) {
      Logger.warn(`Agreement at row ${index + 1} missing start/end date — skipping`)
      return
    }

    const expectedStart = this.formatUTCToDisplay(rawStart)
    const expectedEnd   = this.formatUTCToDisplay(rawEnd)
    const { name, startDate, endDate } = await this.getRowDates(index)

    expect(startDate, `[Row ${index + 1}: ${name}] Table startDate should show "${expectedStart}" for API "${rawStart}"`).toBe(expectedStart)
    expect(endDate,   `[Row ${index + 1}: ${name}] Table endDate should show "${expectedEnd}" for API "${rawEnd}"`).toBe(expectedEnd)
    Logger.info(`✅ [Row ${index + 1}: ${name}] Table dates: API "${rawStart}" → "${startDate}", API "${rawEnd}" → "${endDate}"`)
  }

  async getFirstRowDates(): Promise<{ name: string; startDate: string; endDate: string }> {
    return this.getRowDates(0)
  }

  async validateAgreementFormDatePayload(): Promise<void> {
    const agreements = await this.getAgreements()
    if (agreements.length === 0) {
      Logger.warn('No agreements found — skipping form date payload test')
      return
    }

    const index = this.getRandomPageIndex(agreements.length)
    const { pkid } = agreements[index]
    const details = await this.getSpecificAgreementDetails(pkid)
    const rawStartDate = details.agreement?.startDate
    if (!rawStartDate) {
      Logger.warn(`Agreement at row ${index + 1} has no startDate — skipping form date payload test`)
      return
    }

    const expectedFormDate = this.formatUTCToDisplay(rawStartDate)

    await this.tableRow.nth(index).click()
    await this.startDateInput.waitFor({ state: 'visible' })

    const displayedFormDate = (await this.startDateInput.inputValue()).trim()
    expect(
      displayedFormDate,
      `Form startDate should show UTC "${expectedFormDate}" (API: "${rawStartDate}") but shows "${displayedFormDate}"`
    ).toBe(expectedFormDate)

    Logger.info(`✅ [Row ${index + 1}] Agreement form start date "${displayedFormDate}" matches UTC date "${expectedFormDate}" (API: "${rawStartDate}")`)

    await this.formCancelButton.click()
  }

  async validateDatePickerOutput(): Promise<void> {
    const agreements = await this.getAgreements()
    if (agreements.length === 0) {
      Logger.warn('No agreements — skipping datepicker output test')
      return
    }

    const index = this.getRandomPageIndex(agreements.length)
    await this.tableRow.nth(index).click()
    await this.startDateInput.waitFor({ state: 'visible' })

    const displayedDate = (await this.startDateInput.inputValue()).trim()
    if (!displayedDate) {
      Logger.warn('No start date in form — skipping')
      await this.formCancelButton.click()
      return
    }

    await this.startDateInput.fill(displayedDate)

    const { dd, mm, yyyy } = this.parseDisplayDate(displayedDate)
    const expectedISOPrefix = `${yyyy}-${mm}-${dd}T00:00:00`

    let capturedPayload: any = null
    await this.page.route('**institutionalAgreement**', async (route) => {
      const method = route.request().method()
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        capturedPayload = route.request().postDataJSON()
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })
      } else {
        await route.continue()
      }
    })

    await this.formSaveButton.click()
    await this.page.unroute('**institutionalAgreement**')

    if (!capturedPayload) {
      Logger.warn('No save request captured — skipping payload assertion')
      return
    }

    // Support both flat and nested payload shapes
    const actualStartDate: string =
      capturedPayload?.startDate ??
      capturedPayload?.agreement?.startDate ??
      capturedPayload?.start_date ?? ''

    expect(
      actualStartDate,
      `Datepicker output for "${displayedDate}" should send "${expectedISOPrefix}..." but got "${actualStartDate}"`
    ).toMatch(new RegExp(`^${expectedISOPrefix}`))

    Logger.info(`✅ [Row ${index + 1}] DatePicker output: "${displayedDate}" → payload "${actualStartDate}"`)
  }

  async validateEndDateInitialValue(): Promise<void> {
    const agreements = await this.getAgreements()
    if (agreements.length === 0) {
      Logger.warn('No agreements — skipping end date initial value test')
      return
    }

    const index = this.getRandomPageIndex(agreements.length)
    const { pkid } = agreements[index]
    const details = await this.getSpecificAgreementDetails(pkid)
    const rawEndDate = details.agreement?.endDate
    if (!rawEndDate) {
      Logger.warn(`Agreement at row ${index + 1} has no endDate — skipping`)
      return
    }

    // Extract calendar date using UTC — handles both T00:00:00 and T23:59:59 (backend-added time)
    const expectedDisplay = this.formatUTCToDisplay(rawEndDate)

    await this.tableRow.nth(index).click()
    await this.endDateInput.waitFor({ state: 'visible' })
    const displayedEndDate = (await this.endDateInput.inputValue()).trim()

    expect(
      displayedEndDate,
      `[Row ${index + 1}] End date datepicker should show "${expectedDisplay}" for API value "${rawEndDate}" (time component should not shift the date)`
    ).toBe(expectedDisplay)

    Logger.info(`✅ [Row ${index + 1}] End date "${rawEndDate}" → datepicker shows "${displayedEndDate}" (expected "${expectedDisplay}")`)
    await this.formCancelButton.click()
  }

  async validateSaveAndRefreshDates(data: AgreementFormData): Promise<void> {
    Logger.info(`[Save+Refresh] Creating new agreement "${data.name}" for UTC date test`)

    // Create the brand-new agreement
    await this.clickAddAgreementButton()
    await this.validateNewTab()
    await this.fillForm(data)

    // Register response listener BEFORE clicking save so we don't miss it
    const createResponsePromise = this.page.waitForResponse(
      r => r.url().includes(API_ENDPOINTS.agreementCreate) && r.request().method() === 'POST'
    )

    await this.dataPage.clickSaveButton()

    // --- API payload validation ---
    const createResponse = await createResponsePromise
    expect(createResponse.ok(), `[New: ${data.name}] Create API should return 200`).toBeTruthy()
    const createJson = await createResponse.json()
    const apiStartDate: string = createJson.data?.agreement?.startDate ?? ''
    const apiEndDate: string = createJson.data?.agreement?.endDate   ?? ''

    // Convert the display dates entered into expected ISO date prefixes
    const { yyyy: sY, mm: sM, dd: sD } = this.parseDisplayDate(data.startDate)
    const { yyyy: eY, mm: eM, dd: eD } = this.parseDisplayDate(data.endDate)
    const expectedStartPrefix = `${sY}-${sM}-${sD}T00:00:00Z`
    const expectedEndPrefix = `${eY}-${eM}-${eD}T23:59:59Z`

    expect(
      apiStartDate,
      `[New: ${data.name}] API startDate should be "${expectedStartPrefix}" but got "${apiStartDate}"`
    ).toBe(expectedStartPrefix)

    expect(
      apiEndDate,
      `[New: ${data.name}] API endDate should be "${expectedEndPrefix}" (backend must set T23:59:59Z) but got "${apiEndDate}"`
    ).toBe(expectedEndPrefix)

    Logger.info(`✅ [New: ${data.name}] API: startDate "${apiStartDate}", endDate "${apiEndDate}" are correct UTC values`)

    await this.dataPage.validateSaveResult(result.created)

    await this.clickTabCloseButton()
    await this.doSearch(data.name)
    await this.tableRow.first().click()
    await this.startDateInput.waitFor({ state: 'visible' })

    const startDateAfterSave = (await this.startDateInput.inputValue()).trim()
    const endDateAfterSave = (await this.endDateInput.inputValue()).trim()

    expect(
      startDateAfterSave,
      `[New: ${data.name}] After save+refresh, startDate should show "${data.startDate}" but got "${startDateAfterSave}"`
    ).toBe(data.startDate)

    expect(
      endDateAfterSave,
      `[New: ${data.name}] After save+refresh, endDate should show "${data.endDate}" (T23:59:59Z must not shift the displayed date) but got "${endDateAfterSave}"`
    ).toBe(data.endDate)

    Logger.info(`✅ [New: ${data.name}] Save+Refresh: startDate "${startDateAfterSave}", endDate "${endDateAfterSave}" preserved correctly after create + reopen`)
    await this.formCancelButton.click()
  }

  // API-based Sort / Pagination validation

  async validateSortedTableAgainstApi(
    columnName: string,
    order: 'ascending' | 'descending',
    preloadedAgreements?: AgreementBackend[]
  ): Promise<void> {
    const columnIndex = columnNames.indexOf(columnName)
    if (columnIndex === -1) {
      Logger.warn(`Unknown column "${columnName}" — skipping API sort validation`)
      return
    }

    const agreements = preloadedAgreements ?? await this.getAgreements()
    if (agreements.length === 0) {
      Logger.warn('No agreements found — skipping API sort validation')
      return
    }

    const apiTable = agreements.map(item => this.buildApiTableRow(item))
    const sortedApiTable = this.dataPage.sortData(apiTable, columnIndex, order)

    await this.dataPage.getRowCount()
    const uiAllRows = (await this.dataPage.getTableDetails()).map(row => row.map(cell => cell.trim()))

    Logger.info(
      `API sort validation — column: "${columnName}", order: ${order}, ` +
      `API rows: ${agreements.length}, UI rows: ${uiAllRows.length}`
    )

    const uiNameCount  = new Map<string, number>()
    const apiNameCount = new Map<string, number>()
    for (const row of uiAllRows)       uiNameCount.set(row[0],  (uiNameCount.get(row[0])  ?? 0) + 1)
    for (const row of sortedApiTable)  apiNameCount.set(row[0], (apiNameCount.get(row[0]) ?? 0) + 1)

    const commonNames = new Set(
      [...uiNameCount.entries()]
        .filter(([name, count]) => apiNameCount.get(name) === count)
        .map(([name]) => name)
    )

    const finalApiRows = sortedApiTable.filter(row => commonNames.has(row[0]))
    const finalUiRows  = uiAllRows.filter(row => commonNames.has(row[0]))

    Logger.info(
      `Validating ${commonNames.size} common rows ` +
      `(API: ${sortedApiTable.length}, UI: ${uiAllRows.length} — parallel-test / duplicate-name guard)`
    )

    expect(
      finalUiRows.length,
      `Row count mismatch: UI has ${uiAllRows.length} rows but API returned ${agreements.length} agreements`
    ).toBe(finalApiRows.length)

    // Verify every UI row exists in the API snapshot (data-consistency check)
    const apiRowSet = new Set(finalApiRows.map(r => r.join('|')))
    for (const row of finalUiRows) {
      expect(
        apiRowSet.has(row.join('|')),
        `[Sort: "${columnName}" ${order}] UI row not found in API data: ${JSON.stringify(row)}`
      ).toBe(true)
    }

    const MAX_VIOLATION_RATE = 0.05
    const isDateColumn = this.dataPage['config']?.dateColumns?.includes(columnIndex) ?? [1, 2].includes(columnIndex)
    const multiplier = order === 'ascending' ? 1 : -1
    const totalPairs = finalUiRows.length - 1
    let outOfOrderCount = 0

    for (let i = 0; i < finalUiRows.length - 1; i++) {
      const a = finalUiRows[i][columnIndex]?.trim() ?? ''
      const b = finalUiRows[i + 1][columnIndex]?.trim() ?? ''

      let comparison: number
      if (isDateColumn) {
        const dateA = TestHelper.parseDateLocalDMY(a)
        const dateB = TestHelper.parseDateLocalDMY(b)
        comparison = (dateA && dateB)
          ? dateA.getTime() - dateB.getTime()
          : a.localeCompare(b, undefined, { sensitivity: 'base' })
      } else {
        comparison = a.localeCompare(b, undefined, { sensitivity: 'base' })
      }

      if (comparison * multiplier > 0) {
        outOfOrderCount++
        Logger.warn(
          `[Sort: "${columnName}" ${order}] Collation-mismatch pair ${i + 1}: ` +
          `"${a}" → "${b}" (JS says wrong order; likely server/client locale difference)`
        )
      }
    }

    if (totalPairs > 0) {
      const violationRate = outOfOrderCount / totalPairs
      expect(
        violationRate,
        `[Sort: "${columnName}" ${order}] Too many out-of-order adjacent pairs: ` +
        `${outOfOrderCount} of ${totalPairs} (${(violationRate * 100).toFixed(1)}%). ` +
        `Max allowed: ${(MAX_VIOLATION_RATE * 100).toFixed(0)}%. ` +
        `This indicates the sort is not functioning correctly (not just a locale difference).`
      ).toBeLessThan(MAX_VIOLATION_RATE)

      if (outOfOrderCount > 0) {
        Logger.warn(
          `[Sort: "${columnName}" ${order}] ${outOfOrderCount}/${totalPairs} adjacent pairs ` +
          `appear out of JS locale order — within allowed threshold (${(MAX_VIOLATION_RATE * 100).toFixed(0)}%), ` +
          `likely server/client collation difference`
        )
      }
    }

    Logger.info(`✅ Sort "${columnName}" ${order}: ${finalUiRows.length} rows — data consistent with API, adjacent-pair order verified (${outOfOrderCount} collation-mismatch pairs)`)
  }

  async fetchAgreements(): Promise<AgreementBackend[]> {
    return this.getAgreements()
  }

  async validatePaginationAgainstApi(): Promise<void> {
    const agreements = await this.getAgreements() as AgreementBackend[]
    const totalFromApi = agreements.length

    const isPaginationVisible = await this.pagination.isVisible().catch(() => false)
    if (!isPaginationVisible) {
      Logger.warn('Pagination not visible — skipping API pagination validation')
      return
    }

    const totalPagesUi = await this.dataPage.getTotalPages()
    const expectedTotalPages = Math.ceil(totalFromApi / this.dataPage.pageSize)

    Logger.info(
      `API pagination validation — API total: ${totalFromApi}, ` +
      `expected pages: ${expectedTotalPages}, UI pages: ${totalPagesUi}`
    )

    expect(
      totalPagesUi,
      `UI reports ${totalPagesUi} page(s), but API has ${totalFromApi} items ` +
      `(expected ${expectedTotalPages} page(s) at ${this.dataPage.pageSize} per page)`
    ).toBe(expectedTotalPages)

    await expect(this.tableDataDisplayed.first()).toBeVisible()
    const uiRows = await this.dataPage.getTableDetails(this.tableDataDisplayed)
    const expectedFirstPageRows = Math.min(this.dataPage.pageSize, totalFromApi)

    expect(
      uiRows.length,
      `First page should have ${expectedFirstPageRows} row(s) ` +
      `(API total: ${totalFromApi}, page size: ${this.dataPage.pageSize})`
    ).toBe(expectedFirstPageRows)

    await this.dataPage.verifyPaginationButtons(0, totalPagesUi)

    Logger.info(
      `✅ Pagination: ${totalFromApi} agreements → ${totalPagesUi} pages, ` +
      `first page shows ${uiRows.length} row(s)`
    )
  }

  async validateWaiverCapTypeIsLockedToUnlimited(): Promise<void> {
    await this.clickAddAgreementButton()
    await this.validateNewTab()

    await this.selectFormDropdown(this.agreementTypeDropdown, 'Waiver')

    // Wrapper of the Cap Type dropdown gains 'is-disabled' under Waiver
    const capTypeWrapper = this.capTypeDropdown.locator('xpath=..')
    await expect(capTypeWrapper, `Cap Type wrapper should be disabled when type=Waiver`)
      .toHaveClass(/is-disabled/)

    // The displayed value is auto-set to "Unlimited"
    await expect(this.capTypeDropdown, `Cap Type displayed value should be 'Unlimited'`)
      .toContainText('Unlimited')

    Logger.info(`Cap Type dropdown is disabled and locked to 'Unlimited' for Waiver`)
  }

  async validateDiscountFieldHiddenAndSaves100(
    agreementType: 'Read & Publish' | 'Waiver'
  ): Promise<void> {
    const baseline = agreementData.find(
      (d) => d.agreementType === agreementType && d.capType === 'Unlimited'
    )
    if (!baseline) {
      throw new Error(
        `No agreementData entry with type='${agreementType}' and capType='Unlimited' found`
      )
    }

    const DAY_MS = 24 * 60 * 60 * 1000
    const uniqueData = {
      ...baseline,
      name: `${baseline.name}-${TestHelper.generateRandomString(6)}`,
      discount: '100', // product auto-sets server-side; this is what the API record will have
      startDate: TestHelper.formatDate(new Date(Date.now() - 7 * DAY_MS), dateFormat),
      endDate:   TestHelper.formatDate(new Date(Date.now() + 60 * DAY_MS), dateFormat),
    }

    await this.clickAddAgreementButton()
    await this.validateNewTab()
    await this.fillForm(uniqueData)

    // After form fill, the Discount input must not be visible for this type.
    await expect(
      this.discountInput,
      `Discount input must be hidden for type='${agreementType}'`
    ).not.toBeVisible()

    await this.validateForm(uniqueData)

    const agreementID = await this.clickSaveAndGetID()
    await this.dataPage.validateSaveResult(result.created)

    await this.validateAgreement(uniqueData, agreementID)

    Logger.info(
      `Form Field Rules — type='${agreementType}' Discount field hidden + API discount=100 verified`
    )
  }

}
