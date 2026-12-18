import { TestHelper } from './TestHelper';
import { PageManagerInterface } from '../fixtures/types/interfaces';

/**
 * Base class for ACS test helpers. Extend this, not TestHelper directly, so
 * shared behaviour can be added here without touching TestHelper.
 */
export class ACSTestBase extends TestHelper {
  constructor(testName: string, pageManager: PageManagerInterface) {
    super(testName, pageManager);
  }
}
