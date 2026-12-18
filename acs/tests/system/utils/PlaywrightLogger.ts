import * as fs from 'fs';
import * as path from 'path';
import { LogLevel } from '../fixtures/types/enums';
import { LoggerConfig } from '../fixtures/types/interfaces';

export { LogLevel };

export class PlaywrightLogger {
  private level: LogLevel;
  private outputDir: string;
  private consoleOutput: boolean;
  private fileOutput: boolean;
  private includeTimestamp: boolean;
  private includeTestName: boolean;
  private logFilePath!: string;
  private currentTestName?: string;

  constructor(config: LoggerConfig = {}) {
    this.level = config.level ?? LogLevel.INFO;
    this.outputDir = config.outputDir ?? './logs';
    this.consoleOutput = config.consoleOutput ?? true;
    this.fileOutput = config.fileOutput ?? true;
    this.includeTimestamp = config.includeTimestamp ?? true;
    this.includeTestName = config.includeTestName ?? true;

    if (this.fileOutput) {
      this.ensureLogDirectory();
      const timestamp = new Date()
        .toISOString()
        .replace(/:/g, '-')
        .split('.')[0];
      this.logFilePath = path.join(this.outputDir, `test-${timestamp}.log`);
    }
  }

  private ensureLogDirectory(): void {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  setTestName(testName: string): void {
    this.currentTestName = testName;
  }

  private formatMessage(level: string, message: string, data?: any): string {
    const parts: string[] = [];

    if (this.includeTimestamp) {
      parts.push(`[${new Date().toISOString()}]`);
    }

    parts.push(`[${level}]`);

    if (this.includeTestName && this.currentTestName) {
      parts.push(`[${this.currentTestName}]`);
    }

    parts.push(message);

    if (data !== undefined) {
      parts.push(
        typeof data === 'object' ? JSON.stringify(data, null, 2) : String(data),
      );
    }

    return parts.join(' ');
  }

  private write(
    level: LogLevel,
    levelName: string,
    message: string,
    data?: any,
  ): void {
    if (level < this.level) return;

    const formattedMsg = this.formatMessage(levelName, message, data);

    if (this.consoleOutput) {
      switch (level) {
      case LogLevel.DEBUG:
        console.debug(formattedMsg);
        break;
      case LogLevel.INFO:
        console.info(formattedMsg);
        break;
      case LogLevel.WARN:
        console.warn(formattedMsg);
        break;
      case LogLevel.ERROR:
        console.error(formattedMsg);
        break;
      }
    }

    if (this.fileOutput && this.logFilePath) {
      fs.appendFileSync(this.logFilePath, formattedMsg + '\n');
    }
  }

  debug(message: string, data?: any): void {
    this.write(LogLevel.DEBUG, 'DEBUG', message, data);
  }

  info(message: string, data?: any): void {
    this.write(LogLevel.INFO, 'INFO', message, data);
  }

  warn(message: string, data?: any): void {
    this.write(LogLevel.WARN, 'WARN', message, data);
  }

  error(message: string, data?: any): void {
    this.write(LogLevel.ERROR, 'ERROR', message, data);
  }

  step(stepName: string): void {
    this.info(`📋 Step: ${stepName}`);
  }

  action(actionName: string, details?: any): void {
    this.info(`▶️  Action: ${actionName}`, details);
  }

  assertion(assertion: string, passed: boolean): void {
    if (passed) {
      this.info(`✅ Assertion passed: ${assertion}`);
    } else {
      this.error(`❌ Assertion failed: ${assertion}`);
    }
  }

  screenshot(screenshotPath: string): void {
    this.info(`📸 Screenshot saved: ${screenshotPath}`);
  }

  network(url: string, status: number, method: string = 'GET'): void {
    this.debug(`🌐 Network: ${method} ${url} - ${status}`);
  }
}
