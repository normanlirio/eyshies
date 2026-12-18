import { Page, Frame, Locator, Dialog, expect } from '@playwright/test';
import { S1Session } from '@/system/utils/Scholar1Manager';
import { logger } from '@/system/utils/logger.instance';

export class MSCDetails {
  static readonly SELECTORS = {
    mscPageContents: '.pagecontents a',
    unsubmitText: 'Click here to unsubmit the manuscript',
    saveButton: '#emailPopupSaveButton',
    makeRecommendation: 'Make Recommendation',
    eicImmediateDecision: 'EIC Immediate Decision',
    assignExecutiveEditor: 'Assign Executive Editor',
    completeChecklist: 'Complete Checklist',
    immediateRejectAndResubmitLabel: 'Immediate Reject & Resubmit',
    immediateMajorRevisionLabel: 'Immediate Major Revision',
    immediateTransferLabel: 'Immediate Transfer after Editorial Review',
    // The transfer journal-offer panel (OL-style) and target dropdown (AM-style).
    // Both carry a per-manuscript token, so match on the stable prefix.
    transferJournalPanel: 'tr[id^="RTACList_"]',
    transferToDropdown: 'select[name^="TRANSFER_TO_"]',
    // Built per journal: in the transfer panel each checkbox sits immediately
    // before the span holding its journal label, and the name/class attributes
    // carry per-manuscript tokens — so the label is the only stable anchor.
    transferJournalCheckbox: (journalLabel: string) =>
      `xpath=//span[contains(@class,"pagecontents") and normalize-space()="${journalLabel}"]` +
      '/preceding-sibling::input[@type="checkbox"][1]',
    manuscriptInfoLink: 'a[href*="Tdetails"]',
    manuscriptFilesLink: 'a[href*="Tfiles"]',
    immediateRejectRadio:
      'xpath=//p[normalize-space()="Immediate Reject"]/ancestor::td[2]/preceding-sibling::td[1]//input[@type="radio"]',
    otherReasonCheckbox:
      'xpath=//span[contains(@class,"pagecontents") and normalize-space()="Other"]/preceding-sibling::input[@type="checkbox"]',
    commitDecisionBtn: 'a#CommitDecision',
    sendAndCommitBtn: 'input[value*="Send and Commit"], #emailPopupSaveButton',
    assignToDropdown: 'select[name^="XIK_WORKFLOW_ASSIGN_TO_"]',
    assignGifBtn: 'img[src*="assign.gif"]',
    submitBtn: 'a[class^="finalDecCall_"]',
    // Only rendered once a decision is on record — its presence confirms the reject committed.
    rescindButton: 'img[src*="rescind"]',
  };

  constructor(private session: S1Session) {}

  // unsubmit() runs once per journal in the serial unsubmit block; without this
  // guard it re-added a 'dialog' listener each time, so on the 2nd+ journal
  // multiple handlers raced to accept the same confirm dialog and threw
  // "Cannot accept dialog which is already handled!". Register it once.
  private dialogAcceptRegistered = false;

  private get page(): Page {
    return this.session.page;
  }

  // ── Small helpers (kept simple so each step below reads top-to-bottom) ──────

