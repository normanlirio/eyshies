import { Page, Locator } from '@playwright/test';
import { BasePage } from './BasePage';
import { envConfig } from '../config/environment.config';

export class RoleSelectionPage extends BasePage {
    private readonly selectRoles: Locator;
    private readonly selectRoleButton: Locator;

    constructor(page: Page) {
        const config = envConfig.getConfig();
        super(page, `${config.baseUrl}/app/role-selection`);

        this.selectRoleButton = page.locator("button[class='button button--primary button--lg roles__login']")
        this.selectRoles = page.locator("ul[class='roles'] li")
    }

    async selectAuthor(): Promise<void>{
        await this.click(this.selectRoles.first())
        await this.click(this.selectRoleButton)
    }


}