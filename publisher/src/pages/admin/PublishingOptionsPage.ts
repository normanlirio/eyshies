import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

/**
 * The legacy publishing / checkout flow reached from the dashboard "Select publishing option"
 * CTA (staging-thieme.chronoshub.io/publishingoptions/{GUID}). It is a multi-step wizard:
 *
 *   Step 1 — Copyright holder: Author(s) / US Federal Government / UK Crown / Employer
 *            (buttons: div.outcomes > button.btn-outcome)
 *   Step 2 — License selection: OPEN ACCESS variants (with a price) vs NON-OPEN ACCESS
 *            (buttons: div.options > button.btn-option, header in p.option-header, price in text)
 *   Step 3 — Accept Licence Agreement: read the agreement (opens in a new tab), tick the
 *            terms checkbox, then Continue. Ticking before reading pops a warning and the
 *            box stays unchecked. (#acceptLicenseAgreement — note the download link and the
 *            Continue button BOTH reuse id="licensebtn", so locate by class, never #licensebtn.)
 *
 * Both steps live under /publishingoptions/{GUID}/, so steps are distinguished by their
 * content (outcomes vs options vs accept-agreement), not by URL.
 */
export class PublishingOptionsPage extends BasePage {

  // Optional pre-step (some journals only) — "Do you want to publish open access?" YES/NO gate
  private readonly openAccessYesButton: Locator;
  // Step 1 — copyright holder
  private readonly copyrightOptions: Locator;
  // Step 2 — license selection
  private readonly licenseOptions: Locator;
  // Step 3 — accept licence agreement
  private readonly licenseAgreementButton: Locator;
  private readonly acceptTermsLabel: Locator;
  private readonly acceptTermsInput: Locator;
  private readonly continueButton: Locator;
  private readonly readAgreementWarning: Locator;
  // Step 4 — confirm selection & proceed to payment
  private readonly confirmSelectionHeading: Locator;
  private readonly totalCharge: Locator;
  private readonly paymentOptionsButton: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}publishingoptions`);

    // "YES, I WANT TO PUBLISH OPEN ACCESS" — markup varies (button / styled link), so match by
    // accessible name with a text fallback. The NO button doesn't contain "yes", so this is safe.
    this.openAccessYesButton = page
      .getByRole('button', { name: /yes.*publish open access/i })
      .or(page.getByRole('link', { name: /yes.*publish open access/i }))
      .or(page.locator('a, button').filter({ hasText: /yes,?\s*i\s*want\s*to\s*publish\s*open\s*access/i }))
      .first();

    this.copyrightOptions = page.locator('button.btn-outcome');
    this.licenseOptions = page.locator('button.btn-option');

    this.licenseAgreementButton = page.locator('a.btn-file-download');
    this.acceptTermsLabel = page.locator('label.checkbox-terms-container');
    this.acceptTermsInput = page.locator('label.checkbox-terms-container input[type="checkbox"]');
    this.continueButton = page.locator('button.btn-continue');
    this.readAgreementWarning = page.getByText(/please read the licence agreement before accepting/i);

    this.confirmSelectionHeading = page.getByRole('heading', { name: /confirm selection/i });
    this.totalCharge = page.locator('div.license-total-price');
    this.paymentOptionsButton = page.getByRole('button', { name: /go to payment options/i });
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/publishingoptions\//);
  }

  /**
   * Some journals show a "Do you want to publish open access?" YES/NO gate before the copyright /
   * license steps (the publishing workflow chosen for that journal in Journal Manager). Thieme's
   * journals go straight to copyright, so this is a no-op for them. When the gate is present, choose
   * YES to reach the priced-licence step. No-op if it isn't shown.
   */
  async passOpenAccessGateIfPresent(): Promise<void> {
    if (!(await this.openAccessYesButton.isVisible().catch(() => false))) return;
    Logger.info('📖 "Do you want to publish open access?" gate shown — choosing YES');
    await this.openAccessYesButton.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    await this.openAccessYesButton.waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {});
  }

  // ── Step 1 — copyright holder ───────────────────────────────────────────────

  /**
   * After "Select publishing option", wait for the wizard to settle and report which step is
   * shown. The copyright-holder step is NOT present for every journal — some (e.g. demo-publisher
   * journals) go straight to license selection. Waits for EITHER the copyright options or the
   * license options, then reports which one appeared.
   */
  async waitForPublishingStep(): Promise<'copyright' | 'license' | 'accept' | 'confirm'> {
    await expect(
      this.copyrightOptions.first()
        .or(this.licenseOptions.first())
        .or(this.licenseAgreementButton.first())
        .or(this.confirmSelectionHeading.first())
        .first(),
      'No publishing-options step (copyright / license / accept-agreement / confirm) appeared',
    ).toBeVisible({ timeout: 60000 });
    let step: 'copyright' | 'license' | 'accept' | 'confirm' = 'accept';
    if (await this.copyrightOptions.first().isVisible().catch(() => false)) step = 'copyright';
    else if (await this.licenseOptions.first().isVisible().catch(() => false)) step = 'license';
    else if (await this.confirmSelectionHeading.isVisible().catch(() => false)) step = 'confirm';
    Logger.info(`Publishing-options step shown: ${step}`);
    return step;
  }

  /** Assert the copyright-holder step is shown with the expected options present. */
  async validateCopyrightOptions(
    expected: string[] = ['Author', 'US Federal', 'UK Crown', 'Employer'],
  ): Promise<void> {
    await this.verifyUrl(/\/publishingoptions\//);
    await expect(this.copyrightOptions.first(), 'Copyright options not shown').toBeVisible();
    for (const label of expected) {
      await expect(
        this.copyrightOptions.filter({ hasText: label }).first(),
        `Copyright option "${label}" missing`,
      ).toBeVisible();
    }
    Logger.info(`✅ Copyright step shows options: ${expected.join(', ')}`);
  }

  /**
   * Select a copyright holder by label (dynamic — pass any of the shown options).
   * Defaults to "Author(s)". Advances to the license-selection step.
   */
  async selectCopyrightHolder(option: string = 'Author(s)'): Promise<void> {
    const btn = this.copyrightOptions.filter({ hasText: option }).first();
    await expect(btn, `Copyright option "${option}" not found`).toBeVisible();
    await btn.click();
    await this.licenseOptions.first().waitFor({ state: 'visible', timeout: 60000 });
    Logger.info(`🖋️  Selected copyright holder: "${option}"`);
  }

  // ── Step 2 — license selection ──────────────────────────────────────────────

  /** Assert the license-selection step is shown (at least one license option visible). */
  async validateLicenseStep(): Promise<void> {
    await this.verifyUrl(/\/publishingoptions\//);
    await expect(this.licenseOptions.first(), 'License options not shown').toBeVisible();
  }

  /** A license option is "priced" if its text contains a currency amount (e.g. €3,230.00). */
  private static readonly PRICE_RE = /[€$£]\s?[\d][\d.,]*/;

  /**
   * Select the first license option that has a price (skips NON-OPEN ACCESS / embargo-only).
   * Returns the chosen license header + price, or null if the article offers no priced licence
   * (e.g. an editorial/compilation with no APC) — the caller should then skip that article.
   */
  async selectLicenseWithPrice(): Promise<{ header: string; price: string } | null> {
    await this.licenseOptions.first().waitFor({ state: 'visible', timeout: 60000 }).catch(() => {});
    const count = await this.licenseOptions.count();
    for (let i = 0; i < count; i++) {
      const opt = this.licenseOptions.nth(i);
      const text = (await opt.innerText()).trim();
      const match = text.match(PublishingOptionsPage.PRICE_RE);
      if (match) {
        const header = (await opt.locator('.option-header').first().textContent())?.trim() ?? '';
        Logger.info(`💷 Selecting priced license: "${header}" (${match[0].trim()})`);
        await opt.click();
        return { header, price: match[0].trim() };
      }
    }
    Logger.warn('No priced licence option on this article — it will be skipped');
    return null;
  }

  // ── Step 3 — accept licence agreement ───────────────────────────────────────

  /** Assert the accept-agreement step is shown: License Agreement button present, Continue disabled. */
  async validateAcceptLicenseStep(): Promise<void> {
    await this.verifyUrl(/\/publishingoptions\//);
    await expect(this.licenseAgreementButton, 'License Agreement button not shown').toBeVisible();
    await expect(this.continueButton, 'Continue should start disabled before accepting').toBeDisabled();
  }

  /**
   * Negative check: ticking the terms box BEFORE reading the agreement pops a warning and
   * leaves the box unchecked. Dismisses the warning afterwards so the flow can continue.
   */
  async expectMustReadAgreementFirst(): Promise<void> {
    await this.acceptTermsLabel.click();
    await expect(this.readAgreementWarning, 'Expected the "read agreement first" warning').toBeVisible();
    await expect(this.acceptTermsInput, 'Checkbox must stay unchecked before reading').not.toBeChecked();
    Logger.info('🚫 Ticking terms before reading correctly showed the "read agreement first" warning');
    await this.dismissReadWarning();
  }

  /** Best-effort dismiss of the "read agreement first" warning modal (close control, then Escape). */
  private async dismissReadWarning(): Promise<void> {
    const closeControls = this.page.locator(
      '[role="dialog"] button, .modal button, .modal .close, .modal-close, .close-modal, .swal2-confirm',
    );
    if (await closeControls.first().isVisible().catch(() => false)) {
      await closeControls.first().click().catch(() => {});
    }
    if (!(await this.readAgreementWarning.isHidden().catch(() => true))) {
      await this.page.keyboard.press('Escape').catch(() => {});
    }
    await this.readAgreementWarning.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }

  /**
   * Click "License Agreement" → opens the agreement PDF in a new tab; close it and return.
   * This registers the agreement as read so the terms checkbox becomes selectable.
   * Returns the agreement URL for test recording.
   */
  async openLicenseAgreement(): Promise<string> {
    await expect(this.licenseAgreementButton).toBeVisible();
    const popupPromise = this.page.waitForEvent('popup', { timeout: 30000 });
    await this.licenseAgreementButton.click();
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    const url = popup.url();
    await popup.close();
    Logger.info(`📄 Opened & closed licence agreement tab: ${url}`);
    return url;
  }

  /** After reading, tick the terms checkbox and click Continue (which must have enabled). */
  async acceptLicenseTermsAndContinue(): Promise<void> {
    await this.acceptTermsLabel.click();
    await expect(this.acceptTermsInput, 'Checkbox should be selectable after reading').toBeChecked();
    await expect(this.continueButton, 'Continue should enable after accepting terms').toBeEnabled();
    await this.continueButton.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    Logger.info('✅ Accepted licence terms and clicked Continue');
  }

  // ── Step 4 — confirm selection & proceed to payment ─────────────────────────

  /**
   * Assert the "Confirm Selection and Proceed to Payment Options" step is shown and
   * return the total charge (from the rendered price element's data attributes).
   */
  async validateConfirmSelectionStep(): Promise<{ price: string; currency: string; display: string }> {
    await this.verifyUrl(/\/publishingoptions\//);
    await expect(this.confirmSelectionHeading, 'Confirm-selection step not shown').toBeVisible();
    await expect(this.paymentOptionsButton, 'Go to Payment Options button not shown').toBeVisible();
    const total = this.totalCharge.first();
    await expect(total).toBeVisible();
    const price = (await total.getAttribute('data-price')) ?? '';
    const currency = (await total.getAttribute('data-currency')) ?? '';
    const display = (await total.textContent())?.trim() ?? '';
    Logger.info(`💰 Confirm step — total ${display} (data-price=${price} ${currency})`);
    return { price, currency, display };
  }

  // Runs the wizard to Checkout. Returns false (skip) if the article offers no priced licence.
  // Handles resume: a part-done article lands on accept/confirm, or redirects straight to checkout.
  async completePublishingSelection(copyrightHolder: string = 'Author(s)'): Promise<boolean> {
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    await this.page.waitForURL(/\/(publishingoptions|checkout)\//, { timeout: 120000 }).catch(() => {});
    if (/\/checkout\//.test(this.page.url())) return true; // fully-selected article redirected past the wizard
    await this.passOpenAccessGateIfPresent(); // some journals gate the wizard behind a "publish OA?" YES/NO
    let step: 'copyright' | 'license' | 'accept' | 'confirm';
    try {
      step = await this.waitForPublishingStep();
    } catch (e) {
      if (/\/checkout\//.test(this.page.url())) return true; // redirected mid-detection
      throw e;
    }
    if (step === 'confirm') {
      // Licence already accepted (resume) — just confirm and proceed to payment.
      await this.validateConfirmSelectionStep();
      await this.goToPaymentOptions();
      return true;
    }
    if (step === 'copyright') {
      await this.validateCopyrightOptions();
      await this.selectCopyrightHolder(copyrightHolder);
      await this.validateLicenseStep();
      if (!(await this.selectLicenseWithPrice())) return false;
    } else if (step === 'license') {
      if (!(await this.selectLicenseWithPrice())) return false;
    }
    await this.validateAcceptLicenseStep();
    await this.openLicenseAgreement();
    await this.acceptLicenseTermsAndContinue();
    await this.validateConfirmSelectionStep();
    await this.goToPaymentOptions();
    return true;
  }

  /** Click "Go to Payment Options" → redirects to the Checkout page. */
  async goToPaymentOptions(): Promise<void> {
    await expect(this.paymentOptionsButton).toBeVisible();
    await this.paymentOptionsButton.click();
    await this.page.waitForURL(/\/checkout\//, { timeout: 60000 });
    Logger.info('➡️  Proceeded to Checkout');
  }
}
