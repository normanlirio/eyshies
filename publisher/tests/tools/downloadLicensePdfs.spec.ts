import { test, expect } from '../../src/fixtures/base.fixture';
import { PDFDownloader } from '../../src/utils/pdfDownloader';
import { readExcelFile } from '../../src/utils/excelUtils';
import fs from 'fs';
import * as path from 'path';

test.setTimeout(0);

test.describe('License PDF Downloads', () => {
  const excelFilePath = path.join(process.cwd(), 'src/data/files/ChronosHubIDs.xlsx');
  const sheetName = 'billing';
  const downloadDir = path.join(process.cwd(), 'src/data/downloadedFiles');
  const pdfEndpoint = '/handlers/output/PDFRequestHandler.ashx?data=PublisherOptionAgreementLicense&action=output&key=';

  test('Download all PDFs with batch processing and continuous retry', async ({ request }) => {
    console.log('Starting PDF download process...\n');

    const excelDataRaw = readExcelFile(excelFilePath, sheetName, 0);
    const allLicenseIDs = excelDataRaw
      .map((row: any) => row.licenseID || row.id || Object.values(row)[0])
      .filter(Boolean);

    console.log(`Found ${allLicenseIDs.length} license IDs in Excel file`);

    // Filter out already downloaded files upfront for speed
    const remainingIDs = allLicenseIDs.filter(id => {
      const filePath = path.join(downloadDir, `${id}.pdf`);
      if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
        console.log(`Skipping ${id}: already downloaded`);
        return false;
      }
      return true;
    });

    const alreadyDownloaded = allLicenseIDs.length - remainingIDs.length;
    console.log(`\nAlready downloaded: ${alreadyDownloaded}`);
    console.log(`Remaining to download: ${remainingIDs.length}\n`);

    if (remainingIDs.length === 0) {
      console.log('All PDFs already downloaded!');
      expect(remainingIDs.length).toBe(0);
      return;
    }

    const downloader = new PDFDownloader(pdfEndpoint, downloadDir, {
      maxRetries: 5,
      batchSize: 5,
      delayBetweenBatches: 2000,
      skipExisting: false // We already filtered, no need to check again
    });

    let pendingIDs = [...remainingIDs];
    let attemptNumber = 1;
    let totalDownloaded = 0;
    const startTime = Date.now();

    // Keep retrying until all files are downloaded
    while (pendingIDs.length > 0) {
      console.log(`\n${'='.repeat(60)}`);
      console.log(`Attempt #${attemptNumber}: ${pendingIDs.length} PDFs remaining`);
      console.log(`${'='.repeat(60)}\n`);

      const results = await downloader.downloadBatch(
        request,
        pendingIDs,
        (completed, total, result) => {
          const percent = ((completed / total) * 100).toFixed(1);
          const status = result.success ? '✓' : '✗';
          const sizeInfo = result.fileSize ? `(${(result.fileSize / 1024).toFixed(1)} KB)` : '';

          console.log(
            `[${percent}%] ${status} ${result.licenseID} ${sizeInfo} - Attempt ${result.attempts}`
          );
        }
      );

      const succeeded = results.filter(r => r.success);
      const failed = results.filter(r => !r.success);

      totalDownloaded += succeeded.length;

      console.log(`\nBatch complete: ${succeeded.length} succeeded, ${failed.length} failed`);

      // Update pending IDs to only those that failed
      pendingIDs = failed.map(r => r.licenseID);

      if (pendingIDs.length > 0) {
        console.log(`Retrying ${pendingIDs.length} failed downloads...`);
        await new Promise(resolve => setTimeout(resolve, 3000)); // Wait 3s before next attempt
      }

      attemptNumber++;
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    console.log('\n' + '='.repeat(60));
    console.log('Download Complete!');
    console.log('='.repeat(60));
    console.log(`Total files: ${allLicenseIDs.length}`);
    console.log(`New downloads: ${totalDownloaded}`);
    console.log(`Already existed: ${alreadyDownloaded}`);
    console.log(`Total attempts: ${attemptNumber - 1}`);
    console.log(`Duration: ${duration}s`);
    console.log(`Files saved to: ${downloadDir}`);
    console.log('='.repeat(60));

    // Assert all files were downloaded
    expect(pendingIDs.length).toBe(0);
  });
});
