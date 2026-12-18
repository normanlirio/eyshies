import { S1Session } from '@/system/utils/Scholar1Manager';

export class ACSAdminDashboard {
  private readonly SELECTORS = {
    mscIDbox: 'input[name="MS_SEARCH_QUICK_MANUSCRIPT_ID"]',
    // The results list (same select viewDetails() drives). A hit renders it; an
    // empty search never does.
    resultsList: '.listcontents select',
  };

  constructor(private session: S1Session) {}

  async searchManuscript(mscID: string) {
    await this.session.page.locator(this.SELECTORS.mscIDbox).fill(mscID);
    await this.session.page.keyboard.press('Enter');

    // Fail loudly, naming the id, when the search returns nothing. Otherwise the
    // next step (viewDetails) times out selecting from a results list that isn't
    // there — an opaque locator error that hides WHICH manuscript was missing.
    // This is the "searched a non-existing manuscript" symptom when the
    // account3 -> account2 fallback serves an id that isn't actionable in
    // Scholar1 (e.g. account3 empty, so a stale/ingestion account2 id is used).
    const found = await this.session.page
      .locator(this.SELECTORS.resultsList)
      .first()
      .waitFor({ state: 'visible', timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!found) {
      throw new Error(
        `Scholar1 admin search returned no results for manuscript "${mscID}". ` +
          `The id may be stale or not actionable (e.g. an account2/ingestion fallback). ` +
          `Re-run workflow-setup to refresh msc-ids.json.`,
      );
    }
  }
}
