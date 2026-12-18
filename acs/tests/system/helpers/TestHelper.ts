import { expect } from '@playwright/test';
import { TIMEOUTS } from '../constants/test-timeouts';
import { logger } from '../utils/logger.instance';
import { ManuscriptTypeEnum, URLTypes } from '../fixtures/types/enums';
import { ManuscriptStorage } from './ManuscriptStorage';
import { setTimeout } from 'timers';
import {
  Editor,
  FormattedEditor,
  PageManagerInterface,
} from '../fixtures/types/interfaces';

export class TestHelper {
  protected testName: string;
  protected startTime: number;
  protected readonly manuscriptStorage: ManuscriptStorage;

  constructor(testName: string, protected readonly pageManager: PageManagerInterface) {
    this.testName = testName;
    this.startTime = Date.now();
    this.manuscriptStorage = new ManuscriptStorage();
  }

  // Base helper methods
  async assertWithRetry<T>(
    assertion: () => Promise<T>,
    options: {
      retries?: number;
      delay?: number;
      message?: string;
    } = {},
  ): Promise<T> {
    const { retries = 3, delay = 1000, message = 'Assertion failed' } = options;
    let lastError: Error | undefined;

    for (let i = 0; i < retries; i++) {
      try {
        return await assertion();
      } catch (error) {
        lastError = error as Error;
        logger.warn(`Retry ${i + 1}/${retries} for: ${message}`);
        if (i < retries - 1) {
          await this.wait(delay * Math.pow(1.5, i));
        }
      }
    }

    logger.error(`Final failure after ${retries} retries: ${message}`);
    throw lastError;
  }

  async waitForCondition(
    condition: () => Promise<boolean>,
    timeout: number = TIMEOUTS.DEFAULT,
    interval: number = 500,
  ): Promise<void> {
    const endTime = Date.now() + timeout;

    while (Date.now() < endTime) {
      if (await condition()) {
        return;
      }
      await this.wait(interval);
    }

    throw new Error(`Condition not met within ${timeout}ms`);
  }

  async ensureElementVisible(
    element: any,
    options: {
      timeout?: number;
      waitForStable?: boolean;
    } = {},
  ): Promise<void> {
    const {
      timeout = TIMEOUTS.ELEMENT_VISIBLE,
      waitForStable = true,
    } = options;

    await expect(element).toBeVisible({ timeout });

    if (waitForStable) {
      await element.waitFor({ state: 'stable', timeout: 2000 }).catch(() => {
        logger.debug('Element not stable, continuing anyway');
      });
    }
  }

  async measureStep<T>(stepName: string, action: () => Promise<T>): Promise<T> {
    const stepStart = Date.now();
    logger.info(`Starting: ${stepName}`);

    try {
      const result = await action();
      const duration = Date.now() - stepStart;
      logger.info(`Completed: ${stepName} (${duration}ms)`);

      if (duration > TIMEOUTS.DEFAULT) {
        logger.warn(
          `Step '${stepName}' took longer than expected: ${duration}ms`,
        );
      }

      return result;
    } catch (error) {
      const duration = Date.now() - stepStart;
      logger.error(`Failed: ${stepName} after ${duration}ms`, error);
      throw error;
    }
  }

  validateTestData<T extends Record<string, any>>(
    data: T,
    requiredFields: (keyof T)[],
  ): void {
    const missingFields = requiredFields.filter(
      (field) => data[field] === undefined || data[field] === null,
    );

    if (missingFields.length > 0) {
      throw new Error(
        `Missing required test data fields: ${missingFields.join(', ')}`,
      );
    }
  }

  createErrorContext(error: Error, context: Record<string, any>): string {
    return JSON.stringify(
      {
        error: error.message,
        stack: error.stack,
        testName: this.testName,
        duration: Date.now() - this.startTime,
        context,
      },
      null,
      2,
    );
  }

  // API helper methods
  async selectManuscriptType(
    type: ManuscriptTypeEnum = ManuscriptTypeEnum.ARTICLE,
  ): Promise<void> {
    const workflow = this.pageManager.manuscriptManager.article;
    // Wait for the dropdown itself, not for its caret ICON's network request —
    // see ManuscriptType.waitForReady (2026-11-11).
    await workflow.manuscriptType.waitForReady();
    await workflow.manuscriptType.selectManuscriptType(type);
  }

  /*
   * Bounded for the same reason as the journal lookups below: without an
   * explicit timeout this inherits the 150s actionTimeout, i.e. the whole test
   * budget, and a slow editors API reports as an anonymous hook/step timeout
   * rather than naming the call. Generous on purpose — the point is to fail
   * BELOW the test timeout so the caller's error can say what hung, not to be
   * tighter than the surrounding waits (2026-10-25).
   */
  async getEditors(type: string): Promise<Editor[]> {
    const page = this.pageManager.getPage();
    const response = await page.waitForResponse(`${URLTypes.EDITOR}${type}`, {
      timeout: TIMEOUTS.API_RESPONSE,
    });
    const data = await response.json();

    const editors: Editor[] = data.map((editor: any) => ({
      firstName: editor.firstName,
      middleName: editor.middleName,
      lastName: editor.lastName,
    }));

    logger.info(`Fetched ${editors.length} editors from API`);
    return editors;
  }

  /*
   * Both journal lookups pass an EXPLICIT timeout. Without one they inherit the
   * 150s actionTimeout, which is the whole test budget — and `getJournalInfo` is
   * called from `setupTest`, i.e. the beforeEach of every validation/submission/
   * sections spec. On 2026-11-10 a slow journal API therefore killed 18 jobs at
   * once, each reporting only `beforeEach hook timed out` with no hint of which
   * call hung. Bounding it below the test timeout lets the caller's own catch
   * run and say what failed. See the 2026-11-10 gotcha in acs/CLAUDE.md.
   */
  async getJournalInfo(key: string) {
    const page = this.pageManager.getPage();
    const response = await page.waitForResponse(`${URLTypes.JOURNAL}${key}`, {
      timeout: TIMEOUTS.API_RESPONSE,
    });
    return await response.json();
  }

  async getJournalForms(key: string, type: string) {
    const page = this.pageManager.getPage();
    const response = await page.waitForResponse(
      `${URLTypes.JOURNAL}${key}${type}`,
      { timeout: TIMEOUTS.API_RESPONSE },
    );
    return await response.json();
  }

  // Editors helper methods
  formatEditors(apiEditors: Editor[]): FormattedEditor[] {
    return apiEditors.map((editor: Editor) => {
      const middleName = editor.middleName ? ` ${editor.middleName}` : '';
      return {
        full: `${editor.firstName}${middleName} ${editor.lastName}`,
        display: `${editor.firstName} ${editor.lastName}`
          .replace(/\s+/g, ' ')
          .trim(),
      };
    });
  }

  // Storage methods
  async clearJournalData(journalCode: string): Promise<void> {
    await this.manuscriptStorage.clearJournalData(journalCode);
  }

  getElapsedTime(): number {
    return Date.now() - this.startTime;
  }

  // Private utilities
  private async wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}