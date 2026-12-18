import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';
import { Logger } from '@utils/logger';
import { PdfHelper } from '../../helpers/PdfHelper';

export interface PaymentConfirmationExpected {
  articleTitle?: string | RegExp;
  journal?: string | RegExp;
  licence?: string | RegExp;
  author?: string | RegExp;
}

/**
 * The Payment Confirmation page (staging-thieme.chronoshub.io/paymentconfirmation,
 * body.dataformatPaymentconfirmation) shown after placing an invoice order. It displays the
 * order summary (Order No, invoice-to, article, totals) and a "Download Invoice" button that
 * opens the invoice PDF in a new tab via
 *   /handlers/output/PDFRequestHandler.ashx?data=paymentconfirmation&transactionid={Order No}
 *   &template=InvoiceOverview&action=output
 *
 * The sequential Invoice Number (COL-440: starts at 10001, +1 each, no gaps) is NOT shown on
 * this page — it only appears on the PDF as "Invoice No", so we read it from the downloaded PDF.
 * (The "Invoice Ref" validation is not implemented yet.)
 */
export class PaymentConfirmationPage extends BasePage {

  private readonly confirmationBody: Locator;
  private readonly downloadInvoiceButton: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}paymentconfirmation`);

    this.confirmationBody = page.locator('body.dataformatPaymentconfirmation');
    this.downloadInvoiceButton = page
      .getByRole('button', { name: /download invoice/i })
      .or(page.getByRole('link', { name: /download invoice/i }))
      .first();
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/paymentconfirmation/);
    await expect(this.confirmationBody, 'Payment confirmation page not shown').toBeVisible();
    // The shell can render while the summary is still blank (slow pre-prod) — reload a few times.
    const RELOADS = 3;
    for (let attempt = 1; attempt <= RELOADS + 1; attempt++) {
      const ready = await this.downloadInvoiceButton
        .waitFor({ state: 'visible', timeout: 25000 })
        .then(() => true)
        .catch(() => false);
      if (ready) {
        Logger.info(`🧾 Payment confirmation page loaded (attempt ${attempt})`);
        return;
      }
      if (attempt <= RELOADS) {
        Logger.warn(`Payment confirmation content blank — reload ${attempt}/${RELOADS}`);
        await this.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
      }
    }
    throw new Error('Payment confirmation content (order summary / Download Invoice) did not render after reloads — blank confirmation page');
  }

  /** Whole-page text — the confirmation summary is a simple label/value layout, so a text
   *  scan is more robust than brittle per-field selectors. */
  private async bodyText(): Promise<string> {
    return (await this.page.locator('body').innerText()).replace(/\s+/g, ' ');
  }

  /** The "Order No" shown on the confirmation page (== the PDF handler's transactionid). */
  async getOrderNo(): Promise<string> {
    const m = (await this.bodyText()).match(/Order No\s*:?\s*(\d+)/i);
    expect(m, 'Order No not found on the confirmation page').not.toBeNull();
    return m![1];
  }

  /** Validate the order summary shown on the confirmation page. */
  async validateDetails(expected: PaymentConfirmationExpected = {}): Promise<void> {
    const text = await this.bodyText();
    const orderNo = await this.getOrderNo();
    expect(orderNo, 'Order No should be numeric').toMatch(/^\d+$/);

    const check = (label: string, value?: string | RegExp) => {
      if (value == null) return;
      // For string values, escape regex specials and treat any whitespace run as flexible, since
      // the page text is whitespace-collapsed while API values can carry double/odd spacing.
      const re = value instanceof RegExp
        ? value
        : new RegExp(value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'i');
      expect(re.test(text), `Confirmation page should show ${label} matching ${value}`).toBe(true);
    };
    check('article title', expected.articleTitle);
    check('journal', expected.journal);
    check('licence', expected.licence);
    check('author', expected.author);

    expect(/total/i.test(text), 'Confirmation page should show a Total').toBe(true);
    await expect(this.downloadInvoiceButton, 'Download Invoice button not shown').toBeVisible();
    Logger.info(`✅ Confirmation details validated (Order No ${orderNo})`);
  }

  /**
   * Fetch the invoice PDF bytes. Build the handler URL from the Order No and GET it with the session
   * cookies — far more reliable than clicking "Download Invoice" and racing its popup URL.
   */
  async downloadInvoicePdf(): Promise<{ bytes: Buffer; url: string }> {
    await expect(this.downloadInvoiceButton).toBeVisible();
    const orderNo = await this.getOrderNo();
    const url = `${envConfig.getConfig().baseUrl}handlers/output/PDFRequestHandler.ashx`
      + `?data=paymentconfirmation&transactionid=${orderNo}&template=InvoiceOverview&action=output`;
    const resp = await this.page.request.get(url);
    expect(resp.status(), `Invoice PDF handler returned ${resp.status()} for order ${orderNo}`).toBe(200);
    const bytes = Buffer.from(await resp.body());
    Logger.info(`📄 Downloaded invoice PDF (${bytes.length}B) — order ${orderNo}`);
    return { bytes, url };
  }

  /** Extract the "Invoice No" printed on the invoice PDF (the sequential number, e.g. 10011). */
  async readInvoiceNumber(bytes: Buffer): Promise<string> {
    const { isPdf } = PdfHelper.validateBytes(bytes);
    expect(isPdf, 'Downloaded invoice should be a valid PDF').toBe(true);
    const text = await PdfHelper.extractText(bytes);
    const m = text.match(/Invoice\s*No\.?\s*:?\s*(\d+)/i);
    expect(m, 'Invoice No not found in the invoice PDF').not.toBeNull();
    Logger.info(`🔢 Invoice No on PDF: ${m![1]}`);
    return m![1];
  }

  /** Convenience: download the invoice and return its printed Invoice No. */
  async downloadAndReadInvoiceNumber(): Promise<string> {
    const { bytes } = await this.downloadInvoicePdf();
    return this.readInvoiceNumber(bytes);
  }

  /**
   * Download the invoice and return both its Invoice No and Manuscript ID. The Manuscript ID
   * is a unique key used later to find + reset the publication on License Management.
   */
  async downloadAndReadInvoice(): Promise<{ invoiceNo: string; manuscriptId: string }> {
    const { bytes } = await this.downloadInvoicePdf();
    const invoiceNo = await this.readInvoiceNumber(bytes);
    const text = await PdfHelper.extractText(bytes);
    const m = text.match(/Manuscript\s*ID\s*:?\s*([A-Za-z0-9._-]+)/i);
    const manuscriptId = m ? m[1] : '';
    Logger.info(`🆔 Manuscript ID on PDF: ${manuscriptId || '(not found)'}`);
    return { invoiceNo, manuscriptId };
  }
}
