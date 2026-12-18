import { test } from '../src/fixtures/base.fixture'
import { orderBy, Journal } from 'src/data/testData'
import {
  journalColumns, journalsMatchingSearch, distinctStatuses,
  JournalOverviewItem, CollectionOverviewItem,
} from '../src/pages/admin/JournalManagerPage'

const sortIds: Record<string, string> = {
  'Name|ascending': 'JM-003', 'Name|descending': 'JM-004',
  'ISSN|ascending': 'JM-005', 'ISSN|descending': 'JM-006',
  'EISSN|ascending': 'JM-007', 'EISSN|descending': 'JM-008',
  'Publishing Model|ascending': 'JM-009', 'Publishing Model|descending': 'JM-010',
  'Active|ascending': 'JM-011', 'Active|descending': 'JM-012',
}

const PUBLISHING_MODEL_NOTE = {
  type: 'issue',
  description: 'The "Publishing Model" column shows Open Access Status values; possible mislabel, open question.',
}

const byName = (journals: JournalOverviewItem[]) => [...journals].sort((a, b) => a.name.localeCompare(b.name))

test.describe('Journal Manager Tests', () => {
  let journals: JournalOverviewItem[]

  test.beforeEach(async ({ journalManagerPage }) => {
    journals = await journalManagerPage.open()
  })

  test.afterEach(async ({ journalManagerPage }) => {
    await journalManagerPage.verifyNoWritesSent()
  })

  test.describe('Journal list', () => {
    test('Page loads with heading, description and both tabs', { tag: '@JM-001' }, async ({ journalManagerPage }) => {
      await journalManagerPage.verifyPageLoaded()
    })

    test('Every journal row matches the JournalOverview API', { tag: '@JM-002' }, async ({ journalManagerPage }) => {
      test.info().annotations.push(PUBLISHING_MODEL_NOTE)
      await journalManagerPage.verifyJournalRows(journals)
    })

    for (const order of orderBy) {
      for (const column of journalColumns) {
        test(`Sort by ${column} - ${order}`, { tag: `@${sortIds[`${column}|${order}`]}` }, async ({ journalManagerPage }) => {
          if (column === 'Publishing Model') test.info().annotations.push(PUBLISHING_MODEL_NOTE)
          await journalManagerPage.sortBy(column, order === 'ascending' ? 1 : 2)
          await journalManagerPage.verifySortedBy(column, order, journals)
        })
      }
    }

    test('Third click on a sorted column returns to ascending', { tag: '@JM-013' }, async ({ journalManagerPage }) => {
      await journalManagerPage.sortBy('Name', 3)
      await journalManagerPage.verifySortedBy('Name', 'ascending', journals)
    })

    for (const [id, mode] of [['JM-014', 'first-to-last'], ['JM-015', 'last-to-first']] as const) {
      test(`Pagination pages match the full list (${mode})`, { tag: `@${id}` }, async ({ journalManagerPage }) => {
        test.skip(!(await journalManagerPage.hasPagination()), `Only ${journals.length} journals, the list fits on one page`)
        const allRows = await journalManagerPage.dataPage.getTableDetails()
        await journalManagerPage.dataPage.validateAllPages(allRows, mode)
      })
    }
  })

  test.describe('Search', () => {
    test('Search by partial name is case-insensitive', { tag: '@JM-016' }, async ({ journalManagerPage }) => {
      const name = byName(journals).find(j => j.name.length >= 6)!.name
      const term = name.substring(1, 5).toUpperCase()
      await journalManagerPage.searchJournals(term)
      await journalManagerPage.verifyJournalRows(journalsMatchingSearch(journals, term))
    })

    for (const [id, field] of [['JM-017', 'issn'], ['JM-018', 'eissn'], ['JM-019', 'openAccessStatus']] as const) {
      test(`Search by ${field}`, { tag: `@${id}` }, async ({ journalManagerPage }) => {
        const term = byName(journals).find(j => j[field])![field]
        await journalManagerPage.searchJournals(term)
        await journalManagerPage.verifyJournalRows(journalsMatchingSearch(journals, term))
      })
    }

    test('Search with no match shows the empty message; clearing restores the list', { tag: '@JM-020' }, async ({ journalManagerPage }) => {
      await journalManagerPage.searchJournals(`zz-no-match-${Date.now()}`)
      await journalManagerPage.verifyNoJournalsMessage()
      await journalManagerPage.clearJournalSearch()
      await journalManagerPage.verifyJournalRows(journals)
    })
  })

  test.describe('Filter', () => {
    test('Filter options are the statuses present in the data', { tag: '@JM-021' }, async ({ journalManagerPage }) => {
      await journalManagerPage.verifyFilterOptions(distinctStatuses(journals))
    })

    test('Each single-status filter shows only that status', { tag: '@JM-022' }, async ({ journalManagerPage }) => {
      for (const status of distinctStatuses(journals)) {
        await test.step(`Filter: ${status}`, async () => {
          await journalManagerPage.applyFilters([status])
          await journalManagerPage.verifyFilterBadge(1)
          await journalManagerPage.verifyJournalRows(journals.filter(j => j.openAccessStatus === status))
          await journalManagerPage.clearFilters()
        })
      }
    })

    test('Multiple statuses show the union', { tag: '@JM-023' }, async ({ journalManagerPage }) => {
      const statuses = distinctStatuses(journals).slice(0, 2)
      await journalManagerPage.applyFilters(statuses)
      await journalManagerPage.verifyFilterBadge(statuses.length)
      await journalManagerPage.verifyJournalRows(journals.filter(j => statuses.includes(j.openAccessStatus)))
    })

    test('Clear Filters restores the full list', { tag: '@JM-024' }, async ({ journalManagerPage }) => {
      await journalManagerPage.applyFilters([distinctStatuses(journals)[0]])
      await journalManagerPage.clearFilters()
      await journalManagerPage.verifyFilterBadge(0)
      await journalManagerPage.verifyJournalRows(journals)
    })

    test('Filter and search combine', { tag: '@JM-025' }, async ({ journalManagerPage }) => {
      const status = distinctStatuses(journals)[0]
      const filtered = journals.filter(j => j.openAccessStatus === status)
      const term = filtered[0].name.substring(0, 4)
      await journalManagerPage.applyFilters([status])
      await journalManagerPage.searchJournals(term)
      await journalManagerPage.verifyJournalRows(journalsMatchingSearch(filtered, term))
    })
  })

  test.describe('Journal tabs', () => {
    test('Clicking a row opens a tab named after the journal', { tag: '@JM-026' }, async ({ journalManagerPage }) => {
      const journal = byName(journals)[0]
      await journalManagerPage.openJournalFromList(journal.name)
      await journalManagerPage.verifyJournalTabActive(journal)
      await journalManagerPage.verifyOpenTabs([journal.name])
    })

    test('Deep link opens the journal directly', { tag: '@JM-027' }, async ({ journalManagerPage }) => {
      const journal = byName(journals)[0]
      await journalManagerPage.openJournalByDeepLink(journal.productId)
      await journalManagerPage.verifyJournalTabActive(journal)
    })

    test('Reopening an open journal focuses its tab instead of duplicating it', { tag: '@JM-028' }, async ({ journalManagerPage }) => {
      const journal = byName(journals)[0]
      await journalManagerPage.openJournalFromList(journal.name)
      await journalManagerPage.verifyJournalTabActive(journal)
      await journalManagerPage.backToJournalList()
      await journalManagerPage.openJournalFromList(journal.name)
      await journalManagerPage.verifyJournalTabActive(journal)
      await journalManagerPage.verifyOpenTabs([journal.name])
    })

    test('Switch between journal tabs and close one', { tag: '@JM-029' }, async ({ journalManagerPage }) => {
      const [first, second] = byName(journals)
      await journalManagerPage.openJournalFromList(first.name)
      await journalManagerPage.verifyJournalTabActive(first)
      await journalManagerPage.backToJournalList()
      await journalManagerPage.openJournalFromList(second.name)
      await journalManagerPage.verifyJournalTabActive(second)
      await journalManagerPage.verifyOpenTabs([first.name, second.name])
      await journalManagerPage.switchToTab(first.name)
      await journalManagerPage.verifyJournalTabActive(first)
      await journalManagerPage.closeActiveTab()
      await journalManagerPage.verifyOpenTabs([second.name])
    })

    test('Journal form shows the same values as the list API', { tag: '@JM-030' }, async ({ journalManagerPage }) => {
      for (const journal of byName(journals).slice(0, 3)) {
        await test.step(journal.name, async () => {
          await journalManagerPage.openJournalFromList(journal.name)
          await journalManagerPage.verifyJournalTabActive(journal)
          await journalManagerPage.verifyJournalForm(journal)
          await journalManagerPage.closeActiveTab()
          await journalManagerPage.verifyOpenTabs([])
        })
      }
    })
  })

  test.describe('Add Journal (validation only, nothing is saved)', () => {
    test('Only one New Journal tab can be open', { tag: '@JM-031' }, async ({ journalManagerPage }) => {
      await journalManagerPage.clickAddJournal()
      await journalManagerPage.verifyNewJournalTab()
      await journalManagerPage.backToJournalList()
      await journalManagerPage.clickAddJournalExpectingRejection()
      await journalManagerPage.verifyOneNewJournalOnlyPopup()
    })

    test('Cancel closes the New Journal tab', { tag: '@JM-032' }, async ({ journalManagerPage }) => {
      await journalManagerPage.clickAddJournal()
      await journalManagerPage.verifyNewJournalTab()
      await journalManagerPage.cancelJournal()
      await journalManagerPage.verifyOpenTabs([])
      await journalManagerPage.verifyBackOnJournalList()
    })

    test('Empty Save flags every required field', { tag: '@JM-033' }, async ({ journalManagerPage }) => {
      await journalManagerPage.clickAddJournal()
      await journalManagerPage.saveJournal()
      await journalManagerPage.verifyJournalFormErrors([...Journal.REQUIRED_INFORMATION_FIELDS, ...Journal.REQUIRED_PUBLISHING_OPTION_FIELDS])
      await journalManagerPage.verifyNewJournalTab()
    })

    test('Filling the Information fields leaves only the publishing option errors', { tag: '@JM-034' }, async ({ journalManagerPage }) => {
      await journalManagerPage.clickAddJournal()
      await journalManagerPage.fillRequiredInformation()
      await journalManagerPage.saveJournal()
      await journalManagerPage.verifyJournalFormErrors([...Journal.REQUIRED_PUBLISHING_OPTION_FIELDS])
      await journalManagerPage.verifyNewJournalTab()
    })
  })

  test.describe('Collections', () => {
    let collections: CollectionOverviewItem[]

    test.beforeEach(async ({ journalManagerPage }) => {
      collections = await journalManagerPage.openCollectionsTab()
    })

    test('Collections table matches the CollectionOverview API', { tag: '@JM-035' }, async ({ journalManagerPage }) => {
      await journalManagerPage.verifyCollectionRows(collections)
    })

    test('Each expanded collection lists its journals and matches its count', { tag: '@JM-036' }, async ({ journalManagerPage }) => {
      for (const collection of collections) {
        await test.step(`${collection.name} (${collection.count})`, async () => {
          await journalManagerPage.expandCollection(collection.name)
          const collectionJournals = await journalManagerPage.getCollectionJournals(collection)
          await journalManagerPage.verifyExpandedCollection(collection, collectionJournals)
          await journalManagerPage.collapseCollection(collection.name)
        })
      }
    })

    test('Search collections by name', { tag: '@JM-037' }, async ({ journalManagerPage }) => {
      const term = collections[0].name.toLowerCase()
      await journalManagerPage.searchCollections(term)
      await journalManagerPage.verifyCollectionNames(collections.filter(c => c.name.toLowerCase().includes(term)).map(c => c.name))
    })

    test('Collection search with no match shows the empty message', { tag: '@JM-038' }, async ({ journalManagerPage }) => {
      await journalManagerPage.searchCollections(`zz-no-match-${Date.now()}`)
      await journalManagerPage.verifyCollectionNames([])
      await journalManagerPage.verifyNoCollectionsMessage()
    })

    test('Search inside an expanded collection', { tag: '@JM-039' }, async ({ journalManagerPage }) => {
      const collection = [...collections].sort((a, b) => b.count - a.count)[0]
      test.skip(collection.count < 2, 'No collection with at least two journals')
      await journalManagerPage.expandCollection(collection.name)
      const collectionJournals = await journalManagerPage.getCollectionJournals(collection)
      const term = byName(collectionJournals)[0].name
      await journalManagerPage.searchInsideCollection(collection.name, term)
      await journalManagerPage.verifyExpandedJournalNames(collection.name, journalsMatchingSearch(collectionJournals, term).map(j => j.name))
    })

    test('Edit modal shows the collection name and journals; Cancel discards', { tag: '@JM-040' }, async ({ journalManagerPage }) => {
      const collection = [...collections].sort((a, b) => b.count - a.count)[0]
      await journalManagerPage.expandCollection(collection.name)
      const collectionJournals = await journalManagerPage.getCollectionJournals(collection)
      await journalManagerPage.clickEditCollection(collection.name)
      await journalManagerPage.verifyEditCollectionModal(collection, collectionJournals.map(j => j.name))
      await journalManagerPage.cancelCollectionModal()
    })

    test('Create Collection with an empty Save flags Name as required', { tag: '@JM-041' }, async ({ journalManagerPage }) => {
      await journalManagerPage.clickCreateCollection()
      await journalManagerPage.saveCollectionModal()
      await journalManagerPage.verifyCollectionModalErrors([...Journal.REQUIRED_COLLECTION_FIELDS])
      await journalManagerPage.cancelCollectionModal()
    })
  })
})
