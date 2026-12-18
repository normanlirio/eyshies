import { test } from '@fixtures/base.fixture';
import { Logger } from '@utils/logger';
import type { InvoiceRow } from '@pages/admin/InvoiceManagementPage';
import {
    invoiceStatus,
    invoiceStatusFilterTabs,
    invoiceTabOrder,
    searchableInvoiceColumns,
    invoiceActionNavigationTests,
    invoiceActionVisibilityTests,
    expectedActionByStatus,
    expectedCurrencyOptions,
    requiredCreateFormLabels,
    nonRequiredCreateFormLabels,
    manageInvoiceEditTests,
    invoiceAction,
    sourceTabForAction,
} from 'src/data/testData';

test.describe('Invoice Management Tests', () => {

    test.beforeEach(async ({ invoiceManagementPage }) => {
        Logger.info('Starting test setup')
        await invoiceManagementPage.navigateWithAuth()
        await invoiceManagementPage.validatePage()
        await invoiceManagementPage.dismissPrivacyPopup()
        Logger.info('Invoice Management Page loaded successfully')
    })

    test.describe('Status Filtering', () => {

        test(`Default tab is 'All' on page load`, { tag: '@IM-001' }, async ({ invoiceManagementPage }) => {
            Logger.info(`Test: default 'All' tab on load`)
            await invoiceManagementPage.validateDefaultAllTab()
            Logger.info('Test completed successfully')
        })

        for (const [index, key] of invoiceStatusFilterTabs.entries()) {
            const testId = `IM-${String(2 + index).padStart(3, '0')}`
            test(`Filter by '${invoiceStatus[key]}'`, { tag: `@${testId}` }, async ({ invoiceManagementPage }) => {
                Logger.info(`Test: filter by '${invoiceStatus[key]}'`)
                await invoiceManagementPage.validateStatusFilter(key)
                Logger.info('Test completed successfully')
            })
        }
    })

    test.describe('Search Invoices', () => {
        for (const [index, header] of searchableInvoiceColumns.entries()) {
            const testId = `IM-${String(7 + index).padStart(3, '0')}`
            test(`Search by ${header} returns matching rows`, { tag: `@${testId}` }, async ({ invoiceManagementPage }) => {
                Logger.info(`Test: Search by ${header}`)

                const query = await invoiceManagementPage.applyColumnFilter(header)
                await invoiceManagementPage.verifyAtLeastOneSearchResult(query)
                await invoiceManagementPage.verifyAtLeastOneRowMatchesInColumn(query, header)

                Logger.info('Test completed successfully')
            })
        }

        test(`Search with no matches displays empty state`, { tag: '@IM-011' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Search with no matches displays empty state')

            await invoiceManagementPage.typeSearch('Testing101Automation')
            await invoiceManagementPage.verifyEmptyStateInActiveTab()
            await invoiceManagementPage.verifyRowCountEquals(0)

            Logger.info('Test completed successfully')
        })

        test(`Clearing the search restores full list`, { tag: '@IM-012' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Clearing the search restores full list')

            const baselineRowCount = await invoiceManagementPage.captureBaselineRowCount()
            await invoiceManagementPage.applyColumnFilter('Article Title')
            await invoiceManagementPage.verifyRowCountAtMost(baselineRowCount)
            await invoiceManagementPage.clearSearch()
            await invoiceManagementPage.verifyRowCountEquals(baselineRowCount, { timeout: 15000 })

            Logger.info('Test completed successfully')
        })
    })

    test.describe('Pagination', () => {

        test(`Records per page reflects displayed row count`, { tag: '@IM-013' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Records per page reflects displayed row count')

            const pageSize = await invoiceManagementPage.getCurrentPageSize()
            const total = await invoiceManagementPage.getActiveTabBadgeCount()
            const range = await invoiceManagementPage.getDisplayedRange()
            const visibleCount = await invoiceManagementPage.getVisibleRowCount()
            await invoiceManagementPage.verifyVisibleCountMatchesPageSize(visibleCount, pageSize, total)
            await invoiceManagementPage.verifyFooterRangeMatchesPageSize(range, pageSize)

            Logger.info('Test completed successfully')
        })

        for (const [index, key] of invoiceTabOrder.entries()) {
            const testId = `IM-${String(14 + index).padStart(3, '0')}`
            test(`Records-per-page dropdown on '${invoiceStatus[key]}' matches the >50 rule`, { tag: `@${testId}` }, async ({ invoiceManagementPage }) => {
                Logger.info(`Test: dropdown visibility on '${invoiceStatus[key]}' tab`)

                await invoiceManagementPage.switchToTab(key)
                const badge = await invoiceManagementPage.getBadgeCount(key)
                await invoiceManagementPage.verifyPageSizeDropdownVisibilityForBadge(key, badge)

                Logger.info('Test completed successfully')
            })
        }

        test(`Each records-per-page option changes the displayed row count`, { tag: '@IM-020' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Each page-size option changes displayed rows')

            const total = await invoiceManagementPage.getActiveTabBadgeCount()
            const options = await invoiceManagementPage.getAvailablePageSizes()
            Logger.info(`Available page-size options: [${options.join(', ')}] (total rows: ${total})`)

            for (const size of options) {
                await invoiceManagementPage.setPageSize(size)
                const visibleCount = await invoiceManagementPage.getVisibleRowCount()
                await invoiceManagementPage.verifyVisibleCountMatchesPageSize(visibleCount, size, total)
            }

            Logger.info('Test completed successfully')
        })

        test(`Next/previous page navigation preserves row continuity`, { tag: '@IM-021' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Pagination next/prev preserves row continuity')

            const multiPage = await invoiceManagementPage.hasMultiplePages()
            if(!multiPage) {
                Logger.info('Pagination is not active on the current view (single page of data)')
                return
            }

            const page1Range = await invoiceManagementPage.getDisplayedRange()
            const page1Rows = await invoiceManagementPage.getInvoiceRows()
            const page1LastRow = page1Rows[page1Rows.length - 1]

            await invoiceManagementPage.clickNextPage()
            await invoiceManagementPage.verifyFooterStartsAt(page1Range.to + 1)
            await invoiceManagementPage.verifyFirstRowDiffersFrom(page1LastRow)

            await invoiceManagementPage.clickPrevPage()
            await invoiceManagementPage.verifyFooterRangeEquals(page1Range)
            await invoiceManagementPage.verifyRowOrderUnchanged(page1Rows)

            Logger.info('Test completed successfully')
        })

        test(`Previous button disabled on first page`, { tag: '@IM-022' }, async ({ invoiceManagementPage }) => {
            test.fail(true, 'Known product issue: IM pagination wraps Prev/Next on boundary instead of disabling. Tracked for a future sprint; remove this annotation once the fix lands.')
            Logger.info(`Test: 'Previous page' disabled on first page`)

            const multiPage = await invoiceManagementPage.hasMultiplePages()
            if (!multiPage) {
                Logger.info('Pagination is not active on the current view (single page of data)')
                return
            }

            await invoiceManagementPage.verifyFooterStartsAt(1)
            await invoiceManagementPage.verifyPrevButtonDisabled()

            Logger.info('Test completed successfully')
        })

        test(`Next button disabled on last page`, { tag: '@IM-023' }, async ({ invoiceManagementPage }) => {
            test.fail(true, 'Known product issue: IM pagination wraps Prev/Next on boundary instead of disabling. Tracked for a future sprint; remove this annotation once the fix lands.')
            Logger.info(`Test: 'Next page' disabled on last page`)

            const multiPage = await invoiceManagementPage.hasMultiplePages()
            if (!multiPage) {
                Logger.info('Pagination is not active on the current view (single page of data)')
                return
            }

            await invoiceManagementPage.navigateToLastPage()
            await invoiceManagementPage.verifyNextButtonDisabled()

            Logger.info('Test completed successfully')
        })

        test(`Pagination footer total not refreshed by search`, { tag: '@IM-024' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Pagination footer total unchanged by search (known product quirk)')

            const baselineRange = await invoiceManagementPage.getDisplayedRange()
            await invoiceManagementPage.applyColumnFilter('Article Title')
            await invoiceManagementPage.verifyFooterTotalEquals(baselineRange.total)

            Logger.info('Test completed successfully')
        })
    })

    test.describe('Invoice Actions', () => {
        for (const t of invoiceActionNavigationTests) {
            test(`Random row — '${t.action}' navigates to expected form`, { tag: `@${t.id}` }, async ({ invoiceManagementPage, invoiceFormPage }) => {
                Logger.info(`Test: Random '${t.action}' click on '${invoiceStatus[t.sourceTab]}' tab`)

                await invoiceManagementPage.switchToTab(t.sourceTab)
                // clickRandomActionInRow guarantees a non-empty publicationId (it filters
                // candidates on publicationId and asserts at least one exists).
                const picked = await invoiceManagementPage.clickRandomActionInRow(t.action)

                await invoiceManagementPage.verifyNavigatedToInvoiceForm(picked.publicationId!, {
                    invoiceIdMode: t.invoiceIdMode,
                    invoiceId: t.invoiceIdMode === 'with-id' ? picked.actionInvoiceId : undefined,
                })

                await invoiceFormPage.validatePage()
                await invoiceFormPage.verifyMatchesPickedRow(picked)

                Logger.info('Test completed successfully')
            })
        }

        for (const t of invoiceActionVisibilityTests) {
            const expectedAction = expectedActionByStatus[t.statusKey]
            test(`Available actions for status '${invoiceStatus[t.statusKey]}'`, { tag: `@${t.id}` }, async ({ invoiceManagementPage }) => {
                Logger.info(`Test: action visibility on '${invoiceStatus[t.statusKey]}' tab`)

                await invoiceManagementPage.switchToTab(t.statusKey)
                if (expectedAction === 'None') {
                    await invoiceManagementPage.verifyAllRowsHaveNoAction()
                } else if (expectedAction) {
                    await invoiceManagementPage.verifyAllRowsHaveActionText(expectedAction)
                } else {
                    throw new Error(`No expectedAction mapped for status key '${t.statusKey}' — update expectedActionByStatus in src/data/testData.ts`)
                }

                Logger.info('Test completed successfully')
            })
        }
    })

    test.describe('Tags', () => {
        const uniqueTag = () => `qatag${Math.floor(Math.random() * 1_000_000)}`

        test('Add tag persists after page refresh', { tag: '@IM-033' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Add tag persists after refresh')

            const tag = uniqueTag()
            const { publicationId } = await invoiceManagementPage.pickDistinctTaggableRow(0)
            try {
                await invoiceManagementPage.addTag(publicationId!, tag)
                await invoiceManagementPage.verifyTagVisible(publicationId!, tag)   // before refresh
                await invoiceManagementPage.reloadAndRevalidate()
                await invoiceManagementPage.verifyTagVisible(publicationId!, tag)   // after refresh
            } finally {
                await invoiceManagementPage.removeTagIfPresent(publicationId!, tag)
            }

            Logger.info('Test completed successfully')
        })

        test('Remove tag persists after page refresh', { tag: '@IM-034' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Remove tag persists after refresh')

            const tag = uniqueTag()
            const { publicationId } = await invoiceManagementPage.pickDistinctTaggableRow(1)
            try {
                // Precondition: a tag previously added on a known row (and persisted).
                await invoiceManagementPage.addTag(publicationId!, tag)
                await invoiceManagementPage.reloadAndRevalidate()
                await invoiceManagementPage.verifyTagVisible(publicationId!, tag)

                // Act: remove + refresh → tag must stay gone.
                await invoiceManagementPage.removeTag(publicationId!, tag)
                await invoiceManagementPage.reloadAndRevalidate()
                await invoiceManagementPage.verifyTagAbsent(publicationId!, tag)
            } finally {
                await invoiceManagementPage.removeTagIfPresent(publicationId!, tag)
            }

            Logger.info('Test completed successfully')
        })

        test('Tag persists across status transition', { tag: '@IM-035' }, async ({ invoiceManagementPage }) => {
            Logger.info('Test: Tag persists across status grouping')
            const tag = uniqueTag()
            const row = await invoiceManagementPage.pickDistinctTaggableRow(2)
            const statusTab = invoiceManagementPage.tabKeyForStatus(row.status!)
            try {
                await invoiceManagementPage.addTag(row.publicationId!, tag)
                await invoiceManagementPage.verifyTagVisible(row.publicationId!, tag)

                await invoiceManagementPage.reloadAndRevalidate()
                await invoiceManagementPage.switchToTab(statusTab)
                await invoiceManagementPage.typeSearch(row.invoiceId!)
                await invoiceManagementPage.verifyTagVisible(row.publicationId!, tag)
            } finally {
                await invoiceManagementPage.removeTagIfPresent(row.publicationId!, tag)
            }

            Logger.info('Test completed successfully')
        })
    })

    test.describe('x Invoice Form', () => {
        const createSourceTab = sourceTabForAction(invoiceAction.Create)
        let pickedRow: InvoiceRow

        test.beforeEach(async ({ invoiceManagementPage, invoiceFormPage }) => {
            await invoiceManagementPage.switchToTab(createSourceTab)
            pickedRow = await invoiceManagementPage.clickRandomActionInRow(invoiceAction.Create)
            await invoiceFormPage.validatePage()
        })

        test(`Required-field markers on Create form (Currency, Account)`, { tag: '@IM-036' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: required-field markers`)
            await invoiceFormPage.verifyRequiredLabels(requiredCreateFormLabels, nonRequiredCreateFormLabels)
            Logger.info('Test completed successfully')
        })

        test(`Currency dropdown contains expected currencies`, { tag: '@IM-037' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: Currency dropdown options`)
            await invoiceFormPage.verifyDropdownOptions('Currency', () => invoiceFormPage.getCurrencyOptions(), {
                mustContain: expectedCurrencyOptions,
                minCount: 51,
            })
            Logger.info('Test completed successfully')
        })

        test(`Account dropdown is populated`, { tag: '@IM-038' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: Account dropdown options`)
            await invoiceFormPage.verifyDropdownOptions('Account', () => invoiceFormPage.getAccountOptions(), {
                minCount: 1,
            })
            Logger.info('Test completed successfully')
        })

        test(`Sidebar prefilled with manuscript context from picked row`, { tag: '@IM-039' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: sidebar prefill`)
            await invoiceFormPage.verifyMatchesPickedRow(pickedRow)
            Logger.info('Test completed successfully')
        })

        test(`ADD NEW LINE adds an empty line item`, { tag: '@IM-040' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: ADD NEW LINE`)
            await invoiceFormPage.verifyAddNewLineIncrementsCount()
            Logger.info('Test completed successfully')
        })

        test(`Line item auto-calculation (Quantity × Price = Sum)`, { tag: '@IM-041' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: line item auto-calc`)
            // First line (index 0) is auto-created by the form.
            await invoiceFormPage.verifyLineAutoCalculation(0, 3, 100)
            Logger.info('Test completed successfully')
        })

        test(`Status banner reads 'No invoice created'`, { tag: '@IM-042' }, async ({ invoiceFormPage }) => {
            Logger.info(`Test: status banner`)
            await invoiceFormPage.verifyStatusBanner(/no invoice created/i)
            Logger.info('Test completed successfully')
        })
    })

    test.describe('Manage Invoice Form', () => {
        // Source tab is derived from the action→tab driver table — no hardcoded key.
        const manageSourceTab = sourceTabForAction(invoiceAction.Manage)

        for (const [editIndex, t] of manageInvoiceEditTests.entries()) {
            test(`Edit ${t.fieldLabel} persists across reload (with revert)`, { tag: `@${t.id}` }, async ({ invoiceManagementPage, invoiceFormPage }) => {
                Logger.info(`Test: edit ${t.fieldLabel} + revert (compare=${t.compareMode})`)

                await invoiceManagementPage.switchToTab(manageSourceTab)
                await invoiceManagementPage.clickRandomActionInRow(invoiceAction.Manage, { candidateIndex: editIndex })
                await invoiceFormPage.validatePage()

                // Resolve which getter/setter pair to use based on the field label.
                const reader = pickReader(invoiceFormPage, t.fieldLabel)
                const writer = pickWriter(invoiceFormPage, t.fieldLabel)
                // numeric fields are written normalized (String(parseFloat) → '.00' becomesx
                // a validation-safe '0'); verifyFieldEquals compares numerically.
                const normalize = (v: string): string =>
                    t.compareMode === 'numeric' ? String(parseFloat(v)) : v

                const original = await reader()
                const testValue = t.testValueFn()
                Logger.info(`Original ${t.fieldLabel} = '${original}'; will set to '${testValue}'`)

                let phase1Failed = false
                try {
                    // Phase 1 — edit + save + reload + assert persisted
                    await writer(normalize(testValue))
                    await invoiceFormPage.saveChanges()
                    await invoiceFormPage.reloadAndWaitForForm()
                    await invoiceFormPage.verifyFieldEquals(reader, testValue, t.compareMode, t.fieldLabel)
                } catch (err) {
                    phase1Failed = true
                    throw err
                } finally {
                    // Phase 2 — revert + save (always runs). Guarded so a revert error
                    // doesn't mask the more-informative phase-1 error.
                    try {
                        await writer(normalize(original))
                        await invoiceFormPage.saveChanges()
                        await invoiceFormPage.reloadAndWaitForForm()
                        await invoiceFormPage.verifyFieldEquals(reader, original, t.compareMode, t.fieldLabel)
                    } catch (revertErr) {
                        if (phase1Failed) {
                            Logger.warn(`Revert also failed (likely same root cause as phase 1): ${revertErr instanceof Error ? revertErr.message.split('\n')[0] : revertErr}`)
                        } else {
                            throw revertErr
                        }
                    }
                }

                Logger.info('Test completed successfully')
            })
        }
    })

    test.describe('Invoice Document', () => {
        const documentSourceTab = sourceTabForAction(invoiceAction.View)

        test(`'Download invoice attachment' opens a valid PDF in a new tab`, { tag: '@IM-047' }, async ({ invoiceManagementPage, invoiceFormPage }) => {
            Logger.info('Test: invoice attachment opens as a valid PDF in a new tab')

            await invoiceManagementPage.switchToTab(documentSourceTab)
            const picked = await invoiceManagementPage.clickRandomActionInRow(invoiceAction.View)
            await invoiceFormPage.validatePage()

            // Action → structure verifier → content verifier (each single-purpose).
            const pdf = await invoiceFormPage.fetchAttachmentPdf()
            await invoiceFormPage.verifyValidPdf(pdf)
            // The document must reflect THIS invoice — assert its own identifiers appear.
            const expectedTokens = [picked.actionInvoiceId, picked.manuscriptId].filter((t): t is string => !!t)
            await invoiceFormPage.verifyPdfContainsTokens(pdf.bytes, expectedTokens)

            Logger.info('Test completed successfully')
        })
    })
})

// ── Local helpers — wire the driver table's field label to the right page-object accessors ──

function pickReader(form: import('@pages/admin/InvoiceFormPage').InvoiceFormPage, label: string): () => Promise<string> {
    switch (label) {
        case 'Invoice Ref ID': return () => form.getInvoiceRefId()
        case 'Invoice Due Date': return () => form.getInvoiceDueDate()
        case 'Exchange Rate': return () => form.getExchangeRate()
        case 'Payment Charge': return () => form.getPaymentCharge()
        default: throw new Error(`No reader mapped for field label '${label}' — update pickReader()`)
    }
}

function pickWriter(form: import('@pages/admin/InvoiceFormPage').InvoiceFormPage, label: string): (v: string) => Promise<void> {
    switch (label) {
        case 'Invoice Ref ID': return (v) => form.setInvoiceRefId(v)
        case 'Invoice Due Date': return (v) => form.setInvoiceDueDate(v)
        case 'Exchange Rate': return (v) => form.setExchangeRate(v)
        case 'Payment Charge': return (v) => form.setPaymentCharge(v)
        default: throw new Error(`No writer mapped for field label '${label}' — update pickWriter()`)
    }
}
