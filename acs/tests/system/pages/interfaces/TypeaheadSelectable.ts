import { Locator } from '@playwright/test';

export interface TypeaheadSelectable {
  autocompletItem: Locator;
  selectFromTypeahead(itemText: string): Promise<void>;
}