import { test, expect } from '../src/fixtures/base.fixture';
import { Logger } from '../src/utils/logger';
import { TestHelper } from '../src/helpers/TestHelper';
import { columnNames, orderBy } from 'src/data/testData';
import agreementData from '../src/test-data/agreementData.json';
import { dateFormat, agreementStatus, result, editStatus } from 'src/data/testData';

test.describe('Agreement Manager Tests', () => {
  test.beforeEach(async ({ dashboardPage, agreementManagerPage }) => {
    Logger.info('Starting test setup')
    await dashboardPage.navigateWithAuth()
    await dashboardPage.verifyHomePageLoaded()
    Logger.info('Dashboard Page loaded successfully')

    await dashboardPage.navigateToAgreementManagerPage()
    await agreementManagerPage.validateTableVisible()
    Logger.info('Agreement Manager Page loaded successfully')
  });

  test.describe('Filter Agreements', () => {
    test('Validate table show active only', { tag: '@AM-001' }, async ({ agreementManagerPage }) => {
      Logger.info('Test: Validate table show active only')
      await agreementManagerPage.clickShowOnlyUpcoming()
      await agreementManagerPage.clickShowOnlyExpired()
      await agreementManagerPage.validateTableActiveOnly()
      Logger.info('Test completed successfully')
    })

    test('Validate table show upcoming only', { tag: '@AM-002' }, async ({ agreementManagerPage }) => {
      Logger.info('Test: Validate table show upcoming only')
      await agreementManagerPage.clickShowOnlyActive()
      await agreementManagerPage.clickShowOnlyExpired()
      await agreementManagerPage.validateTableUpcomingOnly()
      Logger.info('Test completed successfully')
    })

    test('Validate table show expired only', { tag: '@AM-003' }, async ({ agreementManagerPage }) => {
      Logger.info('Test: Validate table show expired only')
      await agreementManagerPage.clickShowOnlyUpcoming()
      await agreementManagerPage.clickShowOnlyActive()
      await agreementManagerPage.validateTableExpiredOnly()
      Logger.info('Test completed successfully')
    })

    test('Validate table show active and upcoming only', { tag: '@AM-004' }, async ({ agreementManagerPage }) => {
      test.slow()
      Logger.info('Test: Validate table show active and upcoming only')
      await agreementManagerPage.clickShowOnlyExpired()
      await agreementManagerPage.validateTableActiveAndUpcomingOnly()
      Logger.info('Test completed successfully')
    })

    test('Validate table show active and expired only', { tag: '@AM-005' }, async ({ agreementManagerPage }) => {
      test.slow()
      Logger.info('Test: Validate table show active and expired only')
      await agreementManagerPage.clickShowOnlyUpcoming()
      await agreementManagerPage.validateTableActiveAndExpiredOnly()
      Logger.info('Test completed successfully')
    })

    test('Validate table show upcoming and expired only', { tag: '@AM-006' }, async ({ agreementManagerPage }) => {
      Logger.info('Test: Validate table show upcoming and expired only')
      await agreementManagerPage.clickShowOnlyActive()
      await agreementManagerPage.validateTableUpcomingAndExpiredOnly()
      Logger.info('Test completed successfully')
    })
  })
  
  test.describe('Search Agreements', () => {
    test('Do search and validate autocomplete no result', { tag: '@AM-007' }, async ({ agreementManagerPage }) => {
      Logger.info('Test: Search and validate autocomplete')
      const searchTerm = 'testtest'
      await agreementManagerPage.clickSearch()
      await agreementManagerPage.doSearch(searchTerm)
      await agreementManagerPage.dataPage.validateAutocompleteSearch(undefined, undefined, undefined, true)
      Logger.info('Test completed successfully')
    })
  })
  
  test.describe('Add Agreement', () => {
    for (const [index, agreement] of agreementData.entries()) {
      const testId = `AM-${String(8 + index).padStart(3, '0')}`
      const milliseconds_in_a_day = 24 * 60 * 60 * 1000
      const activeStartDate = 7 * milliseconds_in_a_day
      const activeEndDate = 60 * milliseconds_in_a_day
      const expiredStartDate = 60 * milliseconds_in_a_day
      const expiredEndDate = 20 * milliseconds_in_a_day
      const upcomingStartDate = 7 * milliseconds_in_a_day
      const upcomingEndDate = 40 * milliseconds_in_a_day
      const invalidStartDate = 7 * milliseconds_in_a_day
      const invalidEndDate = 7 * milliseconds_in_a_day
      const expiresTodayStartDate = 7 * milliseconds_in_a_day
      test(`Fill agreement form - ${agreement.description}`, { tag: `@${testId}` }, async ({ agreementManagerPage }) => {
        test.slow()
        Logger.info(`Test: Fill agreement form - ${agreement.description}`)

        await agreementManagerPage.clickAddAgreementButton()
        await agreementManagerPage.validateNewTab()

        let uniqueData = {
          ...agreement,
          name: `${agreement.name}-${TestHelper.generateRandomString(6)}`
        }

        type DateOffset = { start: number; end: number }

        const statusDateMap: Record<string, DateOffset> = {
          [agreementStatus.active]: { start: -activeStartDate, end: activeEndDate },
          [agreementStatus.expired]: { start: -expiredStartDate, end: -expiredEndDate },
          [agreementStatus.upcoming]: { start: upcomingStartDate, end: upcomingEndDate },
          [agreementStatus.invalid]: { start: invalidStartDate, end: -invalidEndDate },
          [agreementStatus.expirestoday]: { start: -expiresTodayStartDate,  end: 0 },
        }

        // Find the first matching status in the description
        const matchedStatus = Object.keys(statusDateMap).find(status =>
          agreement.description.includes(status)
        )

        if (matchedStatus) {
          const offsets = statusDateMap[matchedStatus]

          uniqueData = {
            ...uniqueData,
            startDate: TestHelper.formatDate(new Date(Date.now() + offsets.start), dateFormat),
            endDate: TestHelper.formatDate(new Date(Date.now() + offsets.end), dateFormat)
          }

          Logger.info(`Applied ${matchedStatus} date overrides`)
        }

        Logger.info(`Filling form with agreement name: ${uniqueData.name}`)
        await agreementManagerPage.fillForm(uniqueData)
        await agreementManagerPage.validateForm(uniqueData)
        
        const isCancelled = agreement.description.includes(agreementStatus.cancelled)
        const isX = agreement.description.includes(agreementStatus.x)
        const isInvalid = agreement.description.includes(agreementStatus.invalid)

        switch (true) {
          case isCancelled:
            if (isX) {
              await agreementManagerPage.clickTabCloseButton()
            } else {
              await agreementManagerPage.clickCancelButton()
            }
            await agreementManagerPage.validateCancelledAgreement(uniqueData, false)
            Logger.info('Agreement has been cancelled')
            break
          case isInvalid:
            await agreementManagerPage.dataPage.clickSaveButton()
            await agreementManagerPage.dataPage.validateSaveResult(result.error)
            await agreementManagerPage.validateAgreementExistsInBackend({ agreementName: uniqueData.name, shouldExist: false })
            await agreementManagerPage.validateAgreementExistInUI(uniqueData)
            Logger.info('Agreement with invalid dates has not been saved')
            break
          default:
            const agreementID = await agreementManagerPage.clickSaveAndGetID()
            await agreementManagerPage.dataPage.validateSaveResult(result.created)
            await agreementManagerPage.validateAgreement(uniqueData, agreementID)
            Logger.info('Agreement has been saved')
            break
        }
        Logger.info('Test completed successfully')
      })
    }
  })

  test.describe('Form Field Rules', () => {
    test(`Waiver type — Cap Type dropdown is disabled and locked to 'Unlimited'`, { tag: '@AM-024' }, async ({ agreementManagerPage }) => {
      Logger.info('Test: Waiver type Cap Type disabled + locked to Unlimited')
      await agreementManagerPage.validateWaiverCapTypeIsLockedToUnlimited()
      Logger.info('Test completed successfully')
    })

    test(`Read & Publish type — Discount field is hidden, saves with discount=100`, { tag: '@AM-025' }, async ({ agreementManagerPage }) => {
      test.slow()
      Logger.info('Test: Read & Publish Discount field hidden + API discount=100')
      await agreementManagerPage.validateDiscountFieldHiddenAndSaves100('Read & Publish')
      Logger.info('Test completed successfully')
    })

    test(`Waiver type — Discount field is hidden, saves with discount=100`, { tag: '@AM-026' }, async ({ agreementManagerPage }) => {
      test.slow()
      Logger.info('Test: Waiver Discount field hidden + API discount=100')
      await agreementManagerPage.validateDiscountFieldHiddenAndSaves100('Waiver')
      Logger.info('Test completed successfully')
    })
  })

  test.describe('Sort Agreements', () => {
    const sortIdMap: Record<string, string> = {
      'Name|ascending': 'AM-027',  'Name|descending': 'AM-028',
      'Start date|ascending': 'AM-029',  'Start date|descending': 'AM-030',
      'End date|ascending': 'AM-031',  'End date|descending': 'AM-032',
      'Type|ascending': 'AM-033',  'Type|descending': 'AM-034',
    }
    for (const order of orderBy) {
      for (const column of columnNames) {
        const testId = sortIdMap[`${column}|${order}`]
        test(`Sort by ${column} - ${order}`, { tag: `@${testId}` }, async ({ agreementManagerPage }) => {
          test.slow()
          Logger.info(`Test: Sort by ${column} - ${order}`)

          await agreementManagerPage.dataPage.sortColumn(column, order as 'ascending' | 'descending')
          Logger.info('Sort applied')

          await agreementManagerPage.validateSortedTableAgainstApi(column, order as 'ascending' | 'descending')
          Logger.info('Test completed successfully')
        })
      }
    }
  })

  test.describe('Pagination', () => {
    test('Validate pagination count and buttons against API', { tag: '@AM-035' }, async ({ agreementManagerPage }) => {
      test.slow()
      Logger.info('Test: Validate pagination count and buttons against API')
      await agreementManagerPage.validatePaginationAgainstApi()
      Logger.info('Test completed successfully')
    })
  })
  
  test.describe('Required Fields Validation', () => {
    // Test ID assignment: filledCount 0..8 → AM-036..AM-044.
    [0, 1, 2, 3, 4, 5, 6, 7, 8].forEach(filledCount => {
      const testId = `AM-${String(36 + filledCount).padStart(3, '0')}`
      test(`Validate journal with ${filledCount} filled required field`, { tag: `@${testId}` }, async ({ agreementManagerPage }) => {
        Logger.info(`Test: Agreement Form Required Field`)
        await agreementManagerPage.clickAddAgreementButton()
        await agreementManagerPage.validateNewTab()

        // WAIT for required fields to render
        const fields = await agreementManagerPage.getRequiredFields()
        for (const field of fields) {
          await expect(field.locator).toBeVisible({ timeout: 10000 })
        }
        const missingFields = await agreementManagerPage.dataPage.submitWithRandomFilledFields(filledCount, fields as any)
        await agreementManagerPage. dataPage.validateRequiredErrors(missingFields)
        Logger.info(`Test: All required fields has been validated`)
      })
    })
  })
  
  test.describe('Edit Agreement', () => {
    // Test ID assignment: editStatus values → AM-045 (valid), AM-046 (invalid), AM-047 (cancel).
    const editIdMap: Record<string, string> = { valid: 'AM-045', invalid: 'AM-046', cancel: 'AM-047' }
    for (const status of Object.values(editStatus)) {
      const testId = editIdMap[status]
      test(`${status.toUpperCase()} - Edit specific Agreement then validate`, { tag: `@${testId}` }, async ({ agreementManagerPage }) => {
        Logger.info(`Starting ${status} edit test`);

        // Get a random agreement
        const agreement = await agreementManagerPage.getRandomAgreement();

        // Search and validate in autocomplete
        await agreementManagerPage.clickSearch();
        await agreementManagerPage.doSearch(agreement.name);
        await agreementManagerPage.dataPage.validateAutocompleteSearch(agreement.name);

        // Perform edit
        const editedAgreement = await agreementManagerPage.editAgreement(
          agreement.pkid,
          status
        );

        // Validate results based on scenario
        switch (status) {
          case editStatus.valid:
            await agreementManagerPage.validateAgreement(editedAgreement!);
            break;

          case editStatus.invalid:
            // Invalid edit: agreement should remain unchanged
            await agreementManagerPage.validateAgreement(editedAgreement, undefined, true);
            break;

          case editStatus.cancel:
            // Cancelled agreement: validate cancelled status
            await agreementManagerPage.validateCancelledAgreement(editedAgreement, true, true);
            break;
        }
        Logger.info(`Completed ${status} edit test`);
      });
    }
  })
  
});