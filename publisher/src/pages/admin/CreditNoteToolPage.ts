import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';

/**
 * The Credit Note tool (/publication/{publicationId}/creditnotetool/?invoiceId={invoiceId}).
 * Cancels an existing invoice and issues a negative credit note, optionally with a replacement
 * invoice. Reached by "Manage invoice" on an invoice card, or by navigating the URL directly.
 */
export class CreditNoteToolPage extends BasePage {

  private readonly creditNoteInfo: Locator;        // "Invoice X will be cancelled…" (alert-warning)
  private readonly createCreditNoteCheckbox: Locator;
  private readonly creditReason: Locator;
  private readonly createReplacementCheckbox: Locator;
  private readonly newLinesSection: Locator;       // "Replacement Invoice Lines" (appears when replacement is checked)
  private readonly replacementPrice: Locator;
  private readonly submitButton: Locator;
  private readonly alertInfo: Locator;             // post-submit "already cancelled" message

  constructor(page: Page) {
    super(page, `${envConfig.getConfig().baseUrl}publication`);
    this.creditNoteInfo = page.locator('#creditNoteInfo');
    this.createCreditNoteCheckbox = page.locator('#chkCreateCreditNote');
    this.creditReason = page.locator('#creditreason');
    this.createReplacementCheckbox = page.locator('#chkCreateNew');
    this.newLinesSection = page.locator('#newLinesSection');
    this.replacementPrice = this.newLinesSection.locator("input[name='price0']").first();
    this.submitButton = page.locator('#btnSubmitCreditNote');
    this.alertInfo = page.locator("div[class*='alert-info']");
  }

  async open(publicationId: string, invoiceId: string | number): Promise<void> {
    const url = `${envConfig.getConfig().baseUrl}publication/${publicationId}/creditnotetool/?invoiceId=${invoiceId}`;
    await this.page.goto(url, { waitUntil: 'commit', timeout: 120000 });
    await expect(this.creditNoteInfo, 'Credit note tool did not load').toBeVisible({ timeout: 60000 });
    Logger.info(`🧾 Opened credit note tool — publication ${publicationId}, invoice ${invoiceId}`);
  }

  /** Assert the initial state: cancellation notice for this invoice + the Create Credit Note box checked. */
  async validateInitialState(invoiceId: string | number): Promise<void> {
    await expect(this.creditNoteInfo, 'Credit note cancellation notice not shown')
      .toContainText(new RegExp(`Invoice\\s*${invoiceId}\\s*will be cancelled`, 'i'));
    await expect(this.createCreditNoteCheckbox, '"Create Credit Note" checkbox should be checked').toBeChecked();
    Logger.info(`✅ Credit note tool initial state validated for invoice ${invoiceId}`);
  }

  /** Fill the reason, opt into a replacement invoice, set a price, and submit. */
  async issueCreditNoteWithReplacement(reason: string, price: string): Promise<void> {
    await this.creditReason.fill(reason);
    await this.createReplacementCheckbox.check();
    await expect(this.newLinesSection, '"Replacement Invoice Lines" section should appear').toBeVisible({ timeout: 15000 });
    await this.replacementPrice.fill(price);
    await this.submitButton.click();
    Logger.info(`🧾 Issued credit note + replacement (reason "${reason}", price ${price})`);
  }

  /** Open the invoice form for a (replacement) invoice: /publication/{id}/invoicepublicationform/?invoiceId=… */
  async openInvoiceForm(publicationId: string, invoiceId: string | number): Promise<void> {
    const url = `${envConfig.getConfig().baseUrl}publication/${publicationId}/invoicepublicationform/?invoiceId=${invoiceId}`;
    await this.page.goto(url, { waitUntil: 'commit', timeout: 120000 });
    await this.page.waitForURL(/invoicepublicationform/i, { timeout: 60000 }).catch(() => {});
    Logger.info(`🧾 Opened invoice form — publication ${publicationId}, invoice ${invoiceId}`);
  }

  /** After submitting, the reloaded page shows that the invoice is now cancelled. */
  async validateAlreadyCancelled(): Promise<void> {
    // Issuing a replacement renders a SECOND alert-info ("These details are applied to the new
    // invoice"), so match the specific "already cancelled" box rather than the bare class (which
    // now resolves to 2 elements and trips Playwright's strict mode).
    const cancelledAlert = this.alertInfo.filter({ hasText: /already cancelled/i }).first();
    await expect(cancelledAlert, 'Expected the "already cancelled" info message after issuing the credit note')
      .toBeVisible({ timeout: 60000 });
    Logger.info('✅ Credit note issued — "invoice already cancelled" message shown');
  }
}