  /** True if the element becomes visible within the timeout; false if it never does. */
  private async isVisible(locator: Locator, timeout = 8000): Promise<boolean> {
    return locator
      .first()
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);
  }

  /** Clicks the element; returns false (instead of failing) if the click doesn't go through. */
  private async tryClick(locator: Locator, timeout?: number): Promise<boolean> {
    return locator
      .click(timeout ? { timeout } : undefined)
      .then(() => true)
      .catch(() => false);
  }

  /**
   * Runs an action that might trigger a confirm dialog, and accepts the dialog if
   * it shows.
   *
   * The handler must be able to run DURING the action, not after it. A
   * `window.confirm` raised by the click itself blocks the page until something
   * answers it, so the click never resolves — and awaiting the dialog after
   * `await action()` is therefore a deadlock that surfaces as a 150s
   * `locator.click` timeout whose call log stops at "performing click action".
   * Arming any dialog listener also switches OFF Playwright's auto-dismiss, so
   * this handler is the only thing that can clear it.
   *
   * Register-then-off, like clickCommitDecision/clickCommitDecisionEIC below, so
   * the per-journal loops don't accumulate listeners that race to accept the same
   * dialog (see the unsubmit() accumulation bug).
   */
  private async clickAndAcceptDialog(action: () => Promise<void>): Promise<void> {
    const acceptDialog = (dialog: Dialog) => dialog.accept().catch(() => {});
    this.page.on('dialog', acceptDialog);
    try {
      await action();
    } finally {
      this.page.off('dialog', acceptDialog);
    }
  }

  /** Clicks a button and returns the popup it opens, or null if no popup appears. */
  private async clickAndOpenPopup(
    button: Locator,
    timeout: number,
  ): Promise<Page | null> {
    return Promise.all([
      this.session.context.waitForEvent('page', { timeout }),
      button.click(),
    ])
      .then(([popup]) => popup)
      .catch(() => null);
  }

  /** Clicks the first element matching the selector, in whichever frame of the popup holds it. */
  private async clickInPopup(popup: Page, selector: string): Promise<void> {
    for (const frame of popup.frames()) {
      const button = frame.locator(selector);
      if ((await button.count().catch(() => 0)) > 0) {
        await button.first().click();
        return;
      }
    }
    const button = popup.locator(selector).first();
    await button.waitFor({ state: 'visible' });
    await button.click();
  }

  /** Returns the frame that contains the selector, or the main frame if none does. */
  private async frameWith(selector: string): Promise<Frame> {
    for (const frame of this.page.frames()) {
      if ((await frame.locator(selector).count().catch(() => 0)) > 0) return frame;
    }
    return this.page.mainFrame();
  }

  // ── Navigation ─────────────────────────────────────────────────────────────

  async clickManuscriptInformation() {
    await this.page.locator(MSCDetails.SELECTORS.manuscriptInfoLink).first().click();
    await this.page.waitForTimeout(5000);
  }

  async clickManuscriptFiles() {
    // The left-hand tabs are JS page transitions
    // (`setDataAndNextPage('MANUSCRIPT_DETAILS_SHOW_TAB','Tfiles',...)` plus
    // showProgressMessageAJAX), so the click returns long before the Manuscript
    // Files content exists. Wait for the transition to commit, or every caller
    // reads the PREVIOUS tab's DOM.
    await this.page.locator(MSCDetails.SELECTORS.manuscriptFilesLink).click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
  }

  // ── Unsubmit ─────────────────────────────────────────────────────────────

  /**
   * Clicks "Click here to unsubmit the manuscript".
   *
   * Returns false when that link never appears. **That is NOT proof the
   * manuscript is already unsubmitted** — it is equally what a manuscript
   * Scholar1 has not finished registering looks like, which is the common case
   * here: the workflow chain starts ~7 min after `ACS Tests` and routinely
   * picks up manuscripts that suite submitted minutes earlier. The caller owns
   * that distinction; see workflow.unsubmit.ts.
   *
   * The wait covers PAGE RENDER only, deliberately. Scholar1's registration lag
   * was measured on 2026-10-26 at **~20 minutes** from submission (not
   * actionable at 6/10/13/17 min, actionable at 20), so no realistic wait here
   * could cover it — that is the settle wait's job in acs-workflows.yml. Waiting
   * longer here would only slow the skip path by ~8× this value per journal.
   */
  async unsubmit(_mscId?: string, timeout = 15000): Promise<boolean> {
    const link = this.page
      .locator(MSCDetails.SELECTORS.mscPageContents)
      .filter({ hasText: MSCDetails.SELECTORS.unsubmitText });

    // waitFor(), NOT isVisible(). `locator.isVisible()` resolves IMMEDIATELY and
    // ignores its timeout — it is a point-in-time check, not an auto-waiting one.
    // Using it here meant we tested for the link in the instant after clicking
    // the Manuscript Files tab, before that JS navigation had rendered it, and
    // concluded the manuscript "could not be unsubmitted". Verified live
    // 2026-10-28 on se-2026-04928t: the link is absent immediately after the
    // click and present ~5s later, in `.pagecontents` and visible, exactly where
    // this locator looks. That is why unsubmit passed only when the page
    // happened to respond fast.
    const visible = await link
      .waitFor({ state: 'visible', timeout })
      .then(() => true)
      .catch(() => false);
    if (!visible) {
      // No Unsubmit link. It is binary: either the manuscript has ALREADY been
      // unsubmitted, or it has not and something else is wrong. Read the page to
      // tell them apart — do not infer anything beyond what it says.
      const body = (
        await this.page
          .locator('body')
          .innerText()
          .catch(() => '')
      ).replace(/\s+/g, ' ');

      // Already unsubmitted: unsubmitting RETURNS a manuscript to draft, so this
      // state means the id is spent, not that it never submitted.
      if (/can ?not unsubmit as this manuscript is in draft/i.test(body)) {
        throw new Error(
          `Scholar1 reports "${_mscId}" is in DRAFT — it has already been unsubmitted ` +
            'by an earlier run, so this msc id is spent. Re-run workflow-setup to pick ' +
            'up a fresh card from "Under Consideration".',
        );
      }

      // Anything else: report what the page says, do NOT infer a cause. Three
      // different guesses have been wrong here (silent "already unsubmitted",
      // "it is a draft from a broken seeding path", "it aged out of a window"),
      // and each one sent the next reader somewhere useless. "In Review: 2h"
      // in particular is just an elapsed-time counter, not a state.
      throw new Error(
        `Scholar1 offers no Unsubmit link for "${_mscId}" and it is not in draft, ` +
          'so it has NOT been unsubmitted. Page state follows — read it rather than ' +
          'assuming a cause: ' +
          body.slice(0, 400),
      );
    }

    if (!this.dialogAcceptRegistered) {
      this.page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
      this.dialogAcceptRegistered = true;
    }
    await link.click();
    return true;
  }

  async verifyUnsubmitted() {
    await this.clickManuscriptFiles();
    await expect(
      this.page
        .locator(MSCDetails.SELECTORS.mscPageContents)
        .filter({ hasText: MSCDetails.SELECTORS.unsubmitText }),
    ).not.toBeVisible({ timeout: 30000 });
  }

  async saveAndSend() {
    const popup = await this.waitForPopup();
    await popup.waitForLoadState('domcontentloaded');
    await this.clickInPopup(popup, MSCDetails.SELECTORS.saveButton);
  }

  private async waitForPopup(): Promise<Page> {
    const existing = this.session.context.pages().find((p) => p !== this.page);
    return existing ?? this.session.context.waitForEvent('page', { timeout: 30000 });
  }

  // ── Recommendation / Executive Editor ──────────────────────────────────────

  async clickMakeRecommendation() {
    const link = this.page.getByRole('link', {
      name: MSCDetails.SELECTORS.makeRecommendation,
    });
    await link.waitFor({ state: 'visible', timeout: 10000 });

    // The link can be briefly unclickable — try a few times before giving up.
    let clicked = false;
    for (let attempt = 1; attempt <= 3 && !clicked; attempt++) {
      await this.page.waitForTimeout(1500);
      clicked = await this.tryClick(link, 5000);
    }
    expect(clicked, '"Make Recommendation" link could not be clicked').toBe(true);

    await this.page.waitForTimeout(3000);
  }

  async clickMakeRecommendationOrAssignExecutiveEditor(): Promise<void> {
    const makeRecommendation = this.page.getByRole('link', {
      name: MSCDetails.SELECTORS.makeRecommendation,
    });
    const assignEE = this.page.getByRole('link', {
      name: MSCDetails.SELECTORS.assignExecutiveEditor,
    });

    if (!(await this.isVisible(makeRecommendation, 8000))) {
      // "Make Recommendation" isn't there yet — assign an Executive Editor first,
      // which makes the "Make Recommendation" link appear.
      expect(
        await this.isVisible(assignEE, 5000),
        'Neither "Make Recommendation" nor "Assign Executive Editor" found — manuscript may not be in the Scholar1 editorial queue yet',
      ).toBe(true);
      await assignEE.click();
      await this.selectAndAssignExecutiveEditor();
    }

    await makeRecommendation.waitFor({ state: 'visible' });
    await makeRecommendation.click();
  }

  async clickAssignExecutiveEditor() {
    await this.page
      .getByRole('link', { name: MSCDetails.SELECTORS.assignExecutiveEditor })
      .click();
  }

  async assignExecutiveEditorIfPresent(): Promise<boolean> {
    const link = this.page.getByRole('link', {
      name: MSCDetails.SELECTORS.assignExecutiveEditor,
    });
    if ((await link.count()) === 0) return false;
    await link.click();
    await this.selectAndAssignExecutiveEditor();
    return true;
  }

  async selectAndAssignExecutiveEditor() {
    await this.page
      .locator(MSCDetails.SELECTORS.assignToDropdown)
      .selectOption({ index: 1 });
    await this.page.locator(MSCDetails.SELECTORS.assignGifBtn).click();
  }

  async clickEICImmediateDecision() {
    await this.page
      .getByRole('link', { name: MSCDetails.SELECTORS.eicImmediateDecision })
      .click();
  }

  async isCompleteChecklistPresent(): Promise<boolean> {
    return this.isVisible(
      this.page.getByRole('link', { name: MSCDetails.SELECTORS.completeChecklist }),
      5000,
    );
  }

  // ── Immediate Reject ───────────────────────────────────────────────────────

  private async isImmediateRejectVisible(): Promise<boolean> {
    return this.isVisible(
      this.page.locator(MSCDetails.SELECTORS.immediateRejectRadio),
      5000,
    );
  }

  private async didImmediateRejectSubmit(): Promise<boolean> {
    const radio = this.page.locator(MSCDetails.SELECTORS.immediateRejectRadio);
    const stillChecked = await radio.isChecked().catch(() => false);
    return !stillChecked;
  }

  async clickImmediateReject() {
    const radio = this.page.locator(MSCDetails.SELECTORS.immediateRejectRadio);
    if (!(await this.isVisible(radio, 8000))) return;

    let clicked = false;
    for (let attempt = 1; attempt <= 3 && !clicked; attempt++) {
      clicked = await this.tryClick(radio);
      if (!clicked) await this.page.waitForTimeout(1000);
    }
    expect(clicked, 'Immediate Reject radio could not be clicked').toBe(true);
  }

  async makeAndSubmitImmediateRejectOL(maxRetries = 2): Promise<void> {
    let submitted = false;
    for (let attempt = 1; attempt <= maxRetries && !submitted; attempt++) {
      if (attempt === 1) {
        await this.clickMakeRecommendationOrAssignExecutiveEditor();
      } else {
        await this.clickMakeRecommendation();
      }

      if (!(await this.isImmediateRejectVisible())) continue;

      await this.clickImmediateReject();
      await this.clickSubmit();

      // Scholar1 clears the radio when the submit works; still checked = it silently failed.
      submitted = await this.didImmediateRejectSubmit();
    }

    expect(submitted, 'Immediate Reject could not be submitted after retries').toBe(true);
    await this.clickManuscriptInformation();
  }

  async makeAndSubmitImmediateRejectSE(): Promise<void> {
    const makeRecommendation = this.page.getByRole('link', {
      name: MSCDetails.SELECTORS.makeRecommendation,
    });
    const assignEE = this.page.getByRole('link', {
      name: MSCDetails.SELECTORS.assignExecutiveEditor,
    });

    const makeRecVisible = await this.isVisible(makeRecommendation, 8000);
    const assignEEVisible = makeRecVisible
      ? false
      : await this.isVisible(assignEE, 5000);

    // Neither action available — the decision is already made, just open the details.
    if (!makeRecVisible && !assignEEVisible) {
      await this.clickManuscriptInformation();
      return;
    }

    await this.makeAndSubmitImmediateRejectOL();
  }

  // ── Immediate Reject & Resubmit decision ───────────────────────────────────

  // Picks a decision row in the Manuscript Information decision table (reached
  // via Manuscript Information, not the EIC Immediate Decision panel). Reject &
  // resubmit and major revision use the same table — only the row label differs.
  private async clickDecisionRow(label: string): Promise<boolean> {
    const radio = this.page
      .getByRole('row', { name: label, exact: true })
      .getByRole('radio');

    if (!(await this.isVisible(radio, 8000))) return false;

    // Switching decisions can pop a confirm dialog — accept it if it appears.
    await this.clickAndAcceptDialog(() => radio.click());
    await this.page.waitForLoadState('domcontentloaded');
    return true;
  }

  async clickImmediateRejectAndResubmit(): Promise<boolean> {
    return this.clickDecisionRow(
      MSCDetails.SELECTORS.immediateRejectAndResubmitLabel,
    );
  }

  async clickMajorRevision(): Promise<boolean> {
    return this.clickDecisionRow(MSCDetails.SELECTORS.immediateMajorRevisionLabel);
  }

  // Picks a decision row via the EIC Immediate Decision panel. Reject & resubmit
  // and major revision use the same panel — only the row label differs.
  private async clickEICDecisionRow(label: string): Promise<void> {
    const target = this.page
      .getByRole('row', { name: label, exact: true })
      .getByRole('radio');

    await target.waitFor({ state: 'visible', timeout: 8000 });

    // Re-open the EIC Immediate Decision tab for a clean form, then choose the decision.
    await this.clickAndAcceptDialog(() =>
      this.page
        .getByRole('link', { name: MSCDetails.SELECTORS.eicImmediateDecision })
        .click(),
    );
    await this.page.waitForTimeout(2000);
    await target.waitFor({ state: 'visible', timeout: 8000 });

    await this.clickAndAcceptDialog(() => target.click());
    await this.page.waitForTimeout(2000);
    await this.page.waitForLoadState('domcontentloaded');
  }

  async clickImmediateRejectAndResubmitEIC(): Promise<void> {
    return this.clickEICDecisionRow(
      MSCDetails.SELECTORS.immediateRejectAndResubmitLabel,
    );
  }

  async checkOtherReason(): Promise<boolean> {
    const checkbox = this.page.locator(MSCDetails.SELECTORS.otherReasonCheckbox);
    if (!(await this.isVisible(checkbox, 8000))) return false;
    if (!(await checkbox.isChecked())) await checkbox.click();
    return true;
  }

  // ── Immediate Major Revision decision ──────────────────────────────────────
  // Same EIC Immediate Decision table as reject — we just pick the "Immediate
  // Major Revision" row instead of "Immediate Reject & Resubmit" before committing.
  // Mirrors clickImmediateRejectAndResubmitEIC. ja-only — every other journal
  // uses the non-EIC clickMajorRevision (Manuscript Information panel).
  async clickImmediateMajorRevisionEIC(): Promise<void> {
    return this.clickEICDecisionRow(
      MSCDetails.SELECTORS.immediateMajorRevisionLabel,
    );
  }

  // ── Immediate Transfer after Editorial Review decision ─────────────────────
  // Same decision table as reject/revision, but picking the transfer row makes
  // Scholar1 reveal a panel of pre-ticked "offer the author these journals"
  // checkboxes. We leave those ticked on purpose — driving them is flaky, and the
  // author picks the target from the offer on their dashboard instead.

  // Can't reuse clickDecisionRow/clickEICDecisionRow: they match a row by its EXACT
  // accessible name, and this row carries a "View Transfer Options" link beside the
  // label. Match the label as a substring and take the LAST match — Scholar1 nests
  // its tables, so every ancestor row contains the text and the innermost one is
  // the real row.
  private transferDecisionRadio(): Locator {
    return this.page
      .getByRole('row')
      .filter({ hasText: MSCDetails.SELECTORS.immediateTransferLabel })
      .last()
      .getByRole('radio')
      .first();
  }

  // The decision list is journal-configured, so a miss is usually a wording
  // difference, not a timing problem — log what the table actually offered.
  private async logAvailableDecisionRows(): Promise<void> {
    logger.warn(
      `[workflow-transfer] decision rows available: ${(await this.listDecisionRowLabels()).join(' | ') || '(none)'}`,
    );
  }

  /** Picks transfer from the Manuscript Information decision table (ol/am/es/se/jo). */
  async clickImmediateTransfer(): Promise<boolean> {
    const radio = this.transferDecisionRadio();

    if (!(await this.isVisible(radio, 8000))) {
      await this.logAvailableDecisionRows();
      return false;
    }

    // Switching decisions can pop a confirm dialog — accept it if it appears.
    await this.clickAndAcceptDialog(() => radio.click());
    await this.page.waitForLoadState('domcontentloaded');
    return true;
  }

  /**
   * Picks transfer from the EIC Immediate Decision panel (ja) — the panel its
   * reject/revision steps also use. Mirrors clickEICDecisionRow, including
   * re-opening the EIC tab for a clean form before choosing. Open the panel first
   * with clickEICImmediateDecision().
   */
  async clickImmediateTransferEIC(): Promise<boolean> {
    const radio = this.transferDecisionRadio();

    if (!(await this.isVisible(radio, 8000))) {
      await this.logAvailableDecisionRows();
      return false;
    }

    await this.clickAndAcceptDialog(() =>
      this.page
        .getByRole('link', { name: MSCDetails.SELECTORS.eicImmediateDecision })
        .click(),
    );
    await this.page.waitForTimeout(2000);

    if (!(await this.isVisible(radio, 8000))) {
      await this.logAvailableDecisionRows();
      return false;
    }

    await this.clickAndAcceptDialog(() => radio.click());
    await this.page.waitForTimeout(2000);
    await this.page.waitForLoadState('domcontentloaded');
    return true;
  }

  /**
   * The decision rows currently on the page, for diagnosing a label mismatch.
   * Scholar1 nests its tables, so keep only rows short enough to be a real label.
   */
  private async listDecisionRowLabels(): Promise<string[]> {
    return this.page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll('tr'))
        .filter((row) => row.querySelector('input[type="radio"]'))
        .map((row) => (row.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((text) => text.length > 0 && text.length <= 120);
      return Array.from(new Set(labels)).slice(0, 40);
    });
  }

  /**
   * The journals Scholar1 has pre-ticked in the transfer panel, e.g.
   * ["ACS Omega - acs-ao"]. Each checkbox is followed by a span holding the name.
   */
  async getPreselectedTransferJournals(): Promise<string[]> {
    const panel = this.page.locator(MSCDetails.SELECTORS.transferJournalPanel).first();
    if (!(await this.isVisible(panel, 10000))) return [];

    return panel.evaluate((row) =>
      Array.from(row.querySelectorAll('input[type="checkbox"]'))
        .filter((checkbox) => (checkbox as HTMLInputElement).checked)
        .map((checkbox) => checkbox.nextElementSibling?.textContent?.trim() ?? '')
        .filter(Boolean),
    );
  }

  /** The checkbox for one journal in the transfer panel, found by its label. */
  private transferJournalCheckbox(journalLabel: string): Locator {
    return this.page
      .locator(MSCDetails.SELECTORS.transferJournalCheckbox(journalLabel))
      .first();
  }

  /**
   * Sets the transfer offer to EXACTLY `journalLabels` — ticks those, unticks
   * whatever else Scholar1 pre-selected. ES needs this: it pre-ticks acs-ao, but
   * the manuscript should be offered acs-jo instead.
   *
   * OL deliberately takes the other path (verifyTransferJournalsOffered leaves the
   * pre-ticked offer alone), so these stay separate methods on purpose.
   */
  async setTransferJournals(journalLabels: readonly string[]): Promise<void> {
    const panel = this.page.locator(MSCDetails.SELECTORS.transferJournalPanel).first();
    await panel.waitFor({ state: 'visible', timeout: 10000 });

    for (const label of journalLabels) {
      await this.transferJournalCheckbox(label).check();
    }

    // Untick anything pre-selected we don't want. Read the current state rather
    // than assuming what Scholar1 pre-ticked — it differs per journal (OL two, ES one).
    for (const label of await this.getPreselectedTransferJournals()) {
      if (!journalLabels.includes(label)) {
        await this.transferJournalCheckbox(label).uncheck();
      }
    }

    // Read back what will actually be committed: an offer still carrying the
    // journal we meant to drop would transfer to the wrong place.
    const offered = await this.getPreselectedTransferJournals();
    logger.warn(`[workflow-transfer] transfer offer set to: ${offered.join(', ') || '(none)'}`);

    expect(
      [...offered].sort(),
      'transfer offer does not match the requested journals',
    ).toEqual([...journalLabels].sort());
  }

  /**
   * Picks the single target journal from the AM-style "Transfer to:" dropdown, so
   * the author has nothing left to pick. `journalLabel` is the option's visible
   * text, e.g. "acs-jo - The Journal of Organic Chemistry".
   */
  async selectTransferTarget(journalLabel: string): Promise<void> {
    const dropdown = this.page.locator(MSCDetails.SELECTORS.transferToDropdown).first();
    await dropdown.waitFor({ state: 'visible', timeout: 10000 });
    await dropdown.selectOption({ label: journalLabel });

    // Committing while the dropdown still reads "Select a site" transfers nowhere.
    const selected = await dropdown.evaluate((element) => {
      const select = element as HTMLSelectElement;
      return select.options[select.selectedIndex]?.text?.trim() ?? '';
    });
    logger.warn(`[workflow-transfer] transfer target selected: ${selected || '(none)'}`);

    expect(selected, `transfer target "${journalLabel}" was not selected`).toBe(journalLabel);
  }

  /**
   * Confirms the transfer panel appeared and offers the journals we expect — it only
   * renders once Scholar1 has accepted the transfer row.
   */
  async verifyTransferJournalsOffered(expected: readonly string[]): Promise<void> {
    const offered = await this.getPreselectedTransferJournals();
    logger.warn(
      `[workflow-transfer] transfer offered to: ${offered.join(', ') || '(none)'}`,
    );

    for (const journal of expected) {
      expect(
        offered,
        `"${journal}" is not pre-selected in the transfer panel — offered: ${offered.join(', ') || '(none)'}`,
      ).toContain(journal);
    }
  }

  // ── Submit / Commit ────────────────────────────────────────────────────────

  async clickSubmit() {
    const button = this.page.locator(MSCDetails.SELECTORS.submitBtn).first();
    if (!(await this.isVisible(button, 15000))) return;

    await this.page.waitForTimeout(2000);

    // The EIC form needs a "Reason for Reject". Fresh manuscripts have none checked,
    // which makes Scholar1 fire an alert instead of the expected confirm dialog.
    await this.checkOtherReason();

    // Auto-accept the confirm in every frame so the submit isn't blocked.
    await Promise.all(
      this.page.frames().map((frame) =>
        frame.evaluate(() => {
          window.confirm = () => true;
        }).catch(() => {}),
      ),
    );
    // Register-then-off (like clickCommitDecisionEIC) so this per-journal call
    // doesn't leave a persistent 'dialog' listener behind — accumulated
    // listeners across journals in the reject/revision loops race to accept the
    // same dialog (see the unsubmit() accumulation bug).
    const acceptDialog = (dialog: Dialog) => dialog.accept().catch(() => {});
    this.page.on('dialog', acceptDialog);
    await button.click();
    await this.page.waitForTimeout(5000);
    this.page.off('dialog', acceptDialog);
  }

  async clickCommitDecision() {
    const button = this.page.locator(MSCDetails.SELECTORS.commitDecisionBtn);
    await button.waitFor({ state: 'visible', timeout: 15000 });

    // Register-then-off around the click so no stale listener lingers when no
    // dialog fires (a leaked page.once accumulates across journals otherwise).
    const acceptDialog = (dialog: Dialog) => dialog.accept().catch(() => {});
    this.page.on('dialog', acceptDialog);
    const popup = await this.clickAndOpenPopup(button, 8000);
    this.page.off('dialog', acceptDialog);
    if (!popup) return; // Committed inline — no email popup.

    // e.g. "Sending the email will confirm the final decision. Are you sure?"
    popup.on('dialog', (dialog) => dialog.accept().catch(() => {}));
    await popup.waitForLoadState('domcontentloaded');
    await this.clickInPopup(popup, MSCDetails.SELECTORS.sendAndCommitBtn);
  }

  async clickCommitDecisionEIC() {
    await this.page.waitForTimeout(3000);

    const frame = await this.frameWith(MSCDetails.SELECTORS.commitDecisionBtn);
    const button = frame.locator(MSCDetails.SELECTORS.commitDecisionBtn);
    await button.waitFor({ state: 'visible', timeout: 10000 });

    const acceptDialog = (dialog: Dialog) => dialog.accept().catch(() => {});
    this.page.on('dialog', acceptDialog);
    const popup = await this.clickAndOpenPopup(button, 15000);
    this.page.off('dialog', acceptDialog);

    if (!popup) {
      // No popup — the save button may be shown inline on the current page.
      const saveButton = this.page
        .locator(MSCDetails.SELECTORS.sendAndCommitBtn)
        .first();
      if (await saveButton.isVisible({ timeout: 5000 }).catch(() => false)) {
        await saveButton.click();
      }
      return;
    }

    popup.on('dialog', acceptDialog);
    await popup.waitForLoadState('domcontentloaded');
    await this.clickInPopup(popup, MSCDetails.SELECTORS.sendAndCommitBtn);
  }

  // ── Reject verification ────────────────────────────────────────────────────

  async isRescindVisible(timeout = 8000): Promise<boolean> {
    return this.isVisible(
      this.page.locator(MSCDetails.SELECTORS.rescindButton),
      timeout,
    );
  }

  // True when this manuscript already carries a committed decision (reject OR
  // revision) — its details page (Tdetails, where viewDetails lands) shows a
  // Rescind button. Lets the reject/revision loops skip a manuscript a previous
  // attempt already decisioned, so a Playwright retry resumes cleanly instead of
  // re-deciding an already-decisioned manuscript (which no longer has any
  // decision entry point — "Make Recommendation"/"Assign Executive Editor" are
  // gone). Short timeout: the Rescind button is server-rendered, so it's there on
  // load or never — no reason to make every fresh manuscript on a green run wait
  // the full 8s.
  async hasCommittedDecision(): Promise<boolean> {
    return this.isRescindVisible(3000);
  }

  // A committed decision (reject OR revision) shows a Rescind button on the
  // details page. If it isn't there the commit didn't take, so retry the commit
  // flow (Commit Decision → Send and Commit → confirm) before failing. Only the
  // log prefix and error wording differ between the two decision kinds.
  private async verifyDecisionCommitted(
    logPrefix: string,
    decisionKind: string,
    maxRetries: number,
  ): Promise<void> {
    let committed = false;

    for (let attempt = 1; attempt <= maxRetries && !committed; attempt++) {
      await this.clickManuscriptInformation();
      committed = await this.isRescindVisible();
      if (committed) return;

      if (attempt < maxRetries) {
        logger.warn(
          `${logPrefix} decision not committed (attempt ${attempt}/${maxRetries}) — re-clicking Commit Decision`,
        );
        await this.clickCommitDecision();
      }
    }

    expect(
      committed,
      `Rescind button not visible after ${maxRetries} commit attempts — ${decisionKind} decision did not commit`,
    ).toBe(true);
  }

  async verifyRejectCommitted(maxRetries = 2): Promise<void> {
    return this.verifyDecisionCommitted('[workflow-reject]', 'reject', maxRetries);
  }

  // ── Revision verification ──────────────────────────────────────────────────
  // Like a reject, a committed revision decision shows a Rescind button on the
  // details page.
  async verifyRevisionCommitted(maxRetries = 2): Promise<void> {
    return this.verifyDecisionCommitted(
      '[workflow-revision]',
      'revision',
      maxRetries,
    );
  }

  // ── Transfer verification ──────────────────────────────────────────────────
  // A committed transfer, like a reject or revision, shows a Rescind button.
  async verifyTransferCommitted(maxRetries = 2): Promise<void> {
    return this.verifyDecisionCommitted(
      '[workflow-transfer]',
      'transfer',
      maxRetries,
    );
  }
}
