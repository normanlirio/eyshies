import { Locator } from '@playwright/test'

export type FieldType = 'input' | 'combobox' | 'date' | 'checkbox'

export interface RequiredField {
  name: string
  type: FieldType
  locator: Locator
  fill: () => Promise<void>
  validationError: Locator
}