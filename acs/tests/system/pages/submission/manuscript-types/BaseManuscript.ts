import { Page, Locator } from '@playwright/test';
import { logger } from '../../../utils/logger.instance';
import { JournalSubmission } from './JournalSubmission';
import { test } from '@/system/fixtures/types/interfaces';
import { setTimeout } from 'timers';

type SectionClass<T = any> = new (page: Page) => T;

class BaseManuscript {
  protected static readonly BASE_DEFAULTS = {
    titlePrefix: 'automation_',
    authorName: 'Automation QA',
    authorRole: 'Corresponding Author',
  } as const;

  protected readonly page: Page;
  protected readonly logger = logger;
  private networkCapture: Array<{
    url: string;
    method: string;
    headers: Record<string, string>;
    postData?: string;
    timestamp: string;
    response?: {
      status: number;
      statusText: string;
      headers: Record<string, string>;
      body: any;
      contentType: string;
      size: string | null;
    };
  }> = [];
  private _sectionRegistry?: Map<
    string,
    { class: SectionClass; instance?: any }
  >;
  private _journalSubmission?: JournalSubmission;

  constructor(page: Page) {
    this.page = page;
  }

  getPage(): Page {
    return this.page;
  }

  /**
   * Get the section registry - override this in subclasses to add more sections
   */
  protected get sectionRegistry(): Map<
    string,
    { class: SectionClass; instance?: any }
  > {
    if (!this._sectionRegistry) {
      this._sectionRegistry = new Map();
    }
    return this._sectionRegistry;
  }

  /**
   * Lazy initialization factory for sections
   */
  protected initializeSection<T>(sectionName: string): T {
    const section = this.sectionRegistry.get(sectionName);

    if (!section) {
      throw new Error(
        `Section '${sectionName}' not registered. Available sections: ${Array.from(this.sectionRegistry.keys()).join(', ')}`,
      );
    }

    // Lazy initialization - create instance only when accessed
    if (!section.instance) {
      this.logger.debug(`Initializing section: ${sectionName}`);
      section.instance = new section.class(this.page);
    }

    return section.instance;
  }

  /**
   * Reset all section instances (useful after navigation)
   */
  reset(): void {
    if (this._sectionRegistry) {
      this._sectionRegistry.forEach((section) => {
        section.instance = undefined;
      });
      this.logger.debug('All sections reset');
    }
  }

  protected resetSections(): void {
    this.reset();
  }

  get completeSubmissionForm(): Locator {
    return this.journalSubmission.submissionFormContainer;
  }

  // Lazy-loaded getter for JournalSubmission
  protected get journalSubmission(): JournalSubmission {
    if (!this._journalSubmission) {
      this._journalSubmission = new JournalSubmission(this.page);
    }
    return this._journalSubmission;
  }

  // Delegated methods from JournalSubmission
  get saveSubmissionButton(): Locator {
    return this.journalSubmission.saveSubmissionButton;
  }

  getFormItemTexts() {
    return this.journalSubmission.getFormItemTexts();
  }

  /**
   * Get the modal instance for direct access if needed
   */

  get authorName(): string {
    return BaseManuscript.BASE_DEFAULTS.authorName;
  }
  getModal() {
    return this.journalSubmission.getModal();
  }

  // Side navigation methods - delegated to JournalSubmission
  getAllSideNavTexts() {
    return this.journalSubmission.getAllSideNavTexts();
  }

  getVisibleSideNavTexts() {
    return this.journalSubmission.getVisibleSideNavTexts();
  }

  // Backward compatibility
  getSideNavTexts() {
    return this.journalSubmission.getSideNavTexts();
  }

  // Actions - delegated to JournalSubmission
  /**
   * Click the save submission button
   */
  async clickSaveSubmissionButton(): Promise<void> {
    return this.journalSubmission.clickSaveSubmissionButton();
  }

