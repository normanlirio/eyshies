import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

export interface CheckoutAddress {
  street: string;
  city: string;
  postalCode: string;
  country: string; // native <select> option label, e.g. "Germany"
  phone: string;   // "Delivery Phone" — required; not always prefilled from the author profile
}

/**
 * The Checkout page (staging-thieme.chronoshub.io/checkout/, form#payment-form) reached from
 * "Go to Payment Options". Collects the payer's address and (optionally) a separate invoice
 * address. This is the last step before payment / invoice creation, so it's where the
 * sequential Invoice Number gets minted downstream.
 */
export class CheckoutPage extends BasePage {

  private readonly paymentForm: Locator;
  private readonly street: Locator;
  private readonly city: Locator;
  private readonly postalCode: Locator;
  private readonly country: Locator;
  private readonly phone: Locator;
  private readonly callingCodeRendered: Locator; // Select2 rendered value (#select2-phoneSelectJs-container)
  private readonly callingCodeResults: Locator;  // Select2 open results list
  private readonly select2Search: Locator;       // Select2 search box (when open)
  private readonly invoiceSameLabel: Locator;
  private readonly invoiceSameInput: Locator;

  // ── Payment method + terms + submit (checkout completion) ──────────────────
  private readonly invoicePaymentOption: Locator;   // "Invoice — Send an Invoice" radio
  private readonly invoicePane: Locator;            // tab-pane activated when Invoice is chosen
  private readonly readTermsLink: Locator;          // "Read terms and conditions"
  private readonly acceptTermsButton: Locator;      // #termsAcceptTrigger (inside the T&C modal)
  private readonly termsConfirmLabel: Locator;      // "Check to confirm…" checkbox
  private readonly termsConfirmInput: Locator;
  private readonly sendInvoiceButton: Locator;      // #btnSendAnInvoice (appears once confirmed)
  private readonly orderReceivedDialog: Locator;    // jconfirm "Order received"
  private readonly orderReceivedOk: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}checkout`);

    this.paymentForm = page.locator('form#payment-form');
    this.street = page.locator('#street');
    this.city = page.locator('#city');
    this.postalCode = page.locator('#postalcode');
    this.country = page.locator('#country');
    this.phone = page.getByPlaceholder('Phone No.').first(); // phone NUMBER only — calling code is a separate Select2
    // "Calling code" is a required Select2 dropdown over a hidden <select id="phoneSelectJs">.
    this.callingCodeRendered = page.locator('#select2-phoneSelectJs-container');
    this.callingCodeResults = page.locator('#select2-phoneSelectJs-results');
    this.select2Search = page.locator('input.select2-search__field');
    // "My invoice address is the same as my address" (custom checkbox reusing the terms class)
    this.invoiceSameLabel = page
      .locator('label.checkbox-terms-container')
      .filter({ hasText: /invoice address is the same/i });
    this.invoiceSameInput = this.invoiceSameLabel.locator('input');
    this.invoicePaymentOption = page.locator('a[data-service="Invoice"]').first();
    this.invoicePane = page.locator('#Invoice');
    this.readTermsLink = this.invoicePane.getByRole('link', { name: /read terms and conditions/i }).first();
    this.acceptTermsButton = page.locator('#termsAcceptTrigger');
    this.termsConfirmLabel = this.invoicePane.locator('label.checkbox-terms-and-conditions');
    this.termsConfirmInput = this.termsConfirmLabel.locator('input');
    this.sendInvoiceButton = page.locator('#btnSendAnInvoice');
    this.orderReceivedDialog = page.locator('.jconfirm');
    this.orderReceivedOk = page.locator('.jconfirm-buttons button').filter({ hasText: /^\s*ok\s*$/i }).first();
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/checkout\/?(\?.*)?$/);
    await expect(this.paymentForm, 'Checkout payment form not shown').toBeVisible();
  }
  /** Fill the required "Your address" fields (Street, City, Postal Code, Country). */
  async fillAddress(address: CheckoutAddress): Promise<void> {
    for (const [field, value] of [
      [this.street, address.street],
      [this.city, address.city],
      [this.postalCode, address.postalCode],
    ] as const) {
      await field.fill(value);
      await field.blur();
    }
    await this.country.selectOption({ label: address.country });
    await this.setCallingCodeIfEmpty(address.country);
    if (!(await this.phone.inputValue().catch(() => ''))?.trim()) {
      await this.phone.fill(address.phone);
      await this.phone.blur();
    }

    await expect(this.street).toHaveValue(address.street);
    await expect(this.city).toHaveValue(address.city);
    await expect(this.postalCode).toHaveValue(address.postalCode);
    await expect(this.phone, 'Phone No. (Delivery Phone) must not be empty before submit').not.toHaveValue('');
    await expect(this.callingCodeRendered, 'Calling code must be set before submit').toHaveText(/\+\(\d+\)/);
    Logger.info(`🏠 Filled address — ${address.street}, ${address.city} ${address.postalCode}, ${address.country}, ☎ ${address.phone}`);
  }

  async setCallingCodeIfEmpty(country: string): Promise<void> {
    const current = ((await this.callingCodeRendered.getAttribute('title').catch(() => '')) ?? '').trim();
    if (/\+\(\d+\)/.test(current)) {
      Logger.info(`☎ Calling code already set (${current}) — leaving as is`);
      return;
    }
    await this.callingCodeRendered.click();
    await expect(this.callingCodeResults, 'Calling code dropdown did not open').toBeVisible({ timeout: 10000 });
    if (await this.select2Search.isVisible().catch(() => false)) {
      await this.select2Search.fill(country);
    }
    const option = this.callingCodeResults.locator('li', { hasText: country }).first();
    await expect(option, `Calling code option for "${country}" not found`).toBeVisible({ timeout: 10000 });
    await option.click();
    await expect(this.callingCodeRendered, `Calling code should be set for ${country}`).toHaveText(/\+\(\d+\)/, { timeout: 10000 });
    Logger.info(`☎ Calling code set for ${country} → ${((await this.callingCodeRendered.textContent()) ?? '').trim()}`);
  }

  /** Tick / untick "My invoice address is the same as my address" and assert the state. */
  async useSameInvoiceAddress(checked: boolean = true): Promise<void> {
    const isChecked = await this.invoiceSameInput.isChecked().catch(() => false);
    if (isChecked !== checked) {
      await this.invoiceSameLabel.click();
    }
    if (checked) {
      await expect(this.invoiceSameInput, 'Invoice-address-same checkbox should be checked').toBeChecked();
    } else {
      await expect(this.invoiceSameInput, 'Invoice-address-same checkbox should be unchecked').not.toBeChecked();
    }
    Logger.info(`🧾 "Invoice address same as my address" = ${checked}`);
  }

  // ── Checkout completion: Invoice payment → T&C → send → order received ───────

  /** Choose the "Invoice — Send an Invoice" payment method (activates the Invoice pane). */
  async selectInvoicePayment(): Promise<void> {
    // Selecting Invoice kicks off a binding chain — POST /post.aspx (_function=UPDATEBASKETPAYMENT,
    // runs the VatStack VAT update) + GET /dynamic.aspx?data=checkout. The "Send an invoice" commit
    // handler is only bound once both finish; clicking Send before then loses the race and no order
    // commits (blank /post.aspx). Wait for the chain so Send actually fires commitsalesorder.
    const basketPayment = this.page
      .waitForResponse((r) => r.url().includes('/post.aspx') && /updatebasketpayment/i.test(r.request().postData() ?? ''), { timeout: 30000 })
      .catch(() => null);
    const checkoutJson = this.page
      .waitForResponse((r) => /dynamic\.aspx\?data=checkout/i.test(r.url()), { timeout: 30000 })
      .catch(() => null);
    await this.invoicePaymentOption.click();
    await expect(this.invoicePane, 'Invoice payment pane should be active').toBeVisible();
    const [bp, cj] = await Promise.all([basketPayment, checkoutJson]);
    await this.page.waitForTimeout(500); // let the commit handler bind after the chain resolves
    Logger.info(`💳 Selected Invoice — binding chain done (UPDATEBASKETPAYMENT=${bp ? bp.status() : 'n/a'}, checkout JSON=${cj ? cj.status() : 'n/a'})`);
  }

  async acceptTermsAndConditions(): Promise<void> {
    await this.readTermsLink.click();
    await expect(this.acceptTermsButton, 'Terms & Conditions modal should open').toBeVisible({ timeout: 20000 });

    for (let attempt = 1; attempt <= 3; attempt++) {
      await this.acceptTermsButton.scrollIntoViewIfNeeded().catch(() => {});
      await this.page.evaluate(() => {
        const doc = (globalThis as any).document;
        doc.querySelectorAll('*').forEach((el: any) => {
          if (el.scrollHeight > el.clientHeight + 4) el.scrollTop = el.scrollHeight;
        });
      });
      await this.page.waitForTimeout(500); // let the modal's scroll listener enable the button
      await this.acceptTermsButton.click().catch(() => {});
      const closed = await this.acceptTermsButton
        .waitFor({ state: 'hidden', timeout: 10000 })
        .then(() => true)
        .catch(() => false);
      if (closed) {
        Logger.info(`📜 Read + accepted Terms & Conditions (attempt ${attempt})`);
        return;
      }
      Logger.warn(`T&C modal still open after accept attempt ${attempt} — re-scrolling and retrying`);
    }
    throw new Error('Terms & Conditions modal did not close after accepting — scroll-to-bottom gate not satisfied?');
  }

  async verifyTermsConfirmed(): Promise<void> {
    await expect(
      this.termsConfirmInput,
      'Terms confirmation checkbox should auto-check after accepting the T&C in the modal',
    ).toBeChecked();
    await expect(this.sendInvoiceButton, '"Send an invoice" should appear once the terms are confirmed').toBeVisible({ timeout: 15000 });
    Logger.info('☑️  Terms auto-confirmed after accepting in the modal — "Send an invoice" is available');
  }

  async sendInvoice(): Promise<void> {
    await expect(this.sendInvoiceButton).toBeVisible();
    await expect(this.sendInvoiceButton).toBeEnabled();
    await this.page.waitForTimeout(1000); // let any pending basket update settle before submit

    // Wait for the order-commit POST (`commitsalesorder`); a click that only fires `updatebaskethead`
    // leaves a blank 200 and no order. Click ONCE — re-clicking restarts the basket update.
    const commitResponse = this.page
      .waitForResponse(
        (r) => r.url().includes('/post.aspx') && (r.request().postData() ?? '').includes('commitsalesorder'),
        { timeout: 60000 },
      )
      .catch(() => null);
    await this.sendInvoiceButton.click().catch(() => {});
    const commit = await commitResponse;
    if (commit) {
      Logger.info(`📨 Send → commitsalesorder → /post.aspx ${commit.status()}`);
    } else {
      Logger.warn('📨 Send: no commitsalesorder within 60s (basket update only) — verifyOrderReceived will decide');
    }
  }

  async verifyOrderReceived(): Promise<boolean> {
    const confirmationBody = this.page.locator('body.dataformatPaymentconfirmation');
    const received = await this.orderReceivedDialog
      .or(confirmationBody)
      .waitFor({ state: 'visible', timeout: 30000 })
      .then(() => true)
      .catch(() => false);
    if (!received) {
      Logger.warn(`Order not received — page at "${this.page.url()}"; submit rejected (e.g. already-invoiced article) — skipping`);
      return false;
    }
    if (await this.orderReceivedDialog.isVisible().catch(() => false)) {
      await expect(this.orderReceivedDialog, 'Expected "Order received" text').toContainText(/order received/i);
      await this.orderReceivedOk.click();
      Logger.info('🎉 Order received (dialog) — dismissed');
    } else {
      Logger.info('🎉 Order received (redirected to payment confirmation)');
    }
    return true;
  }

  async completeInvoiceCheckout(address: CheckoutAddress): Promise<boolean> {
    await this.validatePage();
    await this.fillAddress(address);
    await this.useSameInvoiceAddress(true);
    await this.selectInvoicePayment();
    await this.acceptTermsAndConditions();
    await this.verifyTermsConfirmed();
    await this.sendInvoice();
    return this.verifyOrderReceived();
  }
}
