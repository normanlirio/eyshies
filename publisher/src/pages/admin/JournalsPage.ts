import { Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';

export class JournalsPage extends BasePage {

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}journals`);
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/journals$/);
  }
}
