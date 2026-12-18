import { Locator } from '@playwright/test';

export interface FormFieldInteraction {
  fillFormField(field: string, value: string, options?: any): Promise<void>;
  getFormFieldLocator(field: string, options?: any): Locator;
  clickActionButton(action: string): Promise<void>;
}
