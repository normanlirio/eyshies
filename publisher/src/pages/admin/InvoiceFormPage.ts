import { Locator, Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { Logger } from '@utils/logger';
import { InvoiceRow } from './InvoiceManagementPage';
import { PdfHelper } from '@helpers/PdfHelper';
import { envConfig } from '@config/environment.config';

export class InvoiceFormPage extends BasePage {

  // ── Identity / form root ──────────────────────────────────────────
  private readonly form: Locator;
  private readonly heading: Locator;
  private readonly statusValue: Locator;
  private readonly returnLink: Locator;

  // ── Form fields (Invoice Details + Payment Details) ───────────────
  private readonly invoiceIdInput: Locator;
  private readonly invoiceRefIdInput: Locator;
  private readonly currencySelect: Locator;
  private readonly invoiceDueDateInput: Locator;
  private readonly accountSelect: Locator;
  private readonly exchangeRateInput: Locator;
  private readonly paymentChargeInput: Locator;
  private readonly saveChangesButton: Locator;
  private readonly downloadAttachmentButton: Locator;

  // ── Sidebar — Associated Publication block ────────────────────────
  private readonly sidebar: Locator;
  private readonly sidebarLines: Locator;

  // ── Line items + totals (Invoice Details body) ──────────────────
  private readonly addNewLineButton: Locator;
  private readonly lineCategoryInputs: Locator;   // all <select name="category{N}">
  private readonly linesTotalAmount: Locator;
  private readonly vatTotalAmount: Locator;
  private readonly invoiceTotalAmount: Locator;

  // ── Required-field markers ────────────────────────────────────────
  private readonly requiredMarkers: Locator;

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}invoicepublicationform`); 

    this.form = page.locator('form#invoiceDataForm');
    this.heading = page.locator('.invoice__header h1').first();
    this.statusValue = page.locator(
      '.invoice-article__status:not(.invoice-article__status--comments) .invoice-article__status-value'
    ).first();

    this.returnLink = page.locator('a.invoice__back-button');
    this.invoiceIdInput = page.locator('#txtCHInvoiceId');
    this.invoiceRefIdInput = page.locator('#txtInvoiceId');
    this.currencySelect = page.locator('select[name="curid"]');
    this.invoiceDueDateInput = page.locator('#invoiceduedate');
    this.accountSelect = page.locator('select[name="accountid"]');
    this.exchangeRateInput = page.locator('#currate');
    this.paymentChargeInput = page.locator('#paymentcharge');
    this.saveChangesButton = page.getByRole('button', { name: /Save changes/i });
    this.downloadAttachmentButton = page.locator('a.chronosBtn', { hasText: /Download invoice attachment/i });
    this.sidebar = page.locator('.invoice-article-wrapper');
    this.sidebarLines = this.sidebar.locator('.invoice-article__line');
    this.addNewLineButton = page.getByRole('button', { name: /Add new line/i });
    this.lineCategoryInputs = page.locator('select[name^="category"]');
    this.linesTotalAmount = page.locator('.jsLinesTotal, [data-total="lines"]').first();
    this.vatTotalAmount = page.locator('.jsVatTotal, [data-total="vat"]').first();
    this.invoiceTotalAmount = page.locator('.jsInvoiceTotal, [data-total="invoice"]').first();

    // Required-field markers — `<span class="required">*</span>` inside <label>.
    this.requiredMarkers = page.locator('label span.required');
  }

  // ── PUBLIC GETTERS — atomic reads ─────────────────────────────────

  async validatePage(): Promise<void> {
    await expect(this.page).toHaveURL(/\/publication\/[A-F0-9-]+\/invoicepublicationform\//i, { timeout: 15000 });
    await expect(this.form).toBeVisible({ timeout: 15000 });
  }

  async getFormDataInvoiceId(): Promise<string | undefined> {
    return (await this.form.getAttribute('data-invoiceid')) || undefined;
  }

  async getFormDataPublicationId(): Promise<string | undefined> {
    return (await this.form.getAttribute('data-publicationid')) || undefined;
  }

  async hasAttachmentDownload(): Promise<boolean> {
    return (await this.downloadAttachmentButton.count()) > 0;
  }

  async getHeadingInvoiceId(): Promise<string | undefined> {
    const text = ((await this.heading.textContent()) || '').replace(/\s+/g, ' ').trim();
    const match = text.match(/Invoice\s+(\d+)/i);
    return match ? match[1] : undefined;
  }

  async getStatusText(): Promise<string> {
    return ((await this.statusValue.textContent()) || '').trim();
  }

  async getSidebarValue(label: string): Promise<string | undefined> {
    const labelRegex = new RegExp(`^\\s*${label}\\s*:?\\s*$`, 'i');
    const line = this.sidebarLines.filter({
      has: this.page.locator('.invoice-article__label', { hasText: labelRegex }),
    }).first();
    if (await line.count() === 0) return undefined;
    return ((await line.locator('.invoice-article__value').textContent()) || '').trim();
  }

  // ── PUBLIC VERIFIER — composite ───────────────────────────────────

  async verifyMatchesPickedRow(picked: InvoiceRow): Promise<void> {
    expect(picked.publicationId, 'Picked row must have a publicationId').toBeTruthy();

    const formPublicationId = await this.getFormDataPublicationId();
    expect(
      formPublicationId,
      `Form data-publicationid should be '${picked.publicationId}' but was '${formPublicationId}'`
    ).toBe(picked.publicationId);

    if (picked.actionInvoiceId) {
      const formInvoiceId = await this.getFormDataInvoiceId();
      expect(
        formInvoiceId,
        `Form data-invoiceid should be '${picked.actionInvoiceId}' but was '${formInvoiceId}'`
      ).toBe(picked.actionInvoiceId);

      const headingId = await this.getHeadingInvoiceId();
      expect(
        headingId,
        `Heading should display 'Invoice ${picked.actionInvoiceId}' but parsed '${headingId}'`
      ).toBe(picked.actionInvoiceId);
    }

    if (picked.manuscriptId) {
      const sidebarManuscript = await this.getSidebarValue('Manuscript ID');
      expect(
        sidebarManuscript,
        `Sidebar Manuscript ID should be '${picked.manuscriptId}' but was '${sidebarManuscript}'`
      ).toBe(picked.manuscriptId);
    }
    if (picked.journalTitle) {
      const sidebarJournal = await this.getSidebarValue('Journal');
      expect(
        sidebarJournal,
        `Sidebar Journal should be '${picked.journalTitle}' but was '${sidebarJournal}'`
      ).toBe(picked.journalTitle);
    }

    const mode = picked.actionInvoiceId ? `invoice=${picked.actionInvoiceId}` : 'create-mode (no invoice yet)';
    Logger.info(
      `Invoice form correctly loaded for publication ${formPublicationId} (${mode}); ` +
      `manuscriptId=${picked.manuscriptId ?? '(skipped)'}, journal=${picked.journalTitle ?? '(skipped)'} ✓`
    );
  }

  // ── PUBLIC GETTERS — IM-036..IM-042 (Create Invoice Form, non-destructive) ──

  async getRequiredFieldLabels(): Promise<string[]> {
    const markers = await this.requiredMarkers.all();
    const labels: string[] = [];
    for (const marker of markers) {
      const labelEl = marker.locator('xpath=ancestor::label[1]');
      if (await labelEl.count() === 0) continue;
      const raw = ((await labelEl.first().textContent()) || '').trim();
      labels.push(raw.replace(/\*/g, '').replace(/\s+/g, ' ').trim());
    }
    return labels;
  }

  async getCurrencyOptions(): Promise<string[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await this.currencySelect.locator('option').evaluateAll(
      (els) => els.map((el) => (el as any).value as string).filter(Boolean)
    );
  }

  async getAccountOptions(): Promise<string[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await this.accountSelect.locator('option').evaluateAll(
      (els) => els.map((el) => (el as any).value as string).filter(Boolean)
    );
  }

  async getLineItemCount(): Promise<number> {
    return await this.lineCategoryInputs.count();
  }

  // ── PUBLIC ACTIONS — IM-040..IM-046 ──

  async addNewLine(): Promise<void> {
    const before = await this.getLineItemCount();
    await this.addNewLineButton.click();
    await expect.poll(
      async () => await this.getLineItemCount(),
      { intervals: [200, 300, 500, 1000], timeout: 5000 }
    ).toBe(before + 1);
    Logger.info(`'Add new line' clicked — line count ${before} → ${before + 1}`);
  }

  async setLineQuantity(lineIndex: number, value: string | number): Promise<void> {
    const input = this.page.locator(`input[name="quantity${lineIndex}"]`);
    await input.fill(String(value));
    await input.press('Tab'); // blur triggers the sum recalculation
  }

  async setLinePrice(lineIndex: number, value: string | number): Promise<void> {
    const input = this.page.locator(`input[name="price${lineIndex}"]`);
    await input.fill(String(value));
    await input.press('Tab');
  }

  async getLineSum(lineIndex: number): Promise<string> {
    const sumInputs = this.page.locator('input.txtInvoiceLineSum');
    return ((await sumInputs.nth(lineIndex).inputValue()) || '').trim();
  }

  async getLinesTotal(): Promise<string> {
    return ((await this.linesTotalAmount.textContent()) || '').trim();
  }

  async getInvoiceTotal(): Promise<string> {
    return ((await this.invoiceTotalAmount.textContent()) || '').trim();
  }

  // ── PUBLIC GETTERS / SETTERS — editable fields used by IM-043..IM-046 ──

  async getInvoiceRefId(): Promise<string> {
    return (await this.invoiceRefIdInput.inputValue()) || '';
  }
  async setInvoiceRefId(value: string): Promise<void> {
    await this.invoiceRefIdInput.fill(value);
  }

  async getInvoiceDueDate(): Promise<string> {
    return (await this.invoiceDueDateInput.inputValue()) || '';
  }

  async setInvoiceDueDate(value: string): Promise<void> {
    await this.invoiceDueDateInput.fill(value);
    await this.invoiceDueDateInput.press('Escape');
    await this.invoiceDueDateInput.blur();
  }

  async getExchangeRate(): Promise<string> {
    return (await this.exchangeRateInput.inputValue()) || '';
  }
  async setExchangeRate(value: string | number): Promise<void> {
    await this.exchangeRateInput.fill(String(value));
  }

  async getPaymentCharge(): Promise<string> {
    return (await this.paymentChargeInput.inputValue()) || '';
  }
  async setPaymentCharge(value: string | number): Promise<void> {
    await this.paymentChargeInput.fill(String(value));
  }

  async saveChanges(): Promise<void> {
    let postSeen = false;
    const postWait = this.page
      .waitForResponse(
        (r) => r.url().toLowerCase().includes('/post.aspx') && r.request().method() === 'POST',
        { timeout: 15000 }
      )
      .then(() => { postSeen = true; })
      .catch(() => undefined);
    await this.saveChangesButton.click();
    await postWait;

    if (!postSeen) {
      const validationBanner = this.page
        .locator('h2', { hasText: /Following fields are empty/i })
        .first();
      if (await validationBanner.isVisible().catch(() => false)) {
        throw new Error(
          `Save blocked by client-side validation: 'Following fields are empty!' — ` +
          `the picked invoice has pre-existing empty required fields (test-data issue ` +
          `on this invoice, unrelated to the field under test). Nothing was posted.`
        );
      }
      Logger.warn('saveChanges: no POST to /post.aspx observed within 15s and no validation banner — proceeding optimistically.');
    }

    await this.page.waitForLoadState('domcontentloaded');
    await expect(this.form).toBeVisible({ timeout: 15000 });
  }

  async reloadAndWaitForForm(): Promise<void> {
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(this.form).toBeVisible({ timeout: 15000 });
  }

  // ── PUBLIC VERIFIERS — assertions live here, specs just orchestrate ──

  async verifyDropdownOptions(
    label: string,
    getOptions: () => Promise<string[]>,
    opts: { mustContain?: readonly string[]; minCount?: number }
  ): Promise<void> {
    const options = await getOptions();
    if (opts.minCount !== undefined) {
      expect(options.length, `${label} dropdown should have ≥ ${opts.minCount} option(s) (got ${options.length})`)
        .toBeGreaterThanOrEqual(opts.minCount);
    }
    for (const value of opts.mustContain ?? []) {
      expect(options, `${label} dropdown should include '${value}'`).toContain(value);
    }
    Logger.info(`${label} dropdown verified: ${options.length} option(s) ✓`);
  }

  async verifyRequiredLabels(required: readonly string[], notRequired: readonly string[]): Promise<void> {
    const marked = await this.getRequiredFieldLabels();
    for (const label of required) {
      expect(marked, `'${label}' label should be marked required`).toContain(label);
    }
    for (const label of notRequired) {
      expect(marked, `'${label}' label should NOT be marked required`).not.toContain(label);
    }
    Logger.info(`Required-field markers verified (required=[${required.join(', ')}]) ✓`);
  }

  async verifyAddNewLineIncrementsCount(): Promise<void> {
    const before = await this.getLineItemCount();
    await this.addNewLine();
    const after = await this.getLineItemCount();
    expect(after, `Line count should increment from ${before} to ${before + 1}`).toBe(before + 1);
    Logger.info(`ADD NEW LINE: ${before} → ${after} ✓`);
  }

  async verifyLineAutoCalculation(lineIndex: number, qty: number, price: number): Promise<void> {
    await this.setLineQuantity(lineIndex, qty);
    await this.setLinePrice(lineIndex, price);
    const raw = await this.getLineSum(lineIndex);
    const sum = parseFloat(raw.replace(/,/g, ''));
    expect(sum, `Line ${lineIndex} Sum should equal qty×price = ${qty * price} (got '${raw}')`).toBe(qty * price);
    Logger.info(`Line ${lineIndex}: ${qty} × ${price} → Sum=${raw} ✓`);
  }

  async verifyStatusBanner(expected: string | RegExp): Promise<void> {
    const status = await this.getStatusText();
    const pattern = typeof expected === 'string' ? new RegExp(expected, 'i') : expected;
    expect(status, `Status banner should match ${pattern} (got '${status}')`).toMatch(pattern);
    Logger.info(`Status banner = '${status}' ✓`);
  }

  async fetchAttachmentPdf(): Promise<{ status: number; bytes: Buffer }> {
    expect(await this.hasAttachmentDownload(), `'Download invoice attachment' button should be present`).toBe(true);
    const [popup] = await Promise.all([
      this.page.waitForEvent('popup', { timeout: 30000 }),
      this.downloadAttachmentButton.click(),
    ]);
    try {
      await popup.waitForURL(/PDFRequestHandler\.ashx/i, { timeout: 15000 });
      Logger.info(`Attachment opened in new tab: ${popup.url()}`);
      const response = await this.page.request.get(popup.url());
      return { status: response.status(), bytes: await response.body() };
    } finally {
      await popup.close();
    }
  }

  async verifyValidPdf(result: { status: number; bytes: Buffer }): Promise<void> {
    const { isPdf, sizeBytes } = PdfHelper.validateBytes(result.bytes);
    expect(result.status, `PDF endpoint should return 200 (got ${result.status})`).toBe(200);
    expect(isPdf, 'Response body should start with the %PDF- signature (not an HTML error page)').toBe(true);
    expect(sizeBytes, `PDF should be non-trivial in size (got ${sizeBytes}B)`).toBeGreaterThan(1024);
    Logger.info(`Valid PDF (${sizeBytes}B) ✓`);
  }

  async verifyPdfContainsTokens(bytes: Buffer, tokens: string[]): Promise<void> {
    const text = await PdfHelper.extractText(bytes);
    expect(text.length, 'PDF should have an extractable text layer').toBeGreaterThan(0);
    for (const token of tokens) {
      expect(PdfHelper.textContainsToken(text, token), `PDF text should contain '${token}'`).toBe(true);
    }
    Logger.info(`PDF text contains [${tokens.join(', ')}] ✓`);
  }

  async verifyFieldEquals(
    reader: () => Promise<string>,
    expected: string,
    compareMode: 'exact' | 'numeric',
    fieldLabel: string
  ): Promise<void> {
    const actual = await reader();
    const ok = compareMode === 'numeric' ? parseFloat(actual) === parseFloat(expected) : actual === expected;
    expect(ok, `${fieldLabel} should be '${expected}' (got '${actual}', compare=${compareMode})`).toBe(true);
    Logger.info(`${fieldLabel} = '${actual}' (matches '${expected}', ${compareMode}) ✓`);
  }
}
