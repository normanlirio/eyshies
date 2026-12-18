import { API_JOURNAL_FORM_URL } from '@/system/fixtures/journal-config/api-endpoints';
import { TIMEOUTS } from '@/system/constants/test-timeouts';
import { ManuscriptTypeEnum } from '../../fixtures/types/enums';
import BaseSection from './sections/BaseSection';
import { Locator, Page } from '@playwright/test';

export default class ManuscriptType extends BaseSection {
  private static readonly MANUSCRIPTTYPE_SELECTORS = {
    ...BaseSection.COMMON_SELECTORS,
    dropdownToggle: '.multiselect__toggle',
    dropdownInput: '.multiselect__input',
    dropdownOption: '.multiselect__option, .multiselect-option',
    dropdownContent: '.multiselect__content-wrapper',
    vueDropdown: '.vue-dropdown',
  } as const;

  private static readonly TEXT = {
    manuscriptTypeHeader: 'Manuscript type',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  // Private base locators
  private get manuscriptTypeSection(): Locator {
    return this.page
      .locator(BaseSection.COMMON_SELECTORS.sectionContainer)
      .filter({ hasText: ManuscriptType.TEXT.manuscriptTypeHeader });
  }

  // Public locator getters
  get manuscriptTypeDropdown(): Locator {
    this.logger.debug('Getting manuscript type dropdown locator');
    return this.page.locator(ManuscriptType.MANUSCRIPTTYPE_SELECTORS.dropdown);
  }

  get manuscriptTypeOption(): Locator {
    return this.page.locator(
      ManuscriptType.MANUSCRIPTTYPE_SELECTORS.dropdownOption,
    );
  }

  /**
   * Waits until the manuscript type dropdown has rendered.
   *
   * This is what the specs actually need before they read or open the
   * dropdown. It replaces a wait on the network request for `CaretDown.svg` —
   * the dropdown's own caret icon, i.e. an IMAGE standing in for "the control
   * is there". That proxy is fragile (inline, rename or cache the icon and
   * every validation spec breaks) and it misreports: when the page is
   * genuinely unwell the failure reads as a missing image rather than a page
   * that would not load. Both seen 2026-11-11.
   *
   * The journal form API is NOT the right signal here either, even though it
   * is the data this dropdown is built from: setupTest already waits for it
   * (getJournalInfo), and measured live it arrives ~0.9s BEFORE the dropdown
   * paints — so a wait armed in the test body misses the response that has
   * already fired and pays a 30s timeout plus a page reload. By the time a
   * spec calls this the data is in; what is left to wait for is the render.
   */
  async waitForReady(timeout: number = TIMEOUTS.API_RESPONSE): Promise<void> {
    this.logger.action('Waiting for the manuscript type dropdown to render');
    await this.manuscriptTypeDropdown.waitFor({ state: 'visible', timeout });
  }

  async getManuscriptTypeLength() {
    await this.clickManuscriptTypeDropdown();
    const count = this.page.getByRole('option').count();
    return count;
  }

  async getManuscriptTypeTexts() {
    await this.clickManuscriptTypeDropdown();
    const texts = await this.page.getByRole('option').allInnerTexts();
    return texts;
  }

  // Actions
  async clickManuscriptTypeDropdown(): Promise<void> {
    this.logger.action('Clicking manuscript type dropdown');

    const maxRetries = 5;
    let attempt = 1;

    while (attempt <= maxRetries) {
      try {
        this.logger.info(`Attempt ${attempt}/${maxRetries}`);

        await this.manuscriptTypeDropdown.waitFor({
          state: 'visible',
          timeout: 10000,
        });

        await this.manuscriptTypeDropdown.click();

        // Wait for the options to actually render rather than sleeping a fixed
        // amount — returns as soon as they appear, and tolerates a slow render
        // (a fixed 1s would miss late options and force an unnecessary reload).
        await this.manuscriptTypeOption
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => {});

        const optionsVisible = await this.manuscriptTypeOption.count();
        this.logger.info(`After click: ${optionsVisible} options visible`);

        if (optionsVisible > 0) {
          this.logger.info('Manuscript type dropdown clicked successfully');
          return;
        }

        this.logger.warn(`No options visible on attempt ${attempt}`);

        if (attempt < maxRetries) {
          this.logger.info('Reloading page and retrying...');
          await this.page.reload();
          // Predicate, not the bare string: waitForResponse() treats a string
          // as a GLOB, and this constant has no wildcard, so it demanded an
          // exact match on a URL that always carries the journal id
          // (.../form/acs/acs-es). Its second path segment was miscased too.
          // Either alone meant this wait could never resolve and simply burned
          // its timeout on every retry (found 2026-11-11).
          await this.page.waitForResponse(
            (response) => response.url().includes(API_JOURNAL_FORM_URL),
            { timeout: TIMEOUTS.API_RESPONSE },
          );
          await this.page.waitForTimeout(2000);
          attempt++;
        } else {
          throw new Error(
            'Failed to open manuscript type dropdown after all retries',
          );
        }
      } catch (error) {
        this.logger.error(`Attempt ${attempt} failed: ${error}`);

        if (attempt < maxRetries) {
          this.logger.info('Reloading page and retrying...');
          await this.page.reload();
          await this.page.waitForTimeout(5000);
          attempt++;
        } else {
          throw new Error(
            `Failed to click manuscript type dropdown after ${maxRetries} attempts: ${error}`,
          );
        }
      }
    }
  }

  private async selectOption(type: ManuscriptTypeEnum): Promise<void> {
    this.logger.action(`Selecting option: ${type}`);

    const optionCount = await this.manuscriptTypeOption.count();

    if (optionCount === 0) {
      this.logger.error('No options visible, attempting to wait for them');
      try {
        await this.manuscriptTypeOption
          .first()
          .waitFor(BaseSection.WAIT_OPTIONS.visible);
      } catch {
        this.logger.error('Options not visible after 5 seconds');
        throw new Error('Dropdown options did not appear');
      }
    }

    const options = await this.manuscriptTypeOption.all();
    this.logger.info(`Found ${options.length} total options`);

    for (let i = 0; i < Math.min(options.length, 10); i++) {
      const text = await options[i].textContent();
      this.logger.info(`Option ${i}: ${text?.trim()}`);
    }

    const targetOption = this.manuscriptTypeOption.filter({ hasText: type });
    const targetCount = await targetOption.count();
    this.logger.info(`Found ${targetCount} options matching '${type}'`);

    if (targetCount === 0) {
      this.logger.error(`No option found with text: ${type}`);
      throw new Error(`No option found with text: ${type}`);
    }

    await targetOption.first().click();
    this.logger.info(`Manuscript type '${type}' selected`);
  }

  async selectManuscriptType(type: ManuscriptTypeEnum): Promise<void> {
    this.logger.action(`Selecting manuscript type: ${type}`);
    await this.clickManuscriptTypeDropdown();
    await this.selectOption(type);
    this.logger.info(`Manuscript type '${type}' selection process completed`);
  }
}

export { ManuscriptType };
