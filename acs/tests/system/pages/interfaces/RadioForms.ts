import { Locator } from '@playwright/test';

export interface RadioForms {
  getDetailsTextarea(label?: string): Locator;
  getFieldSet(parentField: string): Locator;
  getRadioOptionLocator(parentField: string, optionLabel: string): Locator;
  clickRadioOption(parentField: string, optionLabel: string): Promise<void>;
  fillSubmissionDetails(details: string, label?: string): Promise<void>;
}
