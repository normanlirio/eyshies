import type { APIRequestContext } from '@playwright/test';
import fs from 'fs';
import * as path from 'path';

export interface DownloadOptions {
  maxRetries?: number;
  batchSize?: number;
  delayBetweenBatches?: number;
  skipExisting?: boolean;
}

export interface DownloadResult {
  licenseID: string;
  success: boolean;
  filePath?: string;
  fileSize?: number;
  error?: string;
  attempts?: number;
}

export class PDFDownloader {
  private readonly endpoint: string;
  private readonly downloadDir: string;
  private readonly maxRetries: number;
  private readonly batchSize: number;
  private readonly delayBetweenBatches: number;
  private readonly skipExisting: boolean;

  constructor(
    endpoint: string,
    downloadDir: string,
    options: DownloadOptions = {}
  ) {
    this.endpoint = endpoint;
    this.downloadDir = downloadDir;
    this.maxRetries = options.maxRetries ?? 5;
    this.batchSize = options.batchSize ?? 5;
    this.delayBetweenBatches = options.delayBetweenBatches ?? 2000;
    this.skipExisting = options.skipExisting ?? true;

    if (!fs.existsSync(downloadDir)) {
      fs.mkdirSync(downloadDir, { recursive: true });
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async downloadPDF(
    request: APIRequestContext,
    licenseID: string
  ): Promise<DownloadResult> {
    const filePath = path.join(this.downloadDir, `${licenseID}.pdf`);

    if (this.skipExisting && fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
      return {
        licenseID,
        success: true,
        filePath,
        fileSize: fs.statSync(filePath).size,
        attempts: 0
      };
    }

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const pdfResponse = await request.get(this.endpoint + licenseID);

        if (!pdfResponse.ok()) {
          throw new Error(`HTTP status ${pdfResponse.status()}`);
        }

        const pdfBuffer = Buffer.from(await pdfResponse.body());

        if (pdfBuffer.length === 0) {
          throw new Error('Empty response body');
        }

        fs.writeFileSync(filePath, pdfBuffer);

        const stats = fs.statSync(filePath);
        if (stats.size === 0) {
          throw new Error('Downloaded file is empty');
        }

        return {
          licenseID,
          success: true,
          filePath,
          fileSize: stats.size,
          attempts: attempt
        };

      } catch (err) {
        if (attempt < this.maxRetries) {
          const waitTime = Math.pow(2, attempt) * 1000;
          await this.delay(waitTime);
        }
      }
    }

    return {
      licenseID,
      success: false,
      error: `Failed after ${this.maxRetries} attempts`,
      attempts: this.maxRetries
    };
  }

  async downloadBatch(
    request: APIRequestContext,
    licenseIDs: string[],
    onProgress?: (completed: number, total: number, result: DownloadResult) => void
  ): Promise<DownloadResult[]> {
    const results: DownloadResult[] = [];
    let completed = 0;
    const total = licenseIDs.length;

    for (let i = 0; i < licenseIDs.length; i += this.batchSize) {
      const batch = licenseIDs.slice(i, i + this.batchSize);

      const batchResults = await Promise.all(
        batch.map(async id => {
          const result = await this.downloadPDF(request, id);
          completed++;
          if (onProgress) {
            onProgress(completed, total, result);
          }
          return result;
        })
      );

      results.push(...batchResults);

      if (i + this.batchSize < licenseIDs.length) {
        await this.delay(this.delayBetweenBatches);
      }
    }

    return results;
  }

  async downloadWithRetryLoop(
    request: APIRequestContext,
    licenseIDs: string[],
    maxLoops: number = 3,
    onProgress?: (completed: number, total: number, result: DownloadResult) => void
  ): Promise<{ succeeded: DownloadResult[], failed: DownloadResult[] }> {
    let remainingIDs = [...licenseIDs];
    const allResults: DownloadResult[] = [];
    let loopCount = 0;

    while (remainingIDs.length > 0 && loopCount < maxLoops) {
      loopCount++;
      const results = await this.downloadBatch(request, remainingIDs, onProgress);

      allResults.push(...results);
      remainingIDs = results.filter(r => !r.success).map(r => r.licenseID);

      if (remainingIDs.length > 0 && loopCount < maxLoops) {
        await this.delay(this.delayBetweenBatches * 2);
      }
    }

    return {
      succeeded: allResults.filter(r => r.success),
      failed: allResults.filter(r => !r.success)
    };
  }

  cleanupDownloads(): void {
    if (fs.existsSync(this.downloadDir)) {
      const files = fs.readdirSync(this.downloadDir);
      files.forEach(file => {
        if (file.endsWith('.pdf')) {
          fs.unlinkSync(path.join(this.downloadDir, file));
        }
      });
    }
  }
}