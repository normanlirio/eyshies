import { Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';

export class EmailLogPage extends BasePage {

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}customreport/?reportid=emaillog&header=Email%20Log`);
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/customreport\/?(\?.*)?$/);
  }
}
