import { test } from '../../src/fixtures/base.fixture';
import { Logger } from '../../src/utils/logger';
import { ArticleAPIItem } from '../../src/helpers/types/article.types';
import { envConfig } from '../../src/config/environment.config';
import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';

test.describe('Old vs New Article List', () => {

    test.beforeEach(async ({ dashboardPage }) => {
        await dashboardPage.navigateWithAuth()
        await dashboardPage.verifyHomePageLoaded()
    })

    test('Get discrepancies between old and new all article page', async ({ dashboardPage, oldPublicationPage, publicationPage }) => {
        test.setTimeout(4200000) // 70 min — pagination ~8 min + API ~28 min at CONCURRENCY=10

        const { articles: oldArticles, duplicates } = await oldPublicationPage.collectAllArticlesPaginated()
        Logger.info(`Old page: ${oldArticles.length} articles loaded`)

        await dashboardPage.navigateWithAuth()

        const apiArticles = await publicationPage.getAllArticlesForComparison()
        Logger.info(`New API: ${apiArticles.length} articles fetched`)

        if (apiArticles.length === 0) {
            Logger.warn('⚠️  API returned 0 articles — all discrepancies below are likely caused by this.')
        } else {
            const byStatus = apiArticles.reduce<Record<string, number>>((acc, a) => {
                const s = a.articleStatus ?? 'Unknown'
                acc[s] = (acc[s] ?? 0) + 1
                return acc
            }, {})
            Logger.info(`API articles by status: ${JSON.stringify(byStatus)}`)

            Logger.info('API sample titles (first 3):')
            apiArticles.slice(0, 3).forEach((a, i) =>
                Logger.info(`  [${i + 1}] "${a.title ?? '(no title)'}" [${a.articleStatus}]`)
            )

            Logger.info('Old UI sample titles (first 3):')
            oldArticles.slice(0, 3).forEach((a, i) =>
                Logger.info(`  [${i + 1}] "${a.title}" [${a.status}]`)
            )
        }

        const apiTitleCount = new Map<string, { count: number; article: ArticleAPIItem }>()
        for (const a of apiArticles) {
            const key = (a.title ?? '').trim().toLowerCase()
            if (!key) continue
            const existing = apiTitleCount.get(key)
            if (existing) existing.count++
            else apiTitleCount.set(key, { count: 1, article: a })
        }

        const oldTitleCount = new Map<string, number>()
        for (const a of oldArticles) {
            const key = a.title.toLowerCase()
            oldTitleCount.set(key, (oldTitleCount.get(key) ?? 0) + 1)
        }

        const discrepancies: string[] = []
        type DiscrepancyRow = { Type: string; Status: string; Title: string; 'Manuscript ID': string; Detail: string }
        const discrepancyRows: DiscrepancyRow[] = []

        const seenMissing = new Set<string>()
        for (const { title, status } of oldArticles) {
            const key = title.toLowerCase()
            if (!apiTitleCount.has(key) && !seenMissing.has(key)) {
                seenMissing.add(key)
                discrepancies.push(`MISSING FROM NEW UI | Status: ${status} | "${title}"`)
                discrepancyRows.push({ Type: 'MISSING FROM NEW UI', Status: status, Title: title, 'Manuscript ID': '', Detail: '' })
            }
        }

        const seenApiMissing = new Set<string>()
        for (const article of apiArticles) {
            const apiTitle = (article.title ?? '').trim()
            const key = apiTitle.toLowerCase()
            if (apiTitle && !oldTitleCount.has(key) && !seenApiMissing.has(key)) {
                seenApiMissing.add(key)
                discrepancies.push(`MISSING FROM OLD UI | Status: ${article.articleStatus} | "${apiTitle}" [${article.manuscriptId ?? ''}]`)
                discrepancyRows.push({ Type: 'MISSING FROM OLD UI', Status: article.articleStatus ?? '', Title: apiTitle, 'Manuscript ID': article.manuscriptId ?? '', Detail: '' })
            }
        }

        for (const [key, oldCount] of oldTitleCount) {
            const apiEntry = apiTitleCount.get(key)
            const apiCount = apiEntry?.count ?? 0
            if (oldCount > apiCount) {
                const sample = oldArticles.find(a => a.title.toLowerCase() === key)
                const title = sample?.title ?? key
                discrepancies.push(`COUNT MISMATCH | Old UI: ${oldCount} × "${title}" — NEW UI: ${apiCount}`)
                discrepancyRows.push({ Type: 'COUNT MISMATCH', Status: sample?.status ?? '', Title: title, 'Manuscript ID': '', Detail: `Old UI: ${oldCount} — New UI: ${apiCount}` })
            }
        }

        for (const [key, { count: apiCount, article }] of apiTitleCount) {
            const oldCount = oldTitleCount.get(key) ?? 0
            if (apiCount > oldCount) {
                const title = article.title ?? key
                discrepancies.push(`COUNT MISMATCH | New UI: ${apiCount} × "${title}" — Old UI: ${oldCount}`)
                discrepancyRows.push({ Type: 'COUNT MISMATCH', Status: article.articleStatus ?? '', Title: title, 'Manuscript ID': article.manuscriptId ?? '', Detail: `Old UI: ${oldCount} — New UI: ${apiCount}` })
            }
        }

        Logger.info('='.repeat(60))
        Logger.info(`Old UI : ${oldArticles.length} articles`)
        Logger.info(`New UI: ${apiArticles.length} articles`)
        Logger.info(`Discrepancies: ${discrepancies.length}`)
        discrepancies.forEach(d => Logger.warn(d))

        if (duplicates.length > 0) {
            Logger.warn(`⚠️  Old UI — ${duplicates.length} duplicate title(s) with different UIDs:`)
            for (const { title, uids } of duplicates) {
                Logger.warn(`  Title: "${title}"`)
                uids.forEach((uid, i) => Logger.warn(`    [${i + 1}] UID: ${uid}`))
            }
        } else {
            Logger.info('Old UI — no duplicate titles with different UIDs found')
        }

        const apiDuplicates = [...apiTitleCount.entries()].filter(([, { count }]) => count > 1)
        if (apiDuplicates.length > 0) {
            Logger.warn(`⚠️  New UI — ${apiDuplicates.length} duplicate title(s) found in API:`)
            for (const [, { count, article }] of apiDuplicates) {
                Logger.warn(`  Title: "${article.title ?? ''}" (${count}×) [manuscriptId: ${article.manuscriptId ?? 'N/A'}]`)
            }
        } else {
            Logger.info('New UI — no duplicate titles found in API')
        }

        const config = envConfig.getConfig()
        const siteName = config.baseUrl
            .replace(/^https?:\/\//i, '')
            .replace(/\/$/, '')
            .replace(/[\\/:*?"<>|]/g, '_')
        const outputDir = path.resolve(__dirname, '../src/data/downloadedFiles')
        fs.mkdirSync(outputDir, { recursive: true })
        const filePath = path.join(outputDir, `${siteName}.xlsx`)

        const wb = XLSX.utils.book_new()

        const summaryData = [
            ['Site', siteName],
            ['Generated At', new Date().toISOString()],
            ['Old UI Articles', oldArticles.length],
            ['New UI Articles', apiArticles.length],
            ['Discrepancies', discrepancies.length],
            ['Old UI Duplicates', duplicates.length],
            ['New UI Duplicates', apiDuplicates.length],
        ]
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryData), 'Summary')

        const discSheet = XLSX.utils.json_to_sheet(
            discrepancyRows.length > 0
                ? discrepancyRows
                : [{ Type: '', Status: '', Title: 'No discrepancies found', 'Manuscript ID': '', Detail: '' }]
        )
        XLSX.utils.book_append_sheet(wb, discSheet, 'Discrepancies')

        const oldDupRows = duplicates.map(({ title, uids }) => ({
            Type: 'OLD UI DUPLICATE',
            Status: '',
            Title: title,
            'Manuscript ID': '',
            Detail: `${uids.length}× UIDs: ${uids.join(', ')}`,
        }))
        XLSX.utils.book_append_sheet(
            wb,
            XLSX.utils.json_to_sheet(
                oldDupRows.length > 0
                    ? oldDupRows
                    : [{ Type: '', Status: '', Title: 'No duplicates found', 'Manuscript ID': '', Detail: '' }]
            ),
            'Old UI Duplicates'
        )

        const newDupRows = apiDuplicates.map(([, { count, article }]) => ({
            Type: 'NEW UI DUPLICATE',
            Status: article.articleStatus ?? '',
            Title: article.title ?? '',
            'Manuscript ID': article.manuscriptId ?? '',
            Detail: `${count}× in API`,
        }))
        XLSX.utils.book_append_sheet(
            wb,
            XLSX.utils.json_to_sheet(
                newDupRows.length > 0
                    ? newDupRows
                    : [{ Type: '', Status: '', Title: 'No duplicates found', 'Manuscript ID': '', Detail: '' }]
            ),
            'New UI Duplicates'
        )

        XLSX.writeFile(wb, filePath)
        Logger.info(`📊 Excel report saved → ${filePath}`)

        Logger.info('='.repeat(60))
    })
})
