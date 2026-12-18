import { expect, Page } from '@playwright/test';
import BaseSection from './BaseSection';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

export class TermsAndConditions extends BaseSection {
  private static readonly TEXT = {
    termsAndConditionsHeader: 'Terms and Conditions',
  } as const;

  constructor(page: Page) {
    super(page);
    // Clean constructor - no logic!
  }

  get sectionContainer() {
    return this.page.locator(BaseSection.COMMON_SELECTORS.sectionContainer);
  }

  getSection() {
    return this.sectionContainer.filter({
      hasText: TermsAndConditions.TEXT.termsAndConditionsHeader,
    });
  }

  async checkAll() {
    const checkboxes = this.getSection().getByRole('checkbox');

    // Review Submission renders asynchronously and clickReviewSubmission()
    // doesn't wait for it. Without this, count() can read 0 on a section that
    // hasn't mounted yet, the loop below never runs, and checkAll() reports
    // success — the real failure only surfaces much later as a disabled Submit
    // Manuscript / a receipt that never appears.
    await checkboxes.first().waitFor({
      state: 'attached',
      timeout: TIMEOUTS.SECTION_VISIBILITY,
    });

    const count = await checkboxes.count();
    this.logger.action(`Total checkboxes to check: ${count}`);
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      this.logger.action(`Checking checkbox ${i + 1} of ${count}`);
      const checkbox = checkboxes.nth(i);

      // Check the input directly rather than clicking its label. Some labels
      // wrap a link (e.g. the OFAC terms is a single line dominated by its
      // hyperlink), so a label click lands on the link instead of toggling the
      // box — which left the required OFAC checkbox unchecked and kept Submit
      // Manuscript disabled. The inputs are visually hidden (sr-only), so force
      // past the visibility check.
      await checkbox.check({ force: true });
      await expect(checkbox).toBeChecked();
    }
  }
}
