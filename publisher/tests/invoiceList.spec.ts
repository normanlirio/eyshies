import { test } from '@fixtures/base.fixture'
import { Logger } from '@utils/logger'
import type { InvoiceListResponse } from '@helpers/types/invoice.types'
import {
  invoiceListStatus,
  invoiceListTabOrder,
  invoiceListSortBy,
  invoiceListActionByTab,
  invoiceSearchTerms,
  type InvoiceListStatusKey,
} from 'src/data/testData'

const uniqueTag = () => `qatag${Math.floor(Math.random() * 1_000_000)}`

test.describe('Invoice List Tests', () => {
  let defaultResponse: InvoiceListResponse

  test.beforeEach(async ({ dashboardPage, invoiceListPage }) => {
    Logger.info('Starting Invoice List test setup')
    await dashboardPage.navigateWithAuth()
    await dashboardPage.verifyHomePageLoaded()
    await dashboardPage.navigateToInvoiceList()
    defaultResponse = await invoiceListPage.validatePage()
    await invoiceListPage.dismissPrivacyPopup()
    Logger.info('Invoice List page loaded successfully')
  })

  // ── A. Page load & structure ─────────────────────────────────────
  test.describe('Page structure', () => {
    test('Default tab is the first non-empty status', { tag: '@IL-001' }, async ({ invoiceListPage }) => {
      await invoiceListPage.validateDefaultTab()
    })

    test('Header count matches API total', { tag: '@IL-002' }, async ({ invoiceListPage }) => {
      await invoiceListPage.validateHeaderTotal(defaultResponse)
    })

    test('Status tab badges match countByStatus', { tag: '@IL-003' }, async ({ invoiceListPage }) => {
      await invoiceListPage.validateTabCounts(defaultResponse)
    })

    test('Totals panel matches totalInvoiceAmount (absent on Accepted pending)', { tag: '@IL-004' }, async ({ invoiceListPage }) => {
      test.slow()
      for (const key of invoiceListTabOrder) {
        const response = await invoiceListPage.selectTab(key)
        if (key === 'AcceptedPending') {
          await invoiceListPage.verifyFirstTabTotalsPanel(response)
        } else {
          await invoiceListPage.validateTotalsPanel(response)
        }
      }
    })
  })

  // ── B. Status × Sort — card ↔ API validation (first/last/random pages) ──
  test.describe('Status and Sorting', () => {
    for (const [sortIdx, sortName] of invoiceListSortBy.entries()) {
      for (const [statusIdx, statusKey] of invoiceListTabOrder.entries()) {
        const pairIdx = sortIdx * invoiceListTabOrder.length + statusIdx
        const allId = `IL-${String(5 + pairIdx).padStart(3, '0')}`
        const randomId = `IL-${String(52 + pairIdx).padStart(3, '0')}`

        test(`Sort by ${sortName} — ${statusKey} tab then validate all pages`, { tag: `@${allId}` }, async ({ invoiceListPage }) => {
          test.slow()
          await invoiceListPage.selectSort(sortName)
          const first = await invoiceListPage.selectTab(statusKey)
          if (first.invoices.length === 0) { Logger.info(`0 invoices for "${statusKey}" — skipping`); return }

          await invoiceListPage.validateCardStatusesForTab(statusKey, first)
          const pages = await invoiceListPage.getPagesToValidate()
          await invoiceListPage.validatePages(pages, first, sortName)
        })

        test(`Sort by ${sortName} — ${statusKey} tab then validate random pages`, { tag: `@${randomId}` }, async ({ invoiceListPage }) => {
          test.slow()
          await invoiceListPage.selectSort(sortName)
          const first = await invoiceListPage.selectTab(statusKey)
          if (first.invoices.length === 0) { Logger.info(`0 invoices for "${statusKey}" — skipping`); return }

          const randomPages = await invoiceListPage.getRandomPagesToValidate()
          if (randomPages.length === 0) { Logger.info('Not enough pages for random validation — skipping'); return }
          await invoiceListPage.validatePages(randomPages, first, sortName)
        })
      }
    }

    test('Sort selection persists across a tab switch', { tag: '@IL-048' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectSort('Oldest first')
      await invoiceListPage.selectTab('PaymentCompleted')
      await invoiceListPage.selectTab('AcceptedPending')
      await invoiceListPage.verifySortPersists('Oldest first')
    })
  })

  // ── C. Pagination ────────────────────────────────────────────────
  test.describe('Pagination', () => {
    const pagedTab: InvoiceListStatusKey = 'AcceptedPending' // largest bucket → multiple pages

    test('Page count matches ceil(total / page size)', { tag: '@IL-015' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectTab(pagedTab)
      await invoiceListPage.verifyPageCountMatchesTotal(pagedTab)
    })

    test('Next page advances and validates against API', { tag: '@IL-016' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectSort('Newest first')
      await invoiceListPage.selectTab(pagedTab)
      if (await invoiceListPage.getTotalPages() < 2) { Logger.info('Single page — skipping'); return }
      const page2 = await invoiceListPage.clickNextPage()
      await invoiceListPage.validateCards(page2, 'Newest first')
    })

    test('Previous page returns and validates against API', { tag: '@IL-017' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectSort('Newest first')
      await invoiceListPage.selectTab(pagedTab)
      if (await invoiceListPage.getTotalPages() < 2) { Logger.info('Single page — skipping'); return }
      await invoiceListPage.clickNextPage()
      const back = await invoiceListPage.clickPrevPage()
      await invoiceListPage.validateCards(back, 'Newest first')
    })

    test('Jump to a page via the page input', { tag: '@IL-018' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectSort('Newest first')
      await invoiceListPage.selectTab(pagedTab)
      const total = await invoiceListPage.getTotalPages()
      if (total < 3) { Logger.info('Not enough pages — skipping'); return }
      const target = await invoiceListPage.goToPage(3)
      await invoiceListPage.validateCards(target, 'Newest first')
    })

    test('Changing sort resets to page 1', { tag: '@IL-047' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectTab(pagedTab)
      if (await invoiceListPage.getTotalPages() < 2) { Logger.info('Single page — skipping'); return }
      await invoiceListPage.goToPage(2)
      await invoiceListPage.selectSort('Oldest first')
      await invoiceListPage.verifyCurrentPageIs(1)
    })

    test('Prev disabled on first page, Next disabled on last page', { tag: '@IL-050' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectTab(pagedTab)
      if (await invoiceListPage.getTotalPages() < 2) { Logger.info('Single page — skipping'); return }
      await invoiceListPage.verifyPrevPageDisabled()
      await invoiceListPage.navigateToLastPage()
      await invoiceListPage.verifyNextPageDisabled()
    })
  })

  // ── D. Search ────────────────────────────────────────────────────
  test.describe('Search', () => {
    for (const [idx, term] of invoiceSearchTerms.entries()) {
      const testId = `IL-${String(19 + idx).padStart(3, '0')}`
      test(`Search "${term}" returns matching invoices`, { tag: `@${testId}` }, async ({ invoiceListPage }) => {
        const response = await invoiceListPage.search(term)
        if (response.invoices.length === 0) { Logger.info(`No results for "${term}" — skipping match check`); return }
        await invoiceListPage.verifyResultsMatchQuery(term, response)
        await invoiceListPage.validateCards(response)
      })
    }

    test('Search with no matches shows the empty state', { tag: '@IL-023' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.search('Testing101Automation')
      await invoiceListPage.verifyEmptyState(response)
    })

    test('Clearing the search restores the full list', { tag: '@IL-024' }, async ({ invoiceListPage }) => {
      await invoiceListPage.search('Blood')
      const restored = await invoiceListPage.clearSearchBox()
      await invoiceListPage.validateHeaderTotal(restored)
    })

    test('Search spans all statuses (global, not tab-scoped)', { tag: '@IL-044' }, async ({ invoiceListPage }) => {
      const tabResponse = await invoiceListPage.selectTab('AcceptedPending')
      if (tabResponse.invoices.length === 0) { Logger.info('Empty tab — skipping'); return }
      const term = (tabResponse.invoices[0].journalTitle || '').split(' ')[0] || 'a'
      const searched = await invoiceListPage.search(term)
      if (searched.invoices.length === 0) { Logger.info(`No results for "${term}" — skipping`); return }
      await invoiceListPage.verifyResultsMatchQuery(term, searched)
      await invoiceListPage.validateCards(searched)
    })

    test('Search results honor the selected sort', { tag: '@IL-045' }, async ({ invoiceListPage }) => {
      const term = (defaultResponse.invoices[0]?.journalTitle || '').split(' ')[0] || 'a'
      const searched = await invoiceListPage.search(term)
      if (searched.invoices.length === 0) { Logger.info(`No results for "${term}" — skipping`); return }
      await invoiceListPage.selectSort('Oldest first')
      await invoiceListPage.verifySearchTerm(term)              // search should survive the sort
      await invoiceListPage.verifySortPersists('Oldest first')  // sort is applied
    })

    test('Search result counts distribute across status tabs', { tag: '@IL-060' }, async ({ invoiceListPage }) => {
      const term = (defaultResponse.invoices[0]?.journalTitle || '').split(' ')[0] || 'a'
      const response = await invoiceListPage.search(term)
      if (response.total === 0) { Logger.info(`No results for "${term}" — skipping`); return }
      // Search is global: the header total + every tab badge reflect the filtered
      // per-status breakdown (e.g. 2 Payment completed + 3 Cancelled = 5).
      await invoiceListPage.validateHeaderTotal(response)
      await invoiceListPage.validateTabCounts(response)
    })

    test("Empty status tab shows 'No invoices found' during a search", { tag: '@IL-061' }, async ({ invoiceListPage }) => {
      const term = (defaultResponse.invoices[0]?.journalTitle || '').split(' ')[0] || 'a'
      const response = await invoiceListPage.search(term)
      if (response.total === 0) { Logger.info(`No results for "${term}" — skipping`); return }

      // A search can leave some tabs empty while others hold results. Verify a
      // 0-count tab shows the empty state and a populated tab renders its cards.
      const zeroTab = invoiceListTabOrder.find((k) => invoiceListPage.expectedTabCount(response, k) === 0)
      const nonZeroTab = invoiceListTabOrder.find((k) => invoiceListPage.expectedTabCount(response, k) > 0)

      if (zeroTab) {
        const emptyTab = await invoiceListPage.selectTab(zeroTab)
        await invoiceListPage.verifyEmptyState(emptyTab)
      } else {
        Logger.info('No empty tab under this search — skipping empty-state check')
      }
      if (nonZeroTab) {
        const populated = await invoiceListPage.selectTab(nonZeroTab)
        await invoiceListPage.validateCards(populated)
      }
    })

    test('Search results validate against API across all pages', { tag: '@IL-062' }, async ({ invoiceListPage }) => {
      test.slow()
      const term = (defaultResponse.invoices[0]?.journalTitle || '').split(' ')[0] || 'a'
      const response = await invoiceListPage.search(term)
      if (response.invoices.length === 0) { Logger.info(`No results for "${term}" — skipping`); return }
      await invoiceListPage.validateForwardPages(response)
    })

    test('Search results re-validate against API after changing sort', { tag: '@IL-063' }, async ({ invoiceListPage }) => {
      const term = (defaultResponse.invoices[0]?.journalTitle || '').split(' ')[0] || 'a'
      const searched = await invoiceListPage.search(term)
      if (searched.invoices.length === 0) { Logger.info(`No results for "${term}" — skipping`); return }
      await invoiceListPage.validateCards(searched)
      const sorted = await invoiceListPage.selectSort('Oldest first')
      await invoiceListPage.verifySearchTerm(term)
      await invoiceListPage.verifySortPersists('Oldest first')
      await invoiceListPage.validateCards(sorted)
    })

    test('Under an active search, each populated status tab validates cards across pages', { tag: '@IL-064' }, async ({ invoiceListPage }) => {
      test.slow()
      const term = (defaultResponse.invoices[0]?.journalTitle || '').split(' ')[0] || 'a'
      const response = await invoiceListPage.search(term)
      if (response.total === 0) { Logger.info(`No results for "${term}" — skipping`); return }
      for (const key of invoiceListTabOrder) {
        const tabResponse = await invoiceListPage.selectTab(key)
        if (invoiceListPage.expectedTabCount(tabResponse, key) === 0) {
          await invoiceListPage.verifyEmptyState(tabResponse)
        } else {
          await invoiceListPage.validateCards(tabResponse)
        }
      }
    })
  })

  // ── E. Filter (Tags) ─────────────────────────────────────────────
  test.describe('Filter by tags', () => {
    const tagFor = (r: InvoiceListResponse): string | null =>
      r.invoices.flatMap((i) => i.tags.map((t) => t.tagName))[0] ?? null

    test('Filter panel lists selectable tags (or shows the empty message)', { tag: '@IL-025' }, async ({ invoiceListPage }) => {
      await invoiceListPage.openFilter()
      const tags = await invoiceListPage.getFilterTagNames()
      Logger.info(`Filter exposes ${tags.length} tag(s)`)
      await invoiceListPage.verifyFilterTagsCoherent()
    })

    test('Filtering by a tag returns only invoices carrying it', { tag: '@IL-026' }, async ({ invoiceListPage }) => {
      const tag = tagFor(defaultResponse)
      if (!tag) { Logger.info('No tags present in dataset — skipping'); return }
      const filtered = await invoiceListPage.filterByTag(tag)
      if (filtered.invoices.length === 0) { Logger.info(`No results for tag "${tag}" — skipping`); return }
      await invoiceListPage.verifyEveryInvoiceHasTag(tag, filtered)
      await invoiceListPage.validateCards(filtered)
    })

    test('Searching within the tag list narrows the options', { tag: '@IL-027' }, async ({ invoiceListPage }) => {
      const tag = tagFor(defaultResponse)
      if (!tag) { Logger.info('No tags present — skipping'); return }
      await invoiceListPage.openFilter()
      await invoiceListPage.searchFilterTags(tag)
      await invoiceListPage.verifyFilterTagVisible(tag)
    })

    test('Clearing the tag filter restores the baseline total', { tag: '@IL-028' }, async ({ invoiceListPage }) => {
      const tag = tagFor(defaultResponse)
      if (!tag) { Logger.info('No tags present — skipping'); return }
      await invoiceListPage.filterByTag(tag)
      const cleared = await invoiceListPage.clearTagFilter()
      await invoiceListPage.validateTabCounts(cleared)
    })

    test('Filtering by multiple tags returns matching invoices', { tag: '@IL-046' }, async ({ invoiceListPage }) => {
      const multi = defaultResponse.invoices.find((i) => i.tags.length >= 2)
      if (!multi) { Logger.info('No invoice with 2+ tags — skipping'); return }
      const tags = multi.tags.slice(0, 2).map((t) => t.tagName)
      const filtered = await invoiceListPage.filterByTags(tags)
      if (filtered.invoices.length === 0) { Logger.info('No results — skipping'); return }
      await invoiceListPage.verifyEveryInvoiceHasAnyTag(tags, filtered)
      await invoiceListPage.validateCards(filtered)
    })

    test('Tag-filtered results validate against API across all pages', { tag: '@IL-065' }, async ({ invoiceListPage }) => {
      test.slow()
      const tag = tagFor(defaultResponse)
      if (!tag) { Logger.info('No tags present — skipping'); return }
      const filtered = await invoiceListPage.filterByTag(tag)
      if (filtered.invoices.length === 0) { Logger.info(`No results for tag "${tag}" — skipping`); return }
      await invoiceListPage.verifyEveryInvoiceHasTag(tag, filtered)
      // Under a filter the numeric page input is unreliable (like search) — walk via the Next button.
      await invoiceListPage.validateForwardPages(filtered)
    })

    test('Tag filter combined with sort validates against API', { tag: '@IL-066' }, async ({ invoiceListPage }) => {
      const tag = tagFor(defaultResponse)
      if (!tag) { Logger.info('No tags present — skipping'); return }
      await invoiceListPage.filterByTag(tag)
      const sorted = await invoiceListPage.selectSort('Oldest first')
      await invoiceListPage.verifySortPersists('Oldest first')
      await invoiceListPage.verifyEveryInvoiceHasTag(tag, sorted)
      await invoiceListPage.validateCards(sorted)
    })
  })

  test.describe('Tags', () => {
    const tagTab: InvoiceListStatusKey = 'PaymentCompleted'

    test('Add tag persists after reload', { tag: '@IL-029' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab(tagTab)
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      const pubId = response.invoices[0].publicationId
      const tag = uniqueTag()
      try {
        await invoiceListPage.addTagToCard(0, tag)
        await invoiceListPage.reloadAndGetResponse()
        const after = await invoiceListPage.selectTab(tagTab)
        invoiceListPage.verifyApiTagState(after, pubId, tag, true)
      } finally {
        await invoiceListPage.removeTagFromCard(0, tag).catch(() => {})
      }
    })

    test('Remove tag persists after reload', { tag: '@IL-030' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab(tagTab)
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      const pubId = response.invoices[0].publicationId
      const tag = uniqueTag()
      // Precondition: add + persist.
      await invoiceListPage.addTagToCard(0, tag)
      await invoiceListPage.reloadAndGetResponse()
      await invoiceListPage.selectTab(tagTab)
      // Act: remove + reload → must stay gone.
      await invoiceListPage.removeTagFromCard(0, tag)
      await invoiceListPage.reloadAndGetResponse()
      const after = await invoiceListPage.selectTab(tagTab)
      invoiceListPage.verifyApiTagState(after, pubId, tag, false)
    })

    test('Tag persists across a status-tab switch', { tag: '@IL-031' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab(tagTab)
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      const pubId = response.invoices[0].publicationId
      const tag = uniqueTag()
      try {
        await invoiceListPage.addTagToCard(0, tag)
        await invoiceListPage.selectTab('AcceptedPending')
        const back = await invoiceListPage.selectTab(tagTab)
        invoiceListPage.verifyApiTagState(back, pubId, tag, true)
      } finally {
        await invoiceListPage.removeTagFromCard(0, tag).catch(() => {})
      }
    })
  })

  // ── G. Invoice actions (visibility + navigation) ─────────────────
  test.describe('Invoice actions', () => {
    for (const [idx, statusKey] of invoiceListTabOrder.entries()) {
      const testId = `IL-${String(32 + idx).padStart(3, '0')}`
      const expected = invoiceListActionByTab[statusKey]
      test(`Action on '${invoiceListStatus[statusKey]}' → ${expected ?? 'none'}`, { tag: `@${testId}` }, async ({ invoiceListPage }) => {
        await invoiceListPage.selectTab(statusKey)
        await invoiceListPage.verifyActionForTab(statusKey)
      })
    }

    test('Create action opens a blank invoice form (no invoiceId)', { tag: '@IL-037' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectTab('AcceptedPending')
      await invoiceListPage.verifyActionNavigates('AcceptedPending', 0)
    })

    test('Manage action opens the existing invoice (carries invoiceId)', { tag: '@IL-038' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentPending')
      if (response.invoices.length === 0) { Logger.info('No payment-pending rows — skipping'); return }
      await invoiceListPage.verifyActionNavigates('PaymentPending', 0)
    })
  })

  // ── H. Invoice document ──────────────────────────────────────────
  test.describe('Invoice document', () => {
    test('Download links to the selected invoice and opens a valid PDF', { tag: '@IL-039' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentCompleted')
      const withFile = response.invoices.find((i) => i.invoiceFile && String(i.invoiceReference ?? '').trim())
      if (!withFile) { Logger.info('No invoice with an attachment — skipping'); return }
      const ref = String(withFile.invoiceReference).trim()
      const href = await invoiceListPage.getCardDownloadHref(ref)
      await invoiceListPage.verifyDownloadTargetsOwnFile(response, ref, href)
      const pdf = await invoiceListPage.downloadInvoicePdfByNumber(ref)
      await invoiceListPage.verifyValidPdf(pdf)
    })

    test('Accepted pending has no download control; invoiced cards do', { tag: '@IL-067' }, async ({ invoiceListPage }) => {
      await invoiceListPage.selectTab('AcceptedPending')
      await invoiceListPage.verifyNoDownloadControls()
      const completed = await invoiceListPage.selectTab('PaymentCompleted')
      if (completed.invoices.length === 0) { Logger.info('No completed rows — skipping'); return }
      await invoiceListPage.verifyDownloadControlsPresent(completed)
    })

    test('Each invoiced card links to its own unique invoice document', { tag: '@IL-068' }, async ({ invoiceListPage }) => {
      test.slow()
      const response = await invoiceListPage.selectTab('PaymentCompleted')
      await invoiceListPage.verifyInvoicedCardsLinkToOwnDocument(response, 6)
    })

    test('Multi-invoice order: each card downloads its own distinct invoice PDF', { tag: '@IL-069' }, async ({ invoiceListPage }) => {
      test.slow()
      const order = await invoiceListPage.findMultiInvoiceOrder()
      if (!order) { Logger.info('No order with ≥2 downloadable invoices — skipping'); return }
      const hrefs: string[] = []
      for (const { ref, tabKey } of order.invoices) {
        const response = await invoiceListPage.selectTab(tabKey)
        const href = await invoiceListPage.getCardDownloadHref(ref)
        await invoiceListPage.verifyDownloadTargetsOwnFile(response, ref, href)
        const pdf = await invoiceListPage.downloadInvoicePdfByNumber(ref)
        await invoiceListPage.verifyValidPdf(pdf)
        hrefs.push(href)
      }
      await invoiceListPage.verifyDistinctDocuments(hrefs)
    })
  })

  // ── I. Copy icons ────────────────────────────────────────────────
  test.describe('Copy', () => {
    test('Copy Manuscript ID → clipboard matches API', { tag: '@IL-040' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentCompleted')
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      await invoiceListPage.validateCopyManuscriptId(0, response)
    })

    test('Copy Invoice ID → clipboard matches API', { tag: '@IL-041' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentCompleted')
      if (response.invoices.length === 0) { Logger.info('No rows with an Invoice ID — skipping'); return }
      await invoiceListPage.validateCopyInvoiceId(0, response)
    })
  })

  // ── Select author ────────────────────────────────────────────────
  test.describe('Select author', () => {
    test('Corresponding Author link navigates to the user profile', { tag: '@IL-049' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentCompleted')
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      await invoiceListPage.verifyAuthorNavigates(0, response)
    })
  })

  // ── J. Card badges ───────────────────────────────────────────────
  test.describe('Card badges', () => {
    test('Due-date badge reflects dateWarning', { tag: '@IL-042' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentPending')
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      await invoiceListPage.validateDueDateBadges(response)
    })

    test('ORCID badge shows only when the author has an ORCID', { tag: '@IL-043' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentCompleted')
      if (response.invoices.length === 0) { Logger.info('No rows — skipping'); return }
      await invoiceListPage.validateOrcidBadges(response)
    })

    test('Overdue badge shows when the invoice due date is in the past (Payment pending)', { tag: '@IL-051' }, async ({ invoiceListPage }) => {
      const response = await invoiceListPage.selectTab('PaymentPending')
      if (response.invoices.length === 0) { Logger.info('No payment-pending rows — skipping'); return }
      await invoiceListPage.validateOverdueByDueDate(response)
    })
  })

  // ── K. Payment method (only on Payment completed) ────────────────
  test.describe('Payment method', () => {
    test('Payment method matches API on Payment completed; absent on Payment pending', { tag: '@IL-070' }, async ({ invoiceListPage }) => {
      const completed = await invoiceListPage.selectTab('PaymentCompleted')
      if (completed.invoices.length === 0) { Logger.info('No payment-completed rows — skipping'); return }
      await invoiceListPage.validatePaymentMethod(completed)
      // Payment-pending is invoice-by-definition, so the card omits the Payment method field there.
      const pending = await invoiceListPage.selectTab('PaymentPending')
      if (pending.invoices.length > 0) await invoiceListPage.verifyPaymentMethodAbsent()
    })
  })
})
