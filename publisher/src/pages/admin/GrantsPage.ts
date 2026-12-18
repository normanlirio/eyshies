import { Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';

export class GrantsPage extends BasePage {

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}grants`);
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/grants$/);
  }
}
