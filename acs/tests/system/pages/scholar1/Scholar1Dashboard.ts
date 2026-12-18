import { S1Session } from '@/system/utils/Scholar1Manager';
import { TIMEOUTS } from '@/system/constants/test-timeouts';

export class Scholar1Dashboard {
  private readonly SELECTORS = {
    selectJournal: 'span[title="Select a journal..."]',
    journalSearchBox: '.select2-search__field',
    homeLink: 'a[href*="ACS_WELCOME"]',
    journalResultLink: 'a',
  };

  constructor(private session: S1Session) {}

  async goHome() {
    // The "Home" link only exists once we've navigated into the app. Right
    // after login (and the first journal in the serial block) we already land
    // on the ACS_WELCOME page, which shows the journal selector but NO Home
    // link — so clicking it would hang. Click Home only when it's present;
    // either way we finish by confirming the journal selector is ready.
    const homeLink = this.session.page
      .locator(this.SELECTORS.homeLink)
      .filter({ hasText: 'Home' });
    const homeVisible = await homeLink
      .waitFor({ state: 'visible', timeout: TIMEOUTS.ELEMENT_VISIBLE })
      .then(() => true)
      .catch(() => false);
    if (homeVisible) {
      await homeLink.click();
    }
    // The welcome page renders two "Select a journal..." dropdowns (My
    // Dashboards + Submit New Manuscript), so scope to the first to avoid a
    // strict-mode violation — same as selectJournal() below.
    await this.session.page
      .locator(this.SELECTORS.selectJournal)
      .first()
      .waitFor({ timeout: 15000 });
  }

  async selectJournal(journalName: string) {
    await this.session.page.locator(this.SELECTORS.selectJournal).first().click();
    await this.session.page.locator(this.SELECTORS.journalSearchBox).fill(journalName);
    await this.session.page.keyboard.press('Enter');
    await this.session.page
      .locator(this.SELECTORS.journalResultLink)
      .filter({ hasText: `${journalName} (ACS Admin)` })
      .first()
      .click();
  }
}
