import { Page, Locator } from '@playwright/test';
import { logger } from '../../../utils/logger.instance';

export class BaseSection {
  protected static readonly COMMON_SELECTORS = {
    sectionContainer: '.form-fieldset',
    textarea: 'textarea',
    dropdown: 'div.multiselect-wrapper',
  } as const;

  protected static readonly WAIT_OPTIONS = {
    visible: { state: 'visible' as const, timeout: 10000 },
  } as const;

  protected static readonly HTML_TAGS = {
    legend: 'legend',
    input: 'input',
  };

  protected readonly page: Page;
  protected readonly logger = logger;

  constructor(page: Page) {
    this.page = page;
  }

  getSection(sectionName: string): Locator {
    this.logger.debug(`Getting section locator for: ${sectionName}`);
    return this.page
      .locator(BaseSection.COMMON_SELECTORS.sectionContainer)
      .locator(BaseSection.HTML_TAGS.legend)
      .filter({ hasText: sectionName });
  }

  /**
   * Wait for a specific API response with retry on timeout
   * @param urlPattern - URL pattern to match (can be partial URL)
   * @param timeout - Timeout in milliseconds (default: 30000)
   * @param maxRetries - Maximum number of retries (default: 2)
   */
  async waitForApiResponse(
    urlPattern: string,
    timeout: number = 30000,
    maxRetries: number = 2,
  ): Promise<void> {
    let retryCount = 0;

    while (retryCount <= maxRetries) {
      try {
        this.logger.action(
          `Waiting for API response: ${urlPattern} (attempt ${retryCount + 1}/${maxRetries + 1})`,
        );
        await this.page.waitForResponse(
          (response) => response.url().includes(urlPattern),
          { timeout },
        );
        this.logger.info(`API response received: ${urlPattern}`);
        return; // Success
      } catch (error) {
        retryCount++;
        const errorMessage =
          error instanceof Error ? error.message : String(error);

        if (errorMessage.includes('timeout') && retryCount <= maxRetries) {
          this.logger.action(
            `API response timeout for ${urlPattern}, refreshing page and retrying...`,
          );
          await this.page.reload({
            waitUntil: 'domcontentloaded',
            timeout: 30000,
          });
          // Continue to next iteration
        } else {
          throw new Error(
            `Failed to receive API response for ${urlPattern} after ${retryCount} attempts: ${errorMessage}`,
          );
        }
      }
    }
  }

  /**
   * Wait for section to be loaded/visible
   * Override this method in child classes for specific section load conditions
   */
  async waitForSectionLoad(): Promise<void> {
    this.logger.debug('Waiting for section to load');
    // Replaced waitForLoadState with waitForApiResponse - call with appropriate API endpoint
  }

  async waitForVisibility(element: Locator, state: boolean) {
    const isShown = state ? 'visible' : 'hidden';
    await element.waitFor({ state: isShown });
  }

  /**
   * Helper method to find an item by parentField from an array of questions
   * @param items Array of items with parentField property
   * @param parentFieldName The parentField value to search for
   * @returns The found item or undefined
   */
  static findByParentField<T extends { parentField: string }>(
    items: T[],
    parentFieldName: string,
  ): T | undefined {
    return items.find((item) => item.parentField === parentFieldName);
  }

  /**
   * Helper method to convert an array of items to a dictionary keyed by parentField
   * @param items Array of items with parentField property
   * @returns Object with parentField names as keys and items as values
   */
  retrieveQuestionFields<T extends { parentField: string }>(
    items: T[],
  ): Record<string, T> {
    const result: Record<string, T> = {};
    for (const item of items) {
      result[item.parentField] = item;
    }
    return result;
  }
}

export default BaseSection;