  /**
   * Wait for a specific API response
   * @param urlPattern - URL pattern to match (can be partial URL)
   * @param timeout - Timeout in milliseconds (default: 30000)
   */
  async waitForApiResponse(
    urlPattern: string,
    timeout: number = 60000,
  ): Promise<void> {
    return this.journalSubmission.waitForApiResponse(urlPattern, timeout);
  }

  async clickReviewSubmission(): Promise<void> {
    return this.journalSubmission.clickReviewSubmission();
  }

  async clickSubmitManuscriptButton(): Promise<void> {
    return this.journalSubmission.clickSubmitManuscriptButton();
  }

  async clickReturnToFormButton(): Promise<void> {
    return this.journalSubmission.clickReturnToFormButton();
  }

  /**
   * Click the return home button in the modal
   */
  async returnHome(): Promise<void> {
    return this.journalSubmission.returnHome();
  }

  async attachRequestPayload(): Promise<string | null> {
    const SUBMISSION_URL = '/Core/Publications/publications?userId';

    return new Promise((resolve) => {
      let payloadCaptured = false;

      this.page.on('request', async (request) => {
        if (!payloadCaptured && request.url().includes(SUBMISSION_URL)) {
          const payload = request.postData() ?? '';
          payloadCaptured = true;

          await test.info().attach('submission-request-payload', {
            body: payload,
            contentType: 'application/json',
          });

          resolve(payload);
        }
      });

      this.page.on('response', async (response) => {
        if (response.url().includes(SUBMISSION_URL)) {
          const status = response.status();
          const statusText = response.statusText();
          let body: any = null;
          try {
            const text = await response.text();
            body = JSON.parse(text);
          } catch {
            // keep null
          }

          await test.info().attach('submission-response', {
            body: JSON.stringify({ httpCode: status, status: statusText, body }, null, 2),
            contentType: 'application/json',
          });
        }
      });

      // Timeout after 30 seconds if no matching request
      setTimeout(() => {
        if (!payloadCaptured) {
          resolve(null);
        }
      }, 30000);
    });
  }

