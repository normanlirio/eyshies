import { test } from '../../src/fixtures/base.fixture';
import { Logger } from '../../src/utils/logger';
import { submissionDate, acceptanceDate, publishedDate, dateFormat } from '../../src/data/testData';
import { TestHelper } from '../../src/helpers/TestHelper';
import agreementData from '../../src/test-data/agreementData.json';
import { AgreementFormData } from '../../src/pages/admin/AgreementManagerPage';

const TIMEZONES = [
  { id: 'Europe/Copenhagen', label: 'Copenhagen (UTC+1)' },
  { id: 'Asia/Manila', label: 'Manila (UTC+8)'},
  { id: 'Pacific/Honolulu', label: 'Honolulu (UTC-10)' },
] as const

for (const tz of TIMEZONES) {
  test.describe(`Article List — ${tz.label}`, () => {
    test.use({ timezoneId: tz.id })

    test.beforeEach(async ({ dashboardPage, publicationPage }) => {
      await dashboardPage.navigateWithAuth()
      await dashboardPage.verifyHomePageLoaded()
      await dashboardPage.navigateToAllArticles()
      await publicationPage.validatePage()
      // await publicationPage.validateDefaultStatusTab()
    })

    test('A: submission dates display as UTC calendar date regardless of timezone', async ({ publicationPage }) => {
      await publicationPage.validateDisplayDatesAreUTC(submissionDate)
    })

    test('B: acceptance dates display as UTC calendar date regardless of timezone', async ({ publicationPage }) => {
      await publicationPage.validateDisplayDatesAreUTC(acceptanceDate)
    })

    test('C: published dates display as UTC calendar date regardless of timezone', async ({ publicationPage }) => {
      await publicationPage.validateDisplayDatesAreUTC(publishedDate)
    })

    test('D: date filter payload sends midnight UTC (T00:00:00) regardless of timezone', async ({ publicationPage }) => {
      await publicationPage.validateDateFilterPayloadIsUTC(submissionDate)
    })
    
  })
}

for (const tz of TIMEZONES) {
  test.describe(`Agreement Manager — ${tz.label}`, () => {
    test.use({ timezoneId: tz.id })

    test.beforeEach(async ({ dashboardPage, agreementManagerPage }) => {
      await dashboardPage.navigateWithAuth()
      await dashboardPage.verifyHomePageLoaded()
      await dashboardPage.navigateToAgreementManagerPage()
      await agreementManagerPage.validateTableVisible()
    })

    test('A: agreement dates in table show UTC calendar date regardless of timezone', async ({ agreementManagerPage }) => {
      await agreementManagerPage.validateTableDatesAreUTC()
    })

    test('B: form pre-fills start date from API using UTC date (no local-time shift)', async ({ agreementManagerPage }) => {
      await agreementManagerPage.validateAgreementFormDatePayload()
    })

    test('C: datepicker output sends midnight UTC (T00:00:00) when date is saved', async ({ agreementManagerPage }) => {
      await agreementManagerPage.validateDatePickerOutput()
    })

    test('D: end date from API (T23:59:59) shows correct calendar date in datepicker', async ({ agreementManagerPage }) => {
      await agreementManagerPage.validateEndDateInitialValue()
    })

    const milliseconds_in_a_day = 24 * 60 * 60 * 1000
    const activeStartDate =  7 * milliseconds_in_a_day
    const activeEndDate = 60 * milliseconds_in_a_day
    const expiredStartDate = 60 * milliseconds_in_a_day
    const expiredEndDate = 20 * milliseconds_in_a_day
    const upcomingStartDate = 7 * milliseconds_in_a_day
    const upcomingEndDate = 40 * milliseconds_in_a_day

    const saveRefreshScenarios = [
      { label: 'Active', start: -activeStartDate, end: activeEndDate },
      { label: 'Expired', start: -expiredStartDate, end: -expiredEndDate },
      { label: 'Upcoming', start: upcomingStartDate, end: upcomingEndDate },
    ]

    for (const scenario of saveRefreshScenarios) {
      test(`E: [${scenario.label}] dates preserved after create + save + reopen`, async ({ agreementManagerPage }) => {
        const randomIndex = TestHelper.generateRandomNumber(0, agreementData.length - 1)
        const baseData = agreementData[randomIndex] as AgreementFormData
        const data: AgreementFormData = {
          ...baseData,
          name: `${baseData.name}-${TestHelper.generateRandomString(6)}`,
          startDate: TestHelper.formatDate(new Date(Date.now() + scenario.start), dateFormat),
          endDate: TestHelper.formatDate(new Date(Date.now() + scenario.end), dateFormat),
        }
        Logger.info(`[${scenario.label}] Using entry ${randomIndex + 1}: "${baseData.description}"`)
        await agreementManagerPage.validateSaveAndRefreshDates(data)
      })
    }
  })
}

// for (const tz of TIMEZONES) {
//   test.describe(`Voucher Report — ${tz.label}`, () => {
//     test.use({ timezoneId: tz.id })

//     test.beforeEach(async ({ dashboardPage }) => {
//       await dashboardPage.navigateWithAuth()
//       await dashboardPage.verifyHomePageLoaded()
//     })

//     test('A: agreement dates in Voucher Report match UTC calendar dates from API', async ({ agreementReportPage }) => {
//       await agreementReportPage.validateApiDatesMatchDisplay()
//     })

//     test('B: agreement dates are consistent between Agreement Manager and Voucher Report', async ({ dashboardPage, agreementManagerPage, agreementReportPage }) => {
//       await dashboardPage.navigateToAgreementManagerPage()
//       await agreementManagerPage.validateTableVisible()
//       const { name, startDate, endDate } = await agreementManagerPage.getFirstRowDates()
//       if (!name) {
//         Logger.warn('No agreements in Agreement Manager — skipping cross-page comparison')
//         return
//       }
//       await agreementReportPage.validateDatesMatchAgreementManager(name, startDate, endDate)
//     })
//   })
// }

// for (const tz of TIMEZONES) {
//   test.describe.skip(`Article Report — ${tz.label}`, () => {
//     test.use({ timezoneId: tz.id })
//     test('A: displayed dates show UTC calendar date regardless of timezone', async () => {})
//   })
// }

// for (const tz of TIMEZONES) {
//   test.describe.skip(`Journal Manager — ${tz.label}`, () => {
//     test.use({ timezoneId: tz.id })
//     test('A: displayed dates show UTC calendar date regardless of timezone', async () => {})
//   })
// }
