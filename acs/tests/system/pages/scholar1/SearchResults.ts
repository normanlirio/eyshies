import { S1Session } from '@/system/utils/Scholar1Manager';

export class SearchResults {
  private readonly SELECTORS = {
    msclistContents: '.listcontents select',
    viewDetailsValue: 'Tdetails_1',
  };

  constructor(private session: S1Session) {}

  async viewDetails() {
    await this.session.page
      .locator(this.SELECTORS.msclistContents)
      .selectOption({ value: this.SELECTORS.viewDetailsValue });
    await this.session.page.waitForLoadState('domcontentloaded');
  }
}
