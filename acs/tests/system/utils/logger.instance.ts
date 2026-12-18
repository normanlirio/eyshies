import { PlaywrightLogger } from './PlaywrightLogger';
import { LogLevel } from '../fixtures/types/enums';

export const logger = new PlaywrightLogger({
  level: LogLevel.WARN, // Changed from INFO to WARN to reduce console output
  outputDir: './test-logs',
  consoleOutput: true,
  fileOutput: true,
  includeTimestamp: true,
  includeTestName: true,
});
