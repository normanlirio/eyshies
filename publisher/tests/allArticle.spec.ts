import { PublicationPage } from '@pages/admin/PublicationPage';
import { test } from '../src/fixtures/base.fixture';
import { Logger } from '../src/utils/logger';
import { articleStatus, searchTerms, sortBy, filterBy, submissionDate, acceptanceDate, publishedDate } from 'src/data/testData';
import { envConfig } from '../src/config/environment.config';
import { publisherKey, hasPublisherMap } from '../src/utils/licenseAgreementCheck';

test.describe('Article List Tests', () => {
    test.beforeEach(async ({ dashboardPage, publicationPage }) => {
        Logger.info('Starting test setup')
        await dashboardPage.navigateWithAuth()
        await dashboardPage.verifyHomePageLoaded()
        Logger.info('Dashboard Page loaded successfully')
        await dashboardPage.navigateToAllArticles()
        Logger.info('Article List Page navigated to successfully')
        await publicationPage.validatePage()
        await publicationPage.validateDefaultStatusTab()
        Logger.info('Article List Page loaded successfully') 
    })

    const validateAllPages = async (
        publicationPage: PublicationPage,
        firstPageResponse: any,
        statusKey: string,
        sortName?: string,
        totalPages?: number
    ): Promise<void> => {
        const pages = await publicationPage.getPagesToValidate(totalPages)
        await publicationPage.validatePages(pages, firstPageResponse, statusKey, sortName)
    }

    const validateRandomPages = async (
        publicationPage: PublicationPage,
        firstPageResponse: any,
        statusKey: string,
        sortName?: string,
        totalPages?: number
    ): Promise<void> => {
        const randomPages = await publicationPage.getRandomPagesToValidate(totalPages)
        if (randomPages.length === 0) {
            Logger.info(`Skipping random page validation — not enough pages`)
            return
        }
        await publicationPage.validatePages(randomPages, firstPageResponse, statusKey, sortName)
    }
    const statusEntries = Object.entries(articleStatus) as [string, string][]

    const setup = async (publicationPage: PublicationPage, sortName: string, statusValue: string) => {
        await publicationPage.selectSortBy(sortName)
        return publicationPage.selectStatus(statusValue)
    }

    test.describe('Status and Sorting', () => {
        for (const sortName of sortBy) {
            for (const [statusKey, statusValue] of statusEntries) {
            const pairIdx = sortBy.indexOf(sortName) * statusEntries.length + statusEntries.findIndex(([k]) => k === statusKey)
            const allId = `AA-${String(1 + pairIdx).padStart(3, '0')}`
            const randomId = `AA-${String(17 + pairIdx).padStart(3, '0')}`
            test(`Sort by ${sortName} with ${statusKey} tab then validate`, { tag: `@${allId}` }, async ({ publicationPage }) => {
                test.slow()
                const firstPageResponse = await setup(publicationPage, sortName, statusValue)
                if(firstPageResponse?.articles?.length === 0) {
                    Logger.info(`0 articles for "${statusKey}" under sort "${sortName}" — skipping validation`)
                    return
                }
                await validateAllPages(publicationPage, firstPageResponse, statusKey, sortName)
            })

            test(`Sort by ${sortName} with ${statusKey} tab then validate random pages`, { tag: `@${randomId}` }, async ({ publicationPage }) => {
                test.slow()
                const firstPageResponse = await setup(publicationPage, sortName, statusValue)
                if(firstPageResponse?.articles?.length === 0) {
                    Logger.info(`0 articles for "${statusKey}" under sort "${sortName}" — skipping random page validation`)
                    return
                }
                await validateRandomPages(publicationPage, firstPageResponse, statusKey, sortName)
            })
            }
        }
    })

    test.describe('Search, Status and Sorting', () => {
        for (const search of searchTerms) {
            for (const sortName of sortBy) {
                const pairIdx = searchTerms.indexOf(search) * sortBy.length + sortBy.indexOf(sortName)
                const testId = `AA-${String(33 + pairIdx).padStart(3, '0')}`
                test(`Search "${search}" then full page validation and status by ${sortName}`, { tag: `@${testId}` }, async ({ publicationPage }) => {
                    test.slow()
                    await publicationPage.searchArticles(search)

                    for (const [statusKey, statusValue] of statusEntries) {
                        const firstPageResponse = await setup(publicationPage, sortName, statusValue)
                        if(firstPageResponse?.articles?.length === 0) {
                            Logger.info(`0 articles for "${statusKey}" under sort "${sortName}" — skipping`)
                            continue
                        }
                        const totalPages = await publicationPage.getTotalPages()
                        await validateAllPages(publicationPage, firstPageResponse, statusKey, sortName, totalPages)
                        if (totalPages >= 4) await validateRandomPages(publicationPage, firstPageResponse, statusKey, sortName, totalPages)
                    }
                })
            }
        }
    })

    test.describe('Filter, Status and Sorting', () => {
        const dateFilters = [submissionDate, acceptanceDate, publishedDate]
        const runFilterSortTests = (filterGroups: string[][], sortName: string, baseId: number) => {
            for (const [index, filters] of filterGroups.entries()) {
                const label = filters.join(' + ')
                const testId = `AA-${String(baseId + index).padStart(3, '0')}`
                const dateTypeCount = filters.filter(f => dateFilters.includes(f)).length
                test(`[${label}] | Sort: ${sortName}`, { tag: `@${testId}` }, async ({ publicationPage }) => {
                    test.skip(dateTypeCount > 1, 'Filter panel now takes one date type at a time (single "Date type" dropdown), so date types cannot be combined')
                    test.slow()
                    await publicationPage.applyFilters(filters)

                    for (const [statusKey, statusValue] of statusEntries) {
                        const firstPageResponse = await setup(publicationPage, sortName, statusValue)
                        if (firstPageResponse?.articles?.length === 0) {
                            Logger.info(`0 articles for "${statusKey}" under [${label}] — skipping status`)
                            continue
                        }

                        const totalPages = await publicationPage.getTotalPages()
                        await validateAllPages(publicationPage, firstPageResponse, statusKey, sortName, totalPages)
                        if (totalPages >= 4) await validateRandomPages(publicationPage, firstPageResponse, statusKey, sortName, totalPages)
                    }
                })
            }
        }

        test.describe('Standalone', () => runFilterSortTests(filterBy.Standalone, 'Newest first', 53))
        test.describe('Paired', () => runFilterSortTests(filterBy.Paired, 'Oldest first', 59))
        test.describe('Triple', () => runFilterSortTests(filterBy.Triple, 'Journal A-Z',  74))
        test.describe('Quad', () => runFilterSortTests(filterBy.Quad, 'Journal Z-A',  94))
        test.describe('Quint', () => runFilterSortTests(filterBy.Quint, 'Newest first', 109))
        test.describe('Full', () => runFilterSortTests(filterBy.Full, 'Oldest first', 115))
    })

    test.describe('Clear Filters', () => {
        // Test ID assignment: filterBy.ClearFilter index 0..5 → AA-116..AA-121
        for (const [index, filters] of filterBy.ClearFilter.entries()) {
            const testId = `AA-${String(116 + index).padStart(3, '0')}`
            test(`Clear ${filters.length} filter(s): [${filters.join(' + ')}]`, { tag: `@${testId}` }, async ({ publicationPage }) => {
                const baseline = await publicationPage.captureBaselineTotalCount()
                await publicationPage.applyFilters(filters)
                await publicationPage.clearFilters()
                await publicationPage.verifyFiltersCleared(baseline)
            })
        }
    })

    test.describe(`Select article`, () => {
        // Test ID assignment: articleStatus order [Submitted, Accepted, Published, Inactive] → AA-122..AA-125
        for (const [index, status] of Object.values(articleStatus).entries()) {
            const testId = `AA-${String(122 + index).padStart(3, '0')}`
            test(`${status} — click article → validate detail page matches card`, { tag: `@${testId}` }, async ({ publicationPage }) => {
                await publicationPage.selectArticleAndValidateDetail(status)
            })
        }
    })

    test.describe(`Select author`, () => {
        test('Find article with Corresponding Author → click → validate detail page matches card', { tag: '@AA-126' }, async ({ publicationPage }) => {
            await publicationPage.selectArticleWithAuthorAndValidateDetail()
        })
    })

    test.describe(`Select DOI`, () => {
        test('Find article with DOI → click → validate detail page matches card', { tag: '@AA-127' }, async ({ publicationPage }) => {
            await publicationPage.selectArticleWithDoiAndValidateDetail()
        })
    })

    test.describe(`Copy ID and DOI`, () => {
        test('Click copy icon for Manuscript ID → validate clipboard', { tag: '@AA-128' }, async ({ publicationPage }) => {
            await publicationPage.validateCopyId()
        })

        test('Click copy icon for DOI → validate clipboard', { tag: '@AA-129' }, async ({ publicationPage }) => {
            await publicationPage.validateCopyDoi()
        })
    })

    test.describe(`Licence download match`, () => {
        test('Downloaded licence matches the selected licence', { tag: '@AA-130' }, async ({ publicationPage }) => {
            const { api, baseUrl } = envConfig.getConfig()
            test.skip(!hasPublisherMap(publisherKey(api.profileId, baseUrl)), 'No licence mapping for this publisher (only Thieme is mapped)')
            await publicationPage.validateLicenceDownloadMatch()
        })
    })
})