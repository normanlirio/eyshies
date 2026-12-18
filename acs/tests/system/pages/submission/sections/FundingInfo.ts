import { Page, Locator } from '@playwright/test';
import BaseSection from './BaseSection';
import { TypeaheadSelectable } from '../../interfaces/TypeaheadSelectable';

export class FundingInfo extends BaseSection implements TypeaheadSelectable {
  private static readonly FUNDING_INFO_SELECTORS = {
    autocompleteItem: '.typeahead__item',
    fundingRow: '.funding-wrapper',
    funderInput: '.typeahead[name="funder"]',
    grantIdInput: '.input-field[name="grant"]',
    deleteFunder: 'button[title="Remove funding row"]',
    fundingInfoFooter: '.fundings__footer',
    input: 'input',
    inputWrapper: '.input-wrapper',
    typeaheadJustSet: '.typeahead--just-set',
    validationEntry: '.validation__entry',
  } as const;

  private static readonly TEXT = {
    addFunderBtn: ' Add Funder and Grant ID',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  get autocompletItem(): Locator {
    return this.page.locator(
      FundingInfo.FUNDING_INFO_SELECTORS.autocompleteItem,
    );
  }

  /** Every funding row currently on the form. */
  get fundingRows(): Locator {
    return this.page.locator(FundingInfo.FUNDING_INFO_SELECTORS.fundingRow);
  }

  getFundingRow(index: number): Locator {
    return this.page
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.fundingRow)
      .nth(index);
  }

  getFunder(index: number): Locator {
    const fundingRow = this.getFundingRow(index);
    return fundingRow
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.funderInput)
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.input);
  }

  getGrantID(index: number): Locator {
    const fundingRow = this.getFundingRow(index);
    return fundingRow.locator(FundingInfo.FUNDING_INFO_SELECTORS.grantIdInput);
  }

  /**
   * A row's blocking validation message. Assert with `toBeVisible()`, and pass
   * `message` to pick one — a row can carry several at once.
   */
  getRowValidationError(index: number, message?: string): Locator {
    const errors = this.getFundingRow(index).locator(
      FundingInfo.FUNDING_INFO_SELECTORS.validationEntry,
    );
    return message ? errors.filter({ hasText: message }) : errors;
  }

  /** Delete one funding row via its trash button. */
  async deleteFundingRow(index: number): Promise<void> {
    this.logger.action(`Deleting funding row ${index}`);
    await this.getFundingRow(index)
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.deleteFunder)
      .click();
  }

  async clickAddFunderButton(): Promise<void> {
    this.logger.action('Clicking "Add Funder and Grant ID" button');
    const addFunderBtn = this.page.getByRole('button', {
      name: FundingInfo.TEXT.addFunderBtn,
    });
    await addFunderBtn.click();
  }
  async fillFunder(index: number, funder: string) {
    await this.getFunder(index).pressSequentially(funder, { delay: 150 });
  }

  getFunderWrapper(index: number): Locator {
    const fundingRow = this.getFundingRow(index);
    return fundingRow
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.funderInput)
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.inputWrapper);
  }

  async waitForFunderSelected(index: number): Promise<void> {
    await this.getFunderWrapper(index)
      .locator(FundingInfo.FUNDING_INFO_SELECTORS.typeaheadJustSet)
      .waitFor({ state: 'visible' });
  }

  async fillGrantID(index: number, grantID: string) {
    await this.getGrantID(index).fill(grantID);
  }

  async selectAFunder(funder: string) {
    await this.selectFromTypeahead(funder);
  }

  async selectFromTypeahead(itemText: string): Promise<void> {
    await this.autocompletItem
      .filter({ hasText: itemText })
      .waitFor({ state: 'visible', timeout: 30000 });
    await this.autocompletItem.filter({ hasText: itemText }).click();
  }
}
