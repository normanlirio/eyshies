import { expect, Page } from '@playwright/test';
import BaseSection from './BaseSection';

/**
 * "Article Publishing Charges" — ACS Omega (acs-ao) only.
 *
 * One required checkbox acknowledging that APCs apply if the manuscript is
 * accepted. It sits SECOND in the form, directly after Manuscript Type and
 * BEFORE File Upload (confirmed live 2026-10-05), so it has to be ticked early
 * in the flow rather than at review time.
 *
 * Target the input by its `name`, never its `id`: the id is auto-generated and
 * shifts between page loads — observed as 174 and then 175 for this same field —
 * the same trap as the registration form's numeric ids.
 */
export class ArticlePublishingCharges extends BaseSection {
  private static readonly SELECTORS = {
    fieldset: '#article_publishing_charges',
    checkbox: 'input[name="article_publishing_charges"]',
    // What a user actually clicks — see acknowledge().
    label: 'label.checkbox__label',
    validationEntry: '.validation__entry',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  getSection() {
    return this.page.locator(ArticlePublishingCharges.SELECTORS.fieldset);
  }

  get checkbox() {
    return this.getSection().locator(
      ArticlePublishingCharges.SELECTORS.checkbox,
    );
  }

  get label() {
    return this.getSection().locator(ArticlePublishingCharges.SELECTORS.label);
  }

  /**
   * Tick the acknowledgement. Required — Review Submission bounces back without
   * it, the same way an unchecked OFAC terms box silently disables Submit.
   *
   * Click the LABEL, not the input. The input is `sr-only` and ignores a click
   * entirely: `check({ force: true })` reports "Clicking the checkbox did not
   * change its state" and `getByRole('checkbox').click()` leaves it unchecked
   * too — both measured live 2026-11-16, where the label click ticked it first
   * time. This supersedes the 2026-10-05 note saying to force the input; that
   * was the opposite advice and it no longer works.
   */
  async acknowledge(): Promise<void> {
    this.logger.action('Acknowledging Article Publishing Charges');

    // Already ticked — a draft a previous run got part-way through keeps the
    // acknowledgement, and clicking again would UNtick it.
    if (await this.checkbox.isChecked()) return;

    await this.label.click();
    // One re-click if it did not take: the same tolerance TermsAndConditions
    // needs, where a sticky banner can swallow the first click.
    if (!(await this.checkbox.isChecked())) await this.label.click();

    await expect(this.checkbox).toBeChecked();
  }

  /**
   * This field's "Required" message. Pre-rendered hidden like every other
   * validation message in this app, so assert toBeVisible() — never text alone.
   */
  getValidationError() {
    return this.getSection().locator(
      ArticlePublishingCharges.SELECTORS.validationEntry,
    );
  }
}

export default ArticlePublishingCharges;
