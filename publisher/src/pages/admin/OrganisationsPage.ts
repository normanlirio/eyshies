import { Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';

export class OrganisationsPage extends BasePage {

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}organizations`);
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/organizations\/?(\?.*)?$/);
  }
}