  /**
   * Capture the AI data-extraction call (extractV2) and attach its request
   * metadata + response (HTTP code + body) — or the network failure — to the
   * test report. This is the call that drives the "Data Extraction Error"
   * popup when it fails/times out under CI load.
   *
   * Register this BEFORE uploading the manuscript, since that upload triggers
   * extraction. Resolves once a response/failure is seen (or after timeoutMs).
   */
  async attachExtractionPayload(timeoutMs: number = 180000): Promise<void> {
    const EXTRACTION_URL = '/Integration/AI/Extractor/legacy/extractV2';

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      this.page.on('request', async (request) => {
        if (!request.url().includes(EXTRACTION_URL)) return;
        const headers = request.headers();
        await test.info().attach('extraction-request', {
          body: JSON.stringify(
            {
              method: request.method(),
              url: request.url(),
              contentType: headers['content-type'] ?? null,
              note: 'body is the uploaded manuscript (binary, omitted)',
            },
            null,
            2,
          ),
          contentType: 'application/json',
        });
      });

      this.page.on('response', async (response) => {
        if (!response.url().includes(EXTRACTION_URL)) return;
        const httpCode = response.status();
        const statusText = response.statusText();
        let body: unknown = null;
        try {
          const text = await response.text();
          try {
            body = JSON.parse(text);
          } catch {
            body = text;
          }
        } catch {
          // response body may be unavailable (e.g. aborted) — keep null
        }
        await test.info().attach('extraction-response', {
          body: JSON.stringify(
            { httpCode, status: statusText, url: response.url(), body },
            null,
            2,
          ),
          contentType: 'application/json',
        });
        this.logger.info(
          `Extraction (extractV2) responded: ${httpCode} ${statusText}`,
        );
        done();
      });

      this.page.on('requestfailed', async (request) => {
        if (!request.url().includes(EXTRACTION_URL)) return;
        const errorText = request.failure()?.errorText ?? 'unknown';
        await test.info().attach('extraction-failed', {
          body: JSON.stringify({ url: request.url(), errorText }, null, 2),
          contentType: 'application/json',
        });
        this.logger.warn(`Extraction (extractV2) request failed: ${errorText}`);
        done();
      });

      // Resolve anyway so the test isn't held up if extraction never fires.
      setTimeout(done, timeoutMs);
    });
  }

  async clearNetworkCaptureFiles(): Promise<void> {
    const fs = await import('fs');
    const path = await import('path');

    const captureDir = path.join(process.cwd(), 'network-captures');

    if (fs.existsSync(captureDir)) {
      try {
        const files = fs.readdirSync(captureDir);
        const jsonFiles = files.filter((file) => file.endsWith('.json'));

        for (const file of jsonFiles) {
          const filePath = path.join(captureDir, file);
          fs.unlinkSync(filePath);
        }

        if (jsonFiles.length > 0) {
          logger.info(
            `Cleared ${jsonFiles.length} existing network capture files`,
          );
        }
      } catch (error) {
        logger.debug(`Failed to clear network capture files: ${error}`);
      }
    }
  }

  async startNetworkCapture(clearPreviousFiles: boolean = true): Promise<void> {
    // Clear previous capture files if requested
    if (clearPreviousFiles) {
      await this.clearNetworkCaptureFiles();
    }

    // Clear any existing capture in memory
    this.networkCapture = [];

    this.page.removeAllListeners('request');
    this.page.removeAllListeners('response');

    this.page.on('request', (request) => {
      const requestData = {
        url: request.url(),
        method: request.method(),
        headers: request.headers(),
        postData: request.postData() || undefined,
        timestamp: new Date().toISOString(),
      };
      this.networkCapture.push(requestData);

      // Debug logging
      logger.debug(`Captured request: ${request.method()} ${request.url()}`);
    });

    this.page.on('response', async (response) => {
      try {
        // Find the corresponding request
        const requestIndex = this.networkCapture.findIndex(
          (req: any) => req.url === response.url() && !req.response,
        );

        if (requestIndex !== -1) {
          const contentType = response.headers()['content-type'] || '';
          let responseBody = null;

          // Capture body for text-based content types
          if (
            contentType.includes('json') ||
            contentType.includes('text') ||
            contentType.includes('xml') ||
            contentType.includes('html') ||
            contentType.includes('javascript')
          ) {
            try {
              responseBody = await response.text();
              // Try to parse JSON if it's JSON content
              if (contentType.includes('json')) {
                try {
                  responseBody = JSON.parse(responseBody);
                } catch {
                  // Keep as string if JSON parsing fails
                }
              }
            } catch (error) {
              logger.debug(`Failed to capture response body: ${error}`);
              responseBody = null;
            }
          }

          this.networkCapture[requestIndex].response = {
            status: response.status(),
            statusText: response.statusText(),
            headers: response.headers(),
            body: responseBody,
            contentType: contentType,
            size: response.headers()['content-length'] || null,
          };

          logger.debug(
            `Captured response: ${response.status()} ${response.url()}`,
          );
        }
      } catch (error) {
        logger.debug(`Error capturing response: ${error}`);
      }
    });

    logger.info('Network capture started');
  }

  async stopNetworkCapture(): Promise<Array<any>> {
    this.page.removeAllListeners('request');
    this.page.removeAllListeners('response');
    const capturedData = [...this.networkCapture]; // Create a copy
    return capturedData;
  }

  async saveConsolidatedNetworkCapture(
    testName: string,
    journalCode: string,
    networkData: Array<any>,
    requestPayload?: string | null,
  ): Promise<void> {
    const fs = await import('fs');
    const path = await import('path');

    const captureDir = path.join(process.cwd(), 'network-captures');
    if (!fs.existsSync(captureDir)) {
      fs.mkdirSync(captureDir, { recursive: true });
    }

    const consolidatedData = {
      testInfo: {
        testName,
        journalCode: journalCode.toUpperCase(),
        timestamp: new Date().toISOString(),
        totalRequests: networkData.length,
      },
      specificRequestPayload: requestPayload
        ? JSON.parse(requestPayload)
        : null,
      allNetworkRequests: networkData.map((item: any) => ({
        ...item,
        headers: this.sanitizeHeaders(item.headers),
      })),
      postRequestsWithPayloads: networkData
        .filter((req: any) => req.method === 'POST' && req.postData)
        .map((item: any) => ({
          ...item,
          headers: this.sanitizeHeaders(item.headers),
        })),
      requestsWithMeaningfulPayloads: networkData
        .filter((item: any) => {
          return (
            (item.postData && item.postData.trim().length > 0) ||
            (item.response &&
              item.response.body &&
              (typeof item.response.body === 'object' ||
                (typeof item.response.body === 'string' &&
                  item.response.body.trim().length > 0)))
          );
        })
        .map((item: any) => ({
          ...item,
          headers: this.sanitizeHeaders(item.headers),
        })),
    };

    const consolidatedPath = path.join(
      captureDir,
      `${journalCode}-network-capture-FAILED.json`,
    );

    try {
      fs.writeFileSync(
        consolidatedPath,
        JSON.stringify(consolidatedData, null, 2),
      );

      if (fs.existsSync(consolidatedPath)) {
        const stats = fs.statSync(consolidatedPath);
        logger.info(
          `✓ Saved consolidated network capture to ${consolidatedPath}`,
        );
        logger.info(`  File size: ${stats.size} bytes`);
        logger.info(`  Total requests: ${networkData.length}`);
        logger.info(`  Specific payload: ${requestPayload ? 'YES' : 'NO'}`);
        logger.info(
          `  POST requests: ${consolidatedData.postRequestsWithPayloads.length}`,
        );
        logger.info(
          `  Requests with payloads: ${consolidatedData.requestsWithMeaningfulPayloads.length}`,
        );
      } else {
        logger.error(
          `✗ File write appeared to succeed but file doesn't exist: ${consolidatedPath}`,
        );
      }
    } catch (error) {
      logger.error(`✗ Failed to write network capture file: ${error}`);
      logger.error(`  Attempted path: ${consolidatedPath}`);
      throw error; // Re-throw to be caught by caller
    }
  }

  private sanitizeHeaders(
    headers: Record<string, string>,
  ): Record<string, string> {
    const sanitized = { ...headers };
    const sensitiveHeaders = [
      'authorization',
      'cookie',
      'x-api-key',
      'x-auth-token',
    ];

    for (const key of Object.keys(sanitized)) {
      if (sensitiveHeaders.includes(key.toLowerCase())) {
        sanitized[key] = '[REDACTED]';
      }
    }

    return sanitized;
  }

  async waitForAllExpectedCalls(): Promise<void> {
    const page = this.page;
    const timeout = 15000;

    try {
      const promises = [];

      promises.push(
        page
          .waitForResponse(
            (response: any) => response.url().includes('/Publications/draft/'),
            { timeout },
          )
          .catch((err) => {
            logger.debug(
              `Draft API call not found within timeout: ${err.message}`,
            );
            return null;
          }),
      );

      // Wait for analytics call (optional, don't fail if not found)
      promises.push(
        page
          .waitForResponse(
            (response: any) =>
              response.url().includes('google-analytics.com/g/collect'),
            { timeout: 5000 },
          )
          .catch(() => {
            logger.debug('Analytics call not found (optional)');
            return null;
          }),
      );

      // Wait for at least the draft call to complete
      await Promise.race([
        Promise.all(promises),
        page.waitForTimeout(2000).then(() => {
          logger.debug('Initial wait completed, proceeding');
          return [];
        }),
      ]);

      // Additional small wait to ensure DOM updates
      await page.waitForTimeout(500);

      logger.debug('Expected API calls completed or timed out gracefully');
    } catch (error: any) {
      logger.warn(`Error waiting for expected calls: ${error.message}`);
      // Don't fail the test, just log the warning
    }
  }

}

export default BaseManuscript;
export { BaseManuscript };
