import { Page, Locator } from '@playwright/test';
import { logger } from '../../../utils/logger.instance';

export class SideNavMenu {
  private static readonly SIDE_NAV_SELECTORS = {
    sideNavContainer: '.in-page-navigation',
    sideNavItem: '.in-page-navigation__item',
  } as const;

  protected readonly page: Page;
  protected readonly logger = logger;

  constructor(page: Page) {
    this.page = page;
    // Clean constructor - no logic!
  }

  // Private base locators
  private get sideNav(): Locator {
    return this.page
      .locator(SideNavMenu.SIDE_NAV_SELECTORS.sideNavContainer)
      .filter({
        has: this.page.locator(SideNavMenu.SIDE_NAV_SELECTORS.sideNavItem),
      });
  }

  private get sideNavItem(): Locator {
    return this.page.locator(
      SideNavMenu.SIDE_NAV_SELECTORS.sideNavItem,
    );
  }

  // Actions
  async getSideNavItemText() {
    this.logger.action('Getting Side nav item text');
    return this.sideNav.textContent();
  }

  async getAllNavItems() {
    this.logger.action('Getting all navigation items');
    
    // First check if the container exists
    const containerCount = await this.sideNav.count();
    if (containerCount === 0) {
      this.logger.action('No navigation container found');
      return [];
    }
    
    const allItems = await this.sideNavItem.all();
    const texts: string[] = [];
    
    for (const item of allItems) {
      const text = await item.textContent();
      if (text) {
        texts.push(text.trim());
      }
    }
    
    this.logger.action('Found all navigation items', texts);
    return texts;
  }

  async getVisibleNavItems() {
    this.logger.action('Getting only visible navigation items');
    
    const allItems = await this.sideNavItem.all();
    const texts: string[] = [];
    
    for (const item of allItems) {
      const display = await item.evaluate(el => window.getComputedStyle(el).display);
      
      if (display !== 'none') {
        const text = await item.textContent();
        if (text) {
          texts.push(text.trim());
        }
      }
    }
    
    this.logger.action('Found visible navigation items', texts);
    return texts;
  }
  
  async waitForNavigation() {
    this.logger.action('Waiting for navigation menu to appear');
    await this.sideNav.waitFor({ state: 'visible', timeout: 10000 });
  }
}
