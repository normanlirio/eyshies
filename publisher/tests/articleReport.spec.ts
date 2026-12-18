import { test } from '../src/fixtures/base.fixture';
import { Logger } from '../src/utils/logger';
import { TestHelper } from '../src/helpers/TestHelper';
import { StatusCriterion } from '../src/pages/admin/ArticleReportPage';
import { articleStatus } from 'src/data/testData';

const DAY_MS = 24 * 60 * 60 * 1000
const statusCriteria = Object.values(articleStatus).filter(
  s => s !== articleStatus.Inactive
) as StatusCriterion[]

test.describe('Article Report Tests', () => {

  test.beforeEach(async ({ dashboardPage, articleReportPage }) => {
    Logger.info('Starting test setup')
    await dashboardPage.navigateWithAuth()
    await dashboardPage.verifyHomePageLoaded()
    Logger.info('Dashboard Page loaded successfully')
    await dashboardPage.navigateToArticleReportPage()
    await articleReportPage.validatePage()
    Logger.info('Article Report Page navigated to successfully')
  })

  test.describe('Full Date Range with Institutional Agreement', () => {
    // Test ID assignment: statusCriteria → AR-001 (Submitted), AR-002 (Accepted), AR-003 (Published).
    const fullRangeIdMap: Record<string, string> = { Submitted: 'AR-001', Accepted: 'AR-002', Published: 'AR-003' }
    for (const status of statusCriteria) {
      const testId = fullRangeIdMap[status]
      test(`1 - Status Criterion: ${status}`, { tag: `@${testId}` }, async ({ articleReportPage }) => {
        Logger.info(`Test: Full date range + IA + Status Criterion: ${status}`)

        const startDate = await articleReportPage.getEarliestStartDate()
        const endDate = articleReportPage.getTodayDate()

        await articleReportPage.setDateRange(startDate, endDate)
        const iaName = await articleReportPage.selectRandomInstitutionalAgreement()
        await articleReportPage.selectStatusCriterion(status)

        await articleReportPage.validateReportSummary({ startDate, endDate, iaName, status })
        await articleReportPage.validateStatusInclusion(status)
        await articleReportPage.validateDownloadExcel({ startDate, endDate, iaName, status })

        Logger.info('Test completed successfully')
      })
    }
  })

  test.describe('Random Date Range with Institutional Agreement', () => {
    // Test ID assignment: statusCriteria → AR-004 (Submitted), AR-005 (Accepted), AR-006 (Published).
    const randomRangeIdMap: Record<string, string> = { Submitted: 'AR-004', Accepted: 'AR-005', Published: 'AR-006' }
    for (const status of statusCriteria) {
      const testId = randomRangeIdMap[status]
      test(`2 - Status Criterion: ${status}`, { tag: `@${testId}` }, async ({ articleReportPage }) => {
        Logger.info(`Test: Random date range + IA + Status Criterion: ${status}`)

        const earliest = await articleReportPage.getEarliestStartDate()
        const today = articleReportPage.getTodayDate()
        const startDate = TestHelper.getRandomDateAfter(earliest, today)
        const endDate = TestHelper.getRandomDateAfter(startDate, today)

        await articleReportPage.setDateRange(startDate, endDate)
        const iaName = await articleReportPage.selectRandomInstitutionalAgreement()
        await articleReportPage.selectStatusCriterion(status)

        await articleReportPage.validateReportSummary({ startDate, endDate, iaName, status })
        await articleReportPage.validateStatusInclusion(status)
        await articleReportPage.validateDownloadExcel({ startDate, endDate, iaName, status })

        Logger.info('Test completed successfully')
      })
    }
  })

  test('3 - No Institutional Agreement selected', { tag: '@AR-007' }, async ({ articleReportPage }) => {
    Logger.info('Test: No IA selected')

    const startDate = articleReportPage.getDateOffset(-30 * DAY_MS)
    const endDate = articleReportPage.getTodayDate()

    await articleReportPage.setDateRange(startDate, endDate)
    await articleReportPage.selectStatusCriterion('Submitted')

    await articleReportPage.validateReportSummary({ startDate, endDate, status: 'Submitted' })
    await articleReportPage.validateDownloadExcel({ startDate, endDate, status: 'Submitted' })

    Logger.info('Test completed successfully')
  })

  test('4 - Invalid date range — end date before start date', { tag: '@AR-008' }, async ({ articleReportPage }) => {
    Logger.info('Test: Invalid date range — end before start')

    const startDate = articleReportPage.getTodayDate()
    const endDate = articleReportPage.getDateOffset(-7 * DAY_MS)

    await articleReportPage.setDateRange(startDate, endDate)
    await articleReportPage.validateInvalidDateRange()

    Logger.info('Test completed successfully')
  })

  test('5 - Same day date range — start equals end date', { tag: '@AR-009' }, async ({ articleReportPage }) => {
    Logger.info('Test: Same day date range')

    const earliest = await articleReportPage.getEarliestStartDate()
    const today = articleReportPage.getTodayDate()
    const getRandomDate = TestHelper.getRandomDateAfter(earliest, today)

    await articleReportPage.setDateRange(getRandomDate, getRandomDate)
    const iaName = await articleReportPage.selectRandomInstitutionalAgreement()
    await articleReportPage.selectStatusCriterion('Submitted')

    await articleReportPage.validateReportSummary({ startDate: getRandomDate, endDate: getRandomDate, iaName, status: 'Submitted' })
    await articleReportPage.validateNoError()
    await articleReportPage.validateDownloadExcel({ startDate: getRandomDate, endDate: getRandomDate, iaName, status: 'Submitted' })

    Logger.info('Test completed successfully')
  })

  test('6 - Future date range — both dates in the future', { tag: '@AR-010' }, async ({ articleReportPage }) => {
    Logger.info('Test: Future date range')

    const startDate = articleReportPage.getDateOffset(30 * DAY_MS)
    const endDate = articleReportPage.getDateOffset(60 * DAY_MS)

    await articleReportPage.setDateRange(startDate, endDate)
    const iaName = await articleReportPage.selectRandomInstitutionalAgreement()
    await articleReportPage.selectStatusCriterion('Submitted')

    await articleReportPage.validateReportSummary({ startDate, endDate, iaName, status: 'Submitted' })
    await articleReportPage.validateNoError()
    await articleReportPage.validateDownloadExcel({ startDate, endDate, iaName, status: 'Submitted' })

    Logger.info('Test completed successfully')
  })

})
