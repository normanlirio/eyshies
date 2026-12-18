import { Page, expect } from '@playwright/test';
import { BasePage } from '../BasePage';
import { envConfig } from '../../config/environment.config';

export class ApprovalDashboardPage extends BasePage {

  constructor(page: Page) {
    const config = envConfig.getConfig();
    super(page, `${config.baseUrl}approvalvoucherpage/?state=1`);
  }

  async validatePage(): Promise<void> {
    await this.verifyUrl(/\/approvalvoucherpage\/?(\?.*)?$/);
  }
}
